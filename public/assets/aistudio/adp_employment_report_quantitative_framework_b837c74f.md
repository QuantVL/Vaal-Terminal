# ADP National Employment Report: Quantitative Modeling & Forecasting Framework

Dokumen ini merangkum arsitektur data, daftar *Series ID* dari **FRED API**, metodologi matematika, serta **framework implementasi kode** untuk membangun pipeline **Nowcasting** (prediksi bulan berjalan) dan **Forecasting** (proyeksi $t+1$ hingga $t+6$ bulan) terhadap rilis **ADP National Employment Report**.

## 1. Anatomi & Variabel Penyusun Laporan ADP

Laporan ADP disusun oleh **ADP Research Institute** bekerja sama dengan **Stanford Digital Economy Lab** berdasarkan data penggajian (*payroll*) anonim dari lebih dari 25 juta pekerja sektor swasta di Amerika Serikat (tidak termasuk pekerja pemerintah).

* **Sektor Industri (*Industry Sector*):**
  * *Goods-Producing:* Manufaktur, konstruksi, sumber daya alam/pertambangan.
  * *Service-Providing:* Perdagangan, transportasi, informasi, keuangan, kesehatan, perhotelan.
* **Ukuran Perusahaan (*Establishment Size*):**
  * *Small:* 1–49 karyawan (1–19 dan 20–49).
  * *Medium:* 50–499 karyawan (50–249 dan 250–499).
  * *Large:* 500+ karyawan.
* **Wilayah Geografis (*Geographic Region*):** *Northeast*, *Midwest*, *South*, dan *West*.
* **Pertumbuhan Gaji (*Pay Insights*):**
  * *Job-Stayers:* Pekerja yang bertahan di perusahaan yang sama selama 12 bulan terakhir.
  * *Job-Changers:* Pekerja yang berpindah perusahaan.

> **Catatan Metodologi:** Angka aktual ADP **tidak ditentukan oleh The Fed**. Angka tersebut melalui proses *stratified weighting* (diselaraskan dengan data QCEW) dan *seasonal adjustment* (X-13ARIMA-SEATS).

## 2. Daftar Dataset & Series ID (100% FRED API)

Untuk membangun pipeline yang sepenuhnya otomatis tanpa *scraping* tambahan, hampir seluruh indikator dapat ditarik langsung melalui **FRED API** (`fred.stlouisfed.org`).

| Kategori | Indikator | Series ID FRED | Frekuensi | Fungsi dalam Model |
| :--- | :--- | :--- | :--- | :--- |
| **Target** | ADP Total Nonfarm Private Payroll | `NPPTTL` | Bulanan | Target prediksi ($y_t$) |
| **Klaim (Coincident)** | Initial Jobless Claims | `ICSA` | Mingguan | *Nowcasting* (rata-rata 4 minggu) |
| **Klaim (Coincident)** | Continued Jobless Claims | `CCSA` | Mingguan | *Nowcasting* (momentum PHK) |
| **Keuangan (Leading)** | Yield Curve Spread (10Y-2Y) | `T10Y2Y` | Harian | *Forecasting* (3–6 bulan) |
| **Keuangan (Leading)** | Yield Curve Spread (10Y-3M) | `T10Y3M` | Harian | *Forecasting* (risiko resesi) |
| **Keuangan (Leading)** | National Financial Conditions Index | `NFCI` | Mingguan | *Forecasting* (likuiditas pasar) |
| **Keuangan (Leading)** | High-Yield Corporate Credit Spread | `BAMLH0A0HYM2` | Harian | *Forecasting* (tekanan kredit korporat) |
| **Tenaga Kerja (Leading)** | JOLTS Job Openings | `JTSJOL` | Bulanan | *Forecasting* (permintaan pekerja) |
| **Tenaga Kerja (Leading)** | JOLTS Quits Rate | `JTSQUR` | Bulanan | *Forecasting* (keyakinan pekerja) |
| **Tenaga Kerja (Leading)** | Temporary Help Services | `TEMPHELPS` | Bulanan | *Forecasting* (indikator awal PHK/rekrutmen) |
| **Konstruksi (Leading)** | Building Permits | `PERMIT` | Bulanan | *Forecasting* (tenaga kerja konstruksi) |
| **Proksi ISM (Leading)** | Durable Goods New Orders | `DGORDER` | Bulanan | Pengganti ISM *New Orders* di FRED |
| **Sentimen (Leading)** | Univ. of Michigan Consumer Sentiment | `UMCSENT` | Bulanan | *Forecasting* (keyakinan konsumen) |

> **Pengecualian Non-FRED:** Data resmi *ISM Manufacturing/Services Employment* & *New Orders* dibatasi lisensinya di FRED API. Gunakan `DGORDER` dan `NFCI` sebagai proksi otomatis di FRED, atau unggah CSV lokal dari DBnomics / Investing.com / MacroMicro.

## 3. Arsitektur Alur Data (Pipeline)

```text
[ Ingestion (FRED API) ] -> [ Deterministic ETL & Alignment ] -> [ Feature Engineering ] -> [ Modeling ] -> [ Surprise Signal ]
```

1. **Ingestion:** Tarik seluruh deret waktu dari FRED API menggunakan *Series ID* di atas.
2. **Deterministic ETL & Alignment:** Samakan frekuensi data harian/mingguan menjadi bulanan (`MS` / *Month Start*) dengan metode agregasi yang sesuai (`mean` untuk klaim/indeks keuangan, `last` untuk level ADP).
3. **Feature Engineering (Anti Look-Ahead Bias):**
   * **Stasioneritas:** Ubah variabel berbasis level menjadi selisih pertama ($\Delta X_t$) atau persentase perubahan ($\frac{X_t - X_{t-1}}{X_{t-1}}$).
   * **Rolling Z-Score:** Lakukan standardisasi menggunakan rata-rata dan standar deviasi *rolling window* 36 bulan yang digeser 1 bulan (`.shift(1)`):
     $$z_{i,t} = \frac{x_{i,t} - \mu_{i,t-1}}{\sigma_{i,t-1}}$$

## 4. Metodologi Matematika: Nowcasting vs Forecasting

### A. Nowcasting (Prediksi Bulan Berjalan / $t$)

Digunakan menjelang rilis berita ADP (H-1) ketika data klaim mingguan bulan berjalan sudah tersedia.

1. **Baseline Ridge Regression (`RidgeCV`):**
   Mengatasi multikolinearitas tinggi antar indikator ekonomi (seperti `ICSA` dan `CCSA`) menggunakan regularisasi L2:
   $$\hat{\beta} = \arg\min_{\beta} \left( \sum_{t=1}^{T} (y_t - X_t \beta)^2 + \lambda \sum_{j=1}^{p} \beta_j^2 \right)$$

2. **Dynamic Factor Model (DFM + Kalman Filter):**
   Mengekstrak satu faktor laten ($f_t$, kondisi pasar tenaga kerja riil) dan secara *native* menangani data **ragged edge** (kondisi di mana target `NPPTTL` bulan berjalan bernilai `NaN` sementara fitur lainnya sudah rilis):
   $$X_t = \Lambda f_t + e_t$$
   $$f_t = \Phi f_{t-1} + \eta_t$$

### B. Forecasting (Proyeksi Jangka Menengah / $t+1$ hingga $t+6$)

Digunakan untuk membaca tren siklus ketenagakerjaan ke depan sebelum indikator *coincident* bulan tersebut dirilis.

1. **Bayesian Vector Autoregression (BVAR):**
   Memodelkan interaksi simultan antar seluruh variabel ($Y_t = [\text{ADP}_t, \text{ICSA}_t, \text{JOLTS}_t, \text{Spread}_t]^T$) dengan *Minnesota prior* untuk mencegah *overfitting*:
   $$Y_t = c + \sum_{k=1}^{p} A_k Y_{t-k} + \epsilon_t$$

2. **Direct Multi-Step Quantile Regression / Ridge:**
   Melatih model terpisah untuk setiap horizon $h \in \{1, 2, 3, \dots, 6\}$ bulan ke depan guna mendapatkan estimasi titik sekaligus rentang ketidakpastian (*prediction interval*):
   $$y_{t+h} = X_t \beta_h + \varepsilon_{t+h}$$

## 5. Evaluasi & Eksekusi Sinyal (Surprise Factor)

Evaluasi performa dilakukan menggunakan skema **Walk-Forward Expanding Window** dengan metrik **RMSE** dan $R^2$ *out-of-sample*.

Untuk kebutuhan pengambilan keputusan pra-rilis, hitung deviasi prediksi model terhadap konsensus pasar:

$$Z_{\text{gap}} = \frac{\hat{y}_{\text{model}} - y_{\text{konsensus}}}{\sigma_{\text{error}}}$$

* $Z_{\text{gap}} \ge +1.5\sigma$**:** Bias *Hawkish* / *Bullish USD* (prediksi jauh di atas konsensus).
* $Z_{\text{gap}} \le -1.5\sigma$**:** Bias *Dovish* / *Bearish USD* (prediksi jauh di bawah konsensus).
* $\vert{}Z_{\text{gap}}\vert{} < 1.5\sigma$**:** *Neutral* (berada dalam rentang *noise* historis model).

---

## 6. Framework Implementasi & Struktur Proyek

Bagian ini menyediakan cetak biru (*blueprint*) siap pakai jika kamu ingin memigrasikan eksperimen dari `adp_nowcasting.ipynb` menjadi repositori proyek yang modular dan otomatis.

### A. Struktur Direktori Proyek

```text
adp_quant_framework/
├── config/
│   └── series_config.json       # Daftar Series ID FRED, frekuensi, dan aturan agregasi
├── data/
│   ├── raw/                     # Cache JSON/CSV mentah dari FRED API
│   └── processed/               # Dataset bulanan bersih & matriks fitur Z-score
├── src/
│   ├── ingest.py                # Fetcher FRED API + fallback CSV lokal (ISM)
│   ├── etl.py                   # Alignment mixed-frequency & anti look-ahead transform
│   ├── models/
│   │   ├── nowcast_ridge.py     # RidgeCV dengan TimeSeriesSplit
│   │   ├── nowcast_dfm.py       # Dynamic Factor Model (Kalman Filter ragged edge)
│   │   └── forecast_direct.py   # Direct Multi-Step Ridge / Quantile (t+1 s.d. t+6)
│   └── signal.py                # Evaluator Surprise Z-Score & ekspor JSON sinyal
├── notebooks/
│   └── adp_nowcasting.ipynb     # Eksperimen interaktif & visualisasi
└── outputs/
    └── latest_signal.json       # Output akhir untuk konsumsi dashboard / bot trading
```

### B. Skema Konfigurasi (`config/series_config.json`)

```json
{
  "target": {
    "id": "NPPTTL",
    "agg": "last",
    "transform": "diff"
  },
  "nowcast_features": [
    { "id": "ICSA", "agg": "mean", "transform": "diff" },
    { "id": "CCSA", "agg": "mean", "transform": "diff" }
  ],
  "forecast_leading_features": [
    { "id": "T10Y2Y", "agg": "mean", "transform": "level" },
    { "id": "T10Y3M", "agg": "mean", "transform": "level" },
    { "id": "NFCI", "agg": "mean", "transform": "level" },
    { "id": "BAMLH0A0HYM2", "agg": "mean", "transform": "diff" },
    { "id": "JTSJOL", "agg": "last", "transform": "pct_change" },
    { "id": "JTSQUR", "agg": "last", "transform": "diff" },
    { "id": "TEMPHELPS", "agg": "last", "transform": "diff" },
    { "id": "PERMIT", "agg": "last", "transform": "pct_change" },
    { "id": "DGORDER", "agg": "last", "transform": "pct_change" },
    { "id": "UMCSENT", "agg": "last", "transform": "diff" }
  ],
  "rolling_z_window": 36,
  "min_train_months": 36,
  "forecast_horizons": [1, 2, 3, 6]
}
```

### C. Format Output Sinyal (`outputs/latest_signal.json`)

Output akhir dirancang agar ringan dan mudah dibaca oleh skrip eksekusi eksternal (seperti Python, Rust, atau *bridge* MT5):

```json
{
  "release_target": "2027-01",
  "generated_at": "2026-12-22T14:51:00+07:00",
  "nowcast": {
    "ridge_mom": 148.2,
    "dfm_kalman_mom": 162.5,
    "ensemble_mom": 155.35,
    "market_consensus": 120.0,
    "hist_error_std": 28.4,
    "z_gap": 1.24,
    "signal": "NEUTRAL"
  },
  "forecast_horizons": {
    "t+1": { "median": 142.0, "p10": 95.4, "p90": 188.6 },
    "t+3": { "median": 125.8, "p10": 68.1, "p90": 183.5 },
    "t+6": { "median": 110.2, "p10": 45.0, "p90": 175.4 }
  }
}
```