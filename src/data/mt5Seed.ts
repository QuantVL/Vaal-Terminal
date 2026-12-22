import {
  MqlCalendarEventItem,
  Mt5AssetQuote,
  Mt5DepthLevel,
  Mt5Tick,
  Mt5Timeframe,
  OhlcvCandle,
} from '../types/framework';
import { computeSpreadPoints } from '../utils/mt5Bridge';
import { generateSampleXauusdCandles } from './seedData';

export const MT5_TIMEFRAMES: Mt5Timeframe[] = ['M1', 'M5', 'M15', 'M30', 'H1', 'H4', 'D1', 'W1'];

export const MQL5_CALENDAR_DOCS = {
  pythonMt5: 'https://www.mql5.com/en/docs/python_metatrader5',
  calendarDocs: 'https://www.mql5.com/en/docs/calendar',
  calendarBook: 'https://www.mql5.com/en/book/advanced/calendar',
  calendarStructs: 'https://www.mql5.com/en/docs/constants/structures/mqlcalendar',
};

const BASE_ASSETS: Array<{
  symbol: string;
  description: string;
  category: Mt5AssetQuote['category'];
  digits: number;
  mid: number;
  spreadPts: number;
  tickVolume: number;
  dailyChangePct: number;
  depthSupported: boolean;
}> = [
  { symbol: 'XAUUSD', description: 'Gold Spot vs US Dollar', category: 'Metals', digits: 2, mid: 2742.5, spreadPts: 22, tickVolume: 148200, dailyChangePct: -0.46, depthSupported: true },
  { symbol: 'XAGUSD', description: 'Silver Spot vs US Dollar', category: 'Metals', digits: 3, mid: 31.425, spreadPts: 24, tickVolume: 62400, dailyChangePct: -0.81, depthSupported: true },
  { symbol: 'EURUSD', description: 'Euro vs US Dollar', category: 'FX', digits: 5, mid: 1.04862, spreadPts: 8, tickVolume: 112900, dailyChangePct: -0.24, depthSupported: true },
  { symbol: 'GBPUSD', description: 'British Pound vs US Dollar', category: 'FX', digits: 5, mid: 1.26345, spreadPts: 11, tickVolume: 89450, dailyChangePct: -0.18, depthSupported: true },
  { symbol: 'USDJPY', description: 'US Dollar vs Japanese Yen', category: 'FX', digits: 3, mid: 154.285, spreadPts: 10, tickVolume: 104300, dailyChangePct: 0.39, depthSupported: true },
  { symbol: 'DXY', description: 'US Dollar Index Cash', category: 'Indices', digits: 2, mid: 106.42, spreadPts: 5, tickVolume: 48200, dailyChangePct: 0.31, depthSupported: false },
  { symbol: 'US500', description: 'S&P 500 Cash Index', category: 'Indices', digits: 1, mid: 6012.4, spreadPts: 6, tickVolume: 91700, dailyChangePct: 0.22, depthSupported: true },
  { symbol: 'USOIL', description: 'WTI Crude Oil Spot', category: 'Commodities', digits: 2, mid: 70.85, spreadPts: 3, tickVolume: 53600, dailyChangePct: -0.54, depthSupported: false },
];

export function buildPreviewAssets(): Mt5AssetQuote[] {
  const nowIso = new Date().toISOString();
  return BASE_ASSETS.map((a) => {
    const point = Math.pow(10, -a.digits);
    const halfSpread = (a.spreadPts * point) / 2;
    const bid = Number((a.mid - halfSpread).toFixed(a.digits));
    const ask = Number((a.mid + halfSpread).toFixed(a.digits));
    return {
      symbol: a.symbol,
      description: a.description,
      category: a.category,
      digits: a.digits,
      bid,
      ask,
      spreadPts: computeSpreadPoints(bid, ask, a.digits),
      last: a.mid,
      tickVolume: a.tickVolume,
      dailyChangePct: a.dailyChangePct,
      depthSupported: a.depthSupported,
      updatedAt: nowIso,
      source: 'Calibrated Preview',
    };
  });
}

function hashSymbol(symbol: string): number {
  let h = 2166136261;
  for (let i = 0; i < symbol.length; i++) {
    h ^= symbol.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return Math.abs(h) || 12345;
}

const TF_STEP_MS: Record<Mt5Timeframe, number> = {
  M1: 60_000,
  M5: 5 * 60_000,
  M15: 15 * 60_000,
  M30: 30 * 60_000,
  H1: 3_600_000,
  H4: 4 * 3_600_000,
  D1: 86_400_000,
  W1: 7 * 86_400_000,
};

const TF_VOL_SCALE: Record<Mt5Timeframe, number> = {
  M1: 0.0005,
  M5: 0.001,
  M15: 0.0016,
  M30: 0.0022,
  H1: 0.0032,
  H4: 0.006,
  D1: 0.0095,
  W1: 0.019,
};

export function generatePreviewCandles(
  asset: Mt5AssetQuote,
  timeframe: Mt5Timeframe,
  bars = 200
): OhlcvCandle[] {
  // Keep exact calibrated XAU/USD D1 curve for consistency with baseline macro view
  if (asset.symbol === 'XAUUSD' && timeframe === 'D1') {
    return generateSampleXauusdCandles(Math.max(bars, 200));
  }

  let s = hashSymbol(`${asset.symbol}_${timeframe}`);
  const rand = () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };

  const stepMs = TF_STEP_MS[timeframe];
  const vol = TF_VOL_SCALE[timeframe] * asset.last;
  const endMs = Math.floor(Date.now() / stepMs) * stepMs;
  const rawCloses: number[] = [];
  let p = asset.last;

  // Walk backwards from anchor last price so series ends smoothly at live quote
  for (let i = 0; i < bars; i++) {
    rawCloses.push(p);
    const drift = asset.dailyChangePct >= 0 ? -vol * 0.04 : vol * 0.04;
    p = Math.max(asset.last * 0.65, p + drift + (rand() - 0.5) * vol * 1.9);
  }
  rawCloses.reverse();

  const out: OhlcvCandle[] = [];
  for (let i = 0; i < bars; i++) {
    const tMs = endMs - (bars - 1 - i) * stepMs;
    const close = rawCloses[i];
    const open = i === 0 ? close - (rand() - 0.5) * vol : rawCloses[i - 1];
    const high = Math.max(open, close) + rand() * vol * 0.7;
    const low = Math.min(open, close) - rand() * vol * 0.7;
    const volume = Math.round((asset.tickVolume / 24) * (0.55 + rand() * 1.1));
    const iso = new Date(tMs).toISOString();
    const label = timeframe === 'D1' || timeframe === 'W1' ? iso.slice(0, 10) : iso.slice(5, 16).replace('T', ' ');
    out.push({
      time: label,
      timestampMs: tMs,
      open: Number(open.toFixed(asset.digits)),
      high: Number(high.toFixed(asset.digits)),
      low: Number(low.toFixed(asset.digits)),
      close: Number(close.toFixed(asset.digits)),
      volume: Math.max(10, volume),
    });
  }
  return out;
}

export function generatePreviewTicks(asset: Mt5AssetQuote, count = 80): Mt5Tick[] {
  let s = hashSymbol(`${asset.symbol}_ticks_${Math.floor(Date.now() / 60000)}`);
  const rand = () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
  const point = Math.pow(10, -asset.digits);
  const spread = asset.spreadPts * point;
  const ticks: Mt5Tick[] = [];
  let mid = asset.last;
  const now = Date.now();

  for (let i = count - 1; i >= 0; i--) {
    const timeMs = now - i * 1800;
    mid += (rand() - 0.5) * spread * 0.9;
    const bid = Number((mid - spread / 2).toFixed(asset.digits));
    const ask = Number((mid + spread / 2).toFixed(asset.digits));
    ticks.push({
      timeMs,
      timeIso: new Date(timeMs).toISOString(),
      bid,
      ask,
      last: Number(mid.toFixed(asset.digits)),
      volume: Math.max(1, Math.round(rand() * 28)),
      flags: i % 2 === 0 ? 6 : 2,
    });
  }
  return ticks;
}

export function generatePreviewDepth(asset: Mt5AssetQuote): Mt5DepthLevel[] {
  if (!asset.depthSupported) return [];
  const point = Math.pow(10, -asset.digits);
  const step = Math.max(point * 2, (asset.spreadPts * point) / 2);
  const levels: Mt5DepthLevel[] = [];

  for (let i = 6; i >= 1; i--) {
    levels.push({
      type: 'SELL',
      price: Number((asset.ask + (i - 1) * step).toFixed(asset.digits)),
      volume: Math.round(12 + i * 19 + (hashSymbol(asset.symbol) % 17)),
    });
  }
  for (let i = 1; i <= 6; i++) {
    levels.push({
      type: 'BUY',
      price: Number((asset.bid - (i - 1) * step).toFixed(asset.digits)),
      volume: Math.round(14 + i * 18 + (hashSymbol(asset.symbol) % 13)),
    });
  }
  return levels;
}

export function buildPreviewCalendarEvents(): MqlCalendarEventItem[] {
  const snapshotAt = new Date().toISOString();
  return [
    {
      eventId: '840030016',
      name: 'Nonfarm Payrolls (NFP)',
      countryCode: 'US',
      currency: 'USD',
      importance: 'HIGH',
      sector: 'Jobs',
      eventCode: 'nonfarm-payrolls',
      valueId: '2026120401',
      releaseTime: '2026-12-04T13:30:00Z',
      actual: 189,
      forecast: 165,
      previous: 152,
      revisedPrevious: 158,
      unit: 'K',
      multiplier: '',
      snapshotAt,
      source: 'Calibrated Preview',
      history: [
        { valueId: 'h1', time: '2026-07-03', actual: 144, forecast: 155, previous: 161, revisedPrevious: 159 },
        { valueId: 'h2', time: '2026-08-07', actual: 118, forecast: 145, previous: 144, revisedPrevious: 140 },
        { valueId: 'h3', time: '2026-09-04', actual: 162, forecast: 150, previous: 118, revisedPrevious: 124 },
        { valueId: 'h4', time: '2026-10-02', actual: 171, forecast: 158, previous: 162, revisedPrevious: 166 },
        { valueId: 'h5', time: '2026-11-06', actual: 152, forecast: 160, previous: 171, revisedPrevious: 168 },
        { valueId: 'h6', time: '2026-12-04', actual: 189, forecast: 165, previous: 152, revisedPrevious: 158 },
      ],
    },
    {
      eventId: '840030015',
      name: 'Unemployment Rate',
      countryCode: 'US',
      currency: 'USD',
      importance: 'HIGH',
      sector: 'Jobs',
      eventCode: 'unemployment-rate',
      valueId: '2026120402',
      releaseTime: '2026-12-04T13:30:00Z',
      actual: 4.0,
      forecast: 4.1,
      previous: 4.1,
      revisedPrevious: null,
      unit: '%',
      multiplier: '',
      snapshotAt,
      source: 'Calibrated Preview',
      history: [
        { valueId: 'u1', time: '2026-07-03', actual: 4.2, forecast: 4.2, previous: 4.1, revisedPrevious: null },
        { valueId: 'u2', time: '2026-08-07', actual: 4.3, forecast: 4.2, previous: 4.2, revisedPrevious: null },
        { valueId: 'u3', time: '2026-09-04', actual: 4.2, forecast: 4.2, previous: 4.3, revisedPrevious: null },
        { valueId: 'u4', time: '2026-10-02', actual: 4.1, forecast: 4.2, previous: 4.2, revisedPrevious: null },
        { valueId: 'u5', time: '2026-11-06', actual: 4.1, forecast: 4.1, previous: 4.1, revisedPrevious: null },
        { valueId: 'u6', time: '2026-12-04', actual: 4.0, forecast: 4.1, previous: 4.1, revisedPrevious: null },
      ],
    },
    {
      eventId: '840020001',
      name: 'Core PCE Price Index (YoY)',
      countryCode: 'US',
      currency: 'USD',
      importance: 'HIGH',
      sector: 'Prices',
      eventCode: 'core-pce-yoy',
      valueId: '2026112701',
      releaseTime: '2026-11-27T13:30:00Z',
      actual: 3.26,
      forecast: 2.9,
      previous: 2.95,
      revisedPrevious: 2.98,
      unit: '%',
      multiplier: '',
      snapshotAt,
      source: 'Calibrated Preview',
      history: [
        { valueId: 'p1', time: '2026-06-26', actual: 2.7, forecast: 2.7, previous: 2.6, revisedPrevious: 2.62 },
        { valueId: 'p2', time: '2026-07-31', actual: 2.8, forecast: 2.7, previous: 2.7, revisedPrevious: null },
        { valueId: 'p3', time: '2026-08-28', actual: 2.84, forecast: 2.8, previous: 2.8, revisedPrevious: 2.82 },
        { valueId: 'p4', time: '2026-09-25', actual: 2.92, forecast: 2.85, previous: 2.84, revisedPrevious: null },
        { valueId: 'p5', time: '2026-10-30', actual: 2.95, forecast: 2.9, previous: 2.92, revisedPrevious: 2.98 },
        { valueId: 'p6', time: '2026-11-27', actual: 3.26, forecast: 2.9, previous: 2.95, revisedPrevious: 2.98 },
      ],
    },
    {
      eventId: '840030001',
      name: 'ADP Nonfarm Employment Change',
      countryCode: 'US',
      currency: 'USD',
      importance: 'HIGH',
      sector: 'Jobs',
      eventCode: 'adp-nonfarm-employment-change',
      valueId: '2026122301',
      releaseTime: '2026-12-23T13:15:00Z',
      actual: null,
      forecast: 142,
      previous: 76,
      revisedPrevious: 67,
      unit: 'K',
      multiplier: '',
      snapshotAt,
      source: 'Calibrated Preview',
      history: [
        { valueId: 'a1', time: '2026-07-01', actual: 44, forecast: 120, previous: 95, revisedPrevious: 91 },
        { valueId: 'a2', time: '2026-08-05', actual: 36, forecast: 110, previous: 44, revisedPrevious: 49 },
        { valueId: 'a3', time: '2026-09-02', actual: 86, forecast: 105, previous: 36, revisedPrevious: 38 },
        { valueId: 'a4', time: '2026-10-07', actual: 67, forecast: 115, previous: 86, revisedPrevious: 82 },
        { valueId: 'a5', time: '2026-11-04', actual: 76, forecast: 125, previous: 67, revisedPrevious: 71 },
        { valueId: 'a6', time: '2026-12-23', actual: null, forecast: 142, previous: 76, revisedPrevious: 67 },
      ],
    },
    {
      eventId: '840030020',
      name: 'Initial Jobless Claims',
      countryCode: 'US',
      currency: 'USD',
      importance: 'MODERATE',
      sector: 'Jobs',
      eventCode: 'initial-jobless-claims',
      valueId: '2026121701',
      releaseTime: '2026-12-17T13:30:00Z',
      actual: 181,
      forecast: 198,
      previous: 195,
      revisedPrevious: 196,
      unit: 'K',
      multiplier: '',
      snapshotAt,
      source: 'Calibrated Preview',
      history: [
        { valueId: 'c1', time: '2026-11-12', actual: 214, forecast: 215, previous: 219, revisedPrevious: null },
        { valueId: 'c2', time: '2026-11-19', actual: 208, forecast: 212, previous: 214, revisedPrevious: 213 },
        { valueId: 'c3', time: '2026-11-26', actual: 202, forecast: 209, previous: 208, revisedPrevious: null },
        { valueId: 'c4', time: '2026-12-03', actual: 199, forecast: 205, previous: 202, revisedPrevious: 201 },
        { valueId: 'c5', time: '2026-12-10', actual: 195, forecast: 202, previous: 199, revisedPrevious: 196 },
        { valueId: 'c6', time: '2026-12-17', actual: 181, forecast: 198, previous: 195, revisedPrevious: 196 },
      ],
    },
    {
      eventId: '999010007',
      name: 'ECB Interest Rate Decision',
      countryCode: 'EU',
      currency: 'EUR',
      importance: 'HIGH',
      sector: 'Money',
      eventCode: 'ecb-interest-rate-decision',
      valueId: '2026122901',
      releaseTime: '2026-12-29T13:15:00Z',
      actual: null,
      forecast: 2.5,
      previous: 2.75,
      revisedPrevious: null,
      unit: '%',
      multiplier: '',
      snapshotAt,
      source: 'Calibrated Preview',
      history: [
        { valueId: 'e1', time: '2026-04-16', actual: 3.25, forecast: 3.25, previous: 3.5, revisedPrevious: null },
        { valueId: 'e2', time: '2026-06-04', actual: 3.0, forecast: 3.0, previous: 3.25, revisedPrevious: null },
        { valueId: 'e3', time: '2026-07-23', actual: 3.0, forecast: 3.0, previous: 3.0, revisedPrevious: null },
        { valueId: 'e4', time: '2026-09-10', actual: 2.75, forecast: 2.75, previous: 3.0, revisedPrevious: null },
        { valueId: 'e5', time: '2026-10-29', actual: 2.75, forecast: 2.75, previous: 2.75, revisedPrevious: null },
      ],
    },
    {
      eventId: '392010002',
      name: 'BoJ Policy Rate Decision',
      countryCode: 'JP',
      currency: 'JPY',
      importance: 'HIGH',
      sector: 'Money',
      eventCode: 'boj-interest-rate-decision',
      valueId: '2026121901',
      releaseTime: '2026-12-19T03:00:00Z',
      actual: 0.75,
      forecast: 0.75,
      previous: 0.5,
      revisedPrevious: null,
      unit: '%',
      multiplier: '',
      snapshotAt,
      source: 'Calibrated Preview',
      history: [
        { valueId: 'j1', time: '2026-04-30', actual: 0.25, forecast: 0.25, previous: 0.25, revisedPrevious: null },
        { valueId: 'j2', time: '2026-06-18', actual: 0.5, forecast: 0.5, previous: 0.25, revisedPrevious: null },
        { valueId: 'j3', time: '2026-07-31', actual: 0.5, forecast: 0.5, previous: 0.5, revisedPrevious: null },
        { valueId: 'j4', time: '2026-09-18', actual: 0.5, forecast: 0.5, previous: 0.5, revisedPrevious: null },
        { valueId: 'j5', time: '2026-12-19', actual: 0.75, forecast: 0.75, previous: 0.5, revisedPrevious: null },
      ],
    },
    {
      eventId: '826020003',
      name: 'UK CPI (YoY)',
      countryCode: 'GB',
      currency: 'GBP',
      importance: 'HIGH',
      sector: 'Prices',
      eventCode: 'cpi-yy',
      valueId: '2026121801',
      releaseTime: '2026-12-18T07:00:00Z',
      actual: 2.8,
      forecast: 2.7,
      previous: 2.6,
      revisedPrevious: null,
      unit: '%',
      multiplier: '',
      snapshotAt,
      source: 'Calibrated Preview',
      history: [
        { valueId: 'g1', time: '2026-08-19', actual: 2.4, forecast: 2.4, previous: 2.3, revisedPrevious: null },
        { valueId: 'g2', time: '2026-09-16', actual: 2.5, forecast: 2.4, previous: 2.4, revisedPrevious: null },
        { valueId: 'g3', time: '2026-10-21', actual: 2.5, forecast: 2.6, previous: 2.5, revisedPrevious: null },
        { valueId: 'g4', time: '2026-11-18', actual: 2.6, forecast: 2.5, previous: 2.5, revisedPrevious: null },
        { valueId: 'g5', time: '2026-12-18', actual: 2.8, forecast: 2.7, previous: 2.6, revisedPrevious: null },
      ],
    },
    {
      eventId: '840040010',
      name: 'ISM Manufacturing PMI',
      countryCode: 'US',
      currency: 'USD',
      importance: 'MODERATE',
      sector: 'Business',
      eventCode: 'ism-manufacturing-pmi',
      valueId: '2027010401',
      releaseTime: '2027-01-04T15:00:00Z',
      actual: null,
      forecast: 50.4,
      previous: 50.8,
      revisedPrevious: 50.6,
      unit: 'pts',
      multiplier: '',
      snapshotAt,
      source: 'Calibrated Preview',
      history: [
        { valueId: 'm1', time: '2026-08-03', actual: 49.4, forecast: 49.1, previous: 48.9, revisedPrevious: null },
        { valueId: 'm2', time: '2026-09-01', actual: 49.8, forecast: 49.6, previous: 49.4, revisedPrevious: null },
        { valueId: 'm3', time: '2026-10-01', actual: 50.1, forecast: 49.9, previous: 49.8, revisedPrevious: null },
        { valueId: 'm4', time: '2026-11-02', actual: 49.9, forecast: 50.2, previous: 50.1, revisedPrevious: null },
        { valueId: 'm5', time: '2026-12-01', actual: 50.8, forecast: 50.1, previous: 49.9, revisedPrevious: 50.6 },
      ],
    },
    {
      eventId: '840010012',
      name: 'FOMC Interest Rate Decision',
      countryCode: 'US',
      currency: 'USD',
      importance: 'HIGH',
      sector: 'Money',
      eventCode: 'fed-interest-rate-decision',
      valueId: '2027012701',
      releaseTime: '2027-01-27T19:00:00Z',
      actual: null,
      forecast: 4.5,
      previous: 4.25,
      revisedPrevious: null,
      unit: '%',
      multiplier: '',
      snapshotAt,
      source: 'Calibrated Preview',
      history: [
        { valueId: 'f1', time: '2026-05-06', actual: 4.25, forecast: 4.25, previous: 4.25, revisedPrevious: null },
        { valueId: 'f2', time: '2026-06-17', actual: 4.25, forecast: 4.25, previous: 4.25, revisedPrevious: null },
        { valueId: 'f3', time: '2026-07-29', actual: 4.25, forecast: 4.25, previous: 4.25, revisedPrevious: null },
        { valueId: 'f4', time: '2026-09-16', actual: 4.25, forecast: 4.25, previous: 4.25, revisedPrevious: null },
        { valueId: 'f5', time: '2026-11-05', actual: 4.25, forecast: 4.25, previous: 4.25, revisedPrevious: null },
        { valueId: 'f6', time: '2026-12-16', actual: 4.25, forecast: 4.25, previous: 4.25, revisedPrevious: null },
      ],
    },
  ];
}

export function generateMt5PythonBridgeScript(appBaseUrl: string): string {
  const pushEndpoint = `${appBaseUrl.replace(/\/$/, '')}/api/mt5/ingest/market`;
  return `"""
Vaal ADP Terminal — MetaTrader 5 Local Bridge Server (Windows)
Docs: ${MQL5_CALENDAR_DOCS.pythonMt5}

Kenapa pakai server lokal (127.0.0.1:8765)?
Preview AI Studio (ais-dev / ais-pre) memakai cookie login browser, sehingga
POST langsung dari Python ke cloud terkena redirect 302 (__cookie_check.html).
Dengan bridge lokal ini, browser Anda langsung membaca data MT5 dari komputer
Anda sendiri secara real-time — tanpa token, tanpa ngrok, tanpa error 302!

Install: pip install MetaTrader5
Jalankan: python vaal_mt5_bridge.py
Lalu di aplikasi buka: Sumber Data & API -> MT5 Python -> Hubungkan Local Bridge

(Opsional) Mode Push untuk server self-hosted publik tanpa login cookie:
  pip install MetaTrader5 requests
  python vaal_mt5_bridge.py --push
"""
import json
import os
import sys
import threading
import time
from datetime import datetime, timedelta, timezone
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import parse_qs, urlparse

import MetaTrader5 as mt5

HOST = os.getenv("VAAL_MT5_HOST", "127.0.0.1")
PORT = int(os.getenv("VAAL_MT5_PORT", "8765"))
PUSH_ENDPOINT = os.getenv("VAAL_MT5_INGEST_URL", "${pushEndpoint}")
PUSH_TOKEN = os.getenv("MT5_BRIDGE_TOKEN", "")

# Jika broker memakai suffix (mis. XAUUSDm / XAUUSD.c), ubah nama simbol di sini.
SYMBOLS = ["XAUUSD", "XAGUSD", "EURUSD", "GBPUSD", "USDJPY", "US500", "USOIL", "DXY"]

TIMEFRAMES = {
    "M1": mt5.TIMEFRAME_M1,
    "M5": mt5.TIMEFRAME_M5,
    "M15": mt5.TIMEFRAME_M15,
    "M30": mt5.TIMEFRAME_M30,
    "H1": mt5.TIMEFRAME_H1,
    "H4": mt5.TIMEFRAME_H4,
    "D1": mt5.TIMEFRAME_D1,
    "W1": mt5.TIMEFRAME_W1,
}

MQL5_LONG_MIN = -9223372036854775808
MT5_LOCK = threading.Lock()
STATE = {
    "broker": None,
    "server": None,
    "lastHeartbeat": None,
    "calendarEvents": [],
    "lastCalendarSnapshot": None,
}


def infer_category(sym: str) -> str:
    s = sym.upper()
    if s.startswith(("XAU", "XAG", "XPT", "XPD")):
        return "Metals"
    if s.startswith(("USOIL", "UKOIL", "WTI", "BRENT", "NGAS")):
        return "Commodities"
    if s.startswith(("DXY", "US500", "SPX", "US30", "NAS", "USTEC", "GER")):
        return "Indices"
    return "FX"


def unscale_mql5(val):
    if val is None or val == "":
        return None
    if isinstance(val, str) and val.strip() == str(MQL5_LONG_MIN):
        return None
    try:
        num = float(val)
    except (TypeError, ValueError):
        return None
    if abs(num) > 1e15:
        return None
    return round(num / 1_000_000.0, 4)


def norm_importance(raw) -> str:
    if str(raw).upper() in ("3", "HIGH"):
        return "HIGH"
    if str(raw).upper() in ("2", "MODERATE", "MED"):
        return "MODERATE"
    if str(raw).upper() in ("1", "LOW"):
        return "LOW"
    return "NONE"


def get_quote(sym: str):
    info = mt5.symbol_info(sym)
    tick = mt5.symbol_info_tick(sym)
    if not info or not tick:
        return None
    bid = float(tick.bid)
    ask = float(tick.ask)
    last = float(tick.last) if tick.last else round((bid + ask) / 2.0, info.digits)
    book = mt5.market_book_get(sym)
    daily_change_pct = 0.0
    d1 = mt5.copy_rates_from_pos(sym, mt5.TIMEFRAME_D1, 0, 2)
    if d1 is not None and len(d1) >= 2 and float(d1[0]["close"]) > 0:
        daily_change_pct = round(((last - float(d1[0]["close"])) / float(d1[0]["close"])) * 100.0, 2)
    return {
        "symbol": sym,
        "description": info.description or sym,
        "category": infer_category(sym),
        "digits": int(info.digits),
        "bid": bid,
        "ask": ask,
        "spreadPts": int(info.spread),
        "last": last,
        "tickVolume": int(getattr(tick, "volume_real", 0) or tick.volume or 0),
        "dailyChangePct": daily_change_pct,
        "depthSupported": bool(book),
        "updatedAt": datetime.fromtimestamp(int(tick.time), tz=timezone.utc).isoformat(),
        "source": "MT5 Bridge Live",
    }


def get_all_quotes():
    quotes = []
    with MT5_LOCK:
        for sym in SYMBOLS:
            q = get_quote(sym)
            if q:
                quotes.append(q)
    if quotes:
        STATE["lastHeartbeat"] = datetime.now(tz=timezone.utc).isoformat()
    return quotes


def get_market_snapshot(symbol: str, tf_name: str):
    tf_code = TIMEFRAMES.get(tf_name, mt5.TIMEFRAME_D1)
    with MT5_LOCK:
        mt5.symbol_select(symbol, True)
        quote = get_quote(symbol)
        if not quote:
            return None

        now = datetime.now(tz=timezone.utc)
        raw_ticks = mt5.copy_ticks_range(symbol, now - timedelta(minutes=30), now, mt5.COPY_TICKS_ALL)
        ticks = []
        if raw_ticks is not None:
            for t in raw_ticks[-150:]:
                ms = int(t["time_msc"])
                ticks.append({
                    "timeMs": ms,
                    "timeIso": datetime.fromtimestamp(ms / 1000.0, tz=timezone.utc).isoformat(),
                    "bid": float(t["bid"]),
                    "ask": float(t["ask"]),
                    "last": float(t["last"]) or float(t["bid"]),
                    "volume": int(t["volume"]),
                    "flags": int(t["flags"]),
                })

        book = mt5.market_book_get(symbol)
        depth = []
        if book:
            for lvl in book:
                depth.append({
                    "type": "SELL" if lvl.type in (mt5.BOOK_TYPE_SELL, mt5.BOOK_TYPE_SELL_MARKET) else "BUY",
                    "price": float(lvl.price),
                    "volume": float(lvl.volume_dbl or lvl.volume),
                })

        rates = mt5.copy_rates_from_pos(symbol, tf_code, 0, 200)
        candles = []
        if rates is not None:
            fmt = "%Y-%m-%d" if tf_name in ("D1", "W1") else "%m-%d %H:%M"
            for r in rates:
                ts = int(r["time"])
                candles.append({
                    "time": datetime.fromtimestamp(ts, tz=timezone.utc).strftime(fmt),
                    "timestampMs": ts * 1000,
                    "open": float(r["open"]),
                    "high": float(r["high"]),
                    "low": float(r["low"]),
                    "close": float(r["close"]),
                    "volume": int(r["tick_volume"]),
                })

    now_iso = datetime.now(tz=timezone.utc).isoformat()
    STATE["lastHeartbeat"] = now_iso
    return {
        "symbol": symbol,
        "timeframe": tf_name,
        "source": "MT5 Bridge Live",
        "snapshotAt": now_iso,
        "quote": quote,
        "ticks": ticks,
        "candles": candles,
        "depth": depth,
    }


class BridgeHandler(BaseHTTPRequestHandler):
    def log_message(self, fmt, *args):
        sys.stdout.write(f"[{datetime.now().strftime('%H:%M:%S')}] {fmt % args}\\n")

    def _cors(self):
        self.send_header("Access-Control-Allow-Origin", "*")
        self.send_header("Access-Control-Allow-Methods", "GET, POST, OPTIONS")
        self.send_header("Access-Control-Allow-Headers", "Content-Type, Authorization")
        self.send_header("Access-Control-Allow-Private-Network", "true")

    def _send_json(self, code: int, payload):
        body = json.dumps(payload).encode("utf-8")
        self.send_response(code)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        self._cors()
        self.end_headers()
        self.wfile.write(body)

    def do_OPTIONS(self):
        self.send_response(204)
        self._cors()
        self.end_headers()

    def do_GET(self):
        parsed = urlparse(self.path)
        path = parsed.path.rstrip("/") or "/"
        qs = parse_qs(parsed.query)

        if path == "/status":
            quotes = get_all_quotes()
            self._send_json(200, {
                "connected": True,
                "mode": "poll_live",
                "tokenRequired": False,
                "lastHeartbeat": STATE["lastHeartbeat"] or datetime.now(tz=timezone.utc).isoformat(),
                "lastCalendarSnapshot": STATE["lastCalendarSnapshot"],
                "symbols": [q["symbol"] for q in quotes],
                "calendarEventCount": len(STATE["calendarEvents"]),
                "broker": STATE["broker"],
                "accountServer": STATE["server"],
            })
            return

        if path == "/assets":
            quotes = get_all_quotes()
            self._send_json(200, {
                "source": "MT5 Bridge Live" if quotes else "offline_preview",
                "lastHeartbeat": STATE["lastHeartbeat"],
                "quotes": quotes,
            })
            return

        if path == "/market":
            sym = (qs.get("symbol", ["XAUUSD"])[0] or "XAUUSD").upper().strip()
            tf = (qs.get("timeframe", ["D1"])[0] or "D1").upper().strip()
            if tf not in TIMEFRAMES:
                self._send_json(400, {"error": "Invalid timeframe"})
                return
            snap = get_market_snapshot(sym, tf)
            if not snap:
                self._send_json(404, {"error": f"Symbol {sym} not found in MT5 Market Watch"})
                return
            self._send_json(200, snap)
            return

        if path == "/calendar":
            events = STATE["calendarEvents"]
            self._send_json(200, {
                "source": "MQL5 Calendar Live" if events else "offline_preview",
                "snapshotAt": STATE["lastCalendarSnapshot"],
                "eventCount": len(events),
                "events": events,
            })
            return

        self._send_json(200, {"service": "Vaal MT5 Local Bridge", "endpoints": ["/status", "/assets", "/market", "/calendar", "/ingest/calendar"]})

    def do_POST(self):
        parsed = urlparse(self.path)
        if parsed.path.rstrip("/") != "/ingest/calendar":
            self._send_json(404, {"error": "Unknown POST endpoint"})
            return
        try:
            length = int(self.headers.get("Content-Length", "0"))
            raw = self.rfile.read(length) if length > 0 else b"{}"
            data = json.loads(raw.decode("utf-8"))
        except Exception as exc:
            self._send_json(400, {"error": f"Invalid JSON: {exc}"})
            return

        scaled = bool(data.get("scaled", False))
        conv = unscale_mql5 if scaled else (lambda v: None if v in (None, "") else float(v))
        snap_at = datetime.now(tz=timezone.utc).isoformat()
        normalized = []
        for ev in data.get("events", []):
            hist = []
            for h in ev.get("history", []):
                hist.append({
                    "valueId": str(h.get("valueId", "")),
                    "time": str(h.get("time", "")),
                    "actual": conv(h.get("actual")),
                    "forecast": conv(h.get("forecast")),
                    "previous": conv(h.get("previous")),
                    "revisedPrevious": conv(h.get("revisedPrevious")),
                })
            normalized.append({
                "eventId": str(ev.get("eventId", "")),
                "name": str(ev.get("name", "")),
                "countryCode": str(ev.get("countryCode", "")),
                "currency": str(ev.get("currency", "USD")).upper(),
                "importance": norm_importance(ev.get("importance")),
                "sector": str(ev.get("sector", "Macro")),
                "eventCode": str(ev.get("eventCode", "")),
                "valueId": str(ev.get("valueId", "")),
                "releaseTime": str(ev.get("releaseTime", "")).replace(".", "-").replace(" ", "T"),
                "actual": conv(ev.get("actual")),
                "forecast": conv(ev.get("forecast")),
                "previous": conv(ev.get("previous")),
                "revisedPrevious": conv(ev.get("revisedPrevious")),
                "unit": str(ev.get("unit", "")),
                "multiplier": str(ev.get("multiplier", "")),
                "history": hist,
                "snapshotAt": snap_at,
                "source": "MQL5 Calendar Live",
            })

        STATE["calendarEvents"] = normalized
        STATE["lastCalendarSnapshot"] = snap_at
        STATE["lastHeartbeat"] = snap_at
        self._send_json(200, {"ok": True, "eventCount": len(normalized), "snapshotAt": snap_at})


def run_push_loop():
    import requests  # Only needed in --push mode

    headers = {"Content-Type": "application/json"}
    if PUSH_TOKEN:
        headers["Authorization"] = f"Bearer {PUSH_TOKEN}"

    print(f"Push mode -> {PUSH_ENDPOINT}")
    cycle = 0
    while True:
        quotes = get_all_quotes()
        target = SYMBOLS[cycle % len(SYMBOLS)]
        snap = get_market_snapshot(target, "D1")
        payload = {
            "broker": STATE["broker"],
            "server": STATE["server"],
            "quotes": quotes,
            "symbol": target,
            "ticks": snap["ticks"] if snap else [],
            "depth": snap["depth"] if snap else [],
            "depthSupported": bool(snap and snap["quote"]["depthSupported"]),
            "ratesByTimeframe": {"D1": snap["candles"]} if (snap and cycle % 5 == 0) else {},
        }
        try:
            resp = requests.post(PUSH_ENDPOINT, json=payload, headers=headers, timeout=10, allow_redirects=False)
            print(f"[{datetime.now().strftime('%H:%M:%S')}] {target} -> HTTP {resp.status_code}")
            if resp.status_code in (301, 302, 307):
                print("  -> Redirect terdeteksi (kemungkinan cookie auth preview). Gunakan mode lokal tanpa --push!")
        except Exception as exc:
            print(f"  -> Error: {exc}")
        cycle += 1
        time.sleep(2.0)


def main():
    if not mt5.initialize():
        raise SystemExit(f"mt5.initialize() failed: {mt5.last_error()}")

    acc = mt5.account_info()
    STATE["broker"] = acc.company if acc else None
    STATE["server"] = acc.server if acc else None

    active_symbols = []
    for sym in SYMBOLS:
        if mt5.symbol_select(sym, True):
            mt5.market_book_add(sym)
            active_symbols.append(sym)
    print(f"Connected to MT5: {STATE['broker']} / {STATE['server']}")
    print(f"Active symbols ({len(active_symbols)}): {', '.join(active_symbols)}")

    try:
        if "--push" in sys.argv:
            run_push_loop()
        else:
            server = ThreadingHTTPServer((HOST, PORT), BridgeHandler)
            print(f"Local Bridge READY at http://{HOST}:{PORT}")
            print("Buka app -> Sumber Data & API -> MT5 Python -> klik 'Hubungkan Bridge Lokal'.")
            print("Tekan Ctrl+C untuk berhenti.")
            server.serve_forever()
    except KeyboardInterrupt:
        print("\\nStopping bridge...")
    finally:
        for sym in active_symbols:
            mt5.market_book_release(sym)
        mt5.shutdown()


if __name__ == "__main__":
    main()
`;
}

export function generateMql5CalendarEaScript(_appBaseUrl: string): string {
  const endpoint = `http://127.0.0.1:8765/ingest/calendar`;
  return `//+------------------------------------------------------------------+
//| VaalCalendarExporter.mq5                                         |
//| Official MQL5 Economic Calendar -> Vaal MT5 Local Bridge         |
//| Docs: ${MQL5_CALENDAR_DOCS.calendarDocs}
//| Book: ${MQL5_CALENDAR_DOCS.calendarBook}
//| Structs: ${MQL5_CALENDAR_DOCS.calendarStructs}
//| Add http://127.0.0.1:8765 to MT5 Tools > Options >               |
//| Expert Advisors > Allow WebRequest for listed URL.               |
//+------------------------------------------------------------------+
#property copyright "Vaal ADP Terminal"
#property version   "1.10"
#property strict

input string InpIngestUrl     = "${endpoint}";
input string InpBridgeToken   = "";    // Optional (only needed for public --push server)
input int    InpIntervalSec   = 300;   // Snapshot refresh interval
input int    InpDaysBack      = 180;   // Historical lookback days
input int    InpDaysForward   = 45;    // Upcoming release window

string EscapeJson(const string s)
{
   string out = s;
   StringReplace(out, "\\\\", "\\\\\\\\");
   StringReplace(out, "\\"", "\\\\\\"");
   return out;
}

string ValToJson(const long v)
{
   if(v == LONG_MIN) return "null";
   return IntegerToString(v);
}

void PushCalendarSnapshot()
{
   datetime fromTime = TimeCurrent() - InpDaysBack * 86400;
   datetime toTime   = TimeCurrent() + InpDaysForward * 86400;

   MqlCalendarCountry countries[];
   if(CalendarCountries(countries) <= 0)
   {
      Print("CalendarCountries() failed: ", GetLastError());
      return;
   }

   string json = "{\\"scaled\\":true,\\"events\\":[";
   bool first = true;

   for(int c = 0; c < ArraySize(countries); c++)
   {
      string cur = countries[c].currency;
      if(cur != "USD" && cur != "EUR" && cur != "GBP" && cur != "JPY" && cur != "CNY" && cur != "AUD" && cur != "CAD" && cur != "CHF")
         continue;

      MqlCalendarEvent events[];
      if(CalendarEventByCountry(countries[c].code, events) <= 0)
         continue;

      for(int e = 0; e < ArraySize(events); e++)
      {
         if(events[e].importance < CALENDAR_IMPORTANCE_MODERATE)
            continue;

         MqlCalendarValue vals[];
         int vc = CalendarValueHistory(vals, fromTime, toTime, countries[c].code, cur);
         if(vc <= 0) continue;

         // Filter history values for this specific event_id
         string hist = "[";
         bool hFirst = true;
         int latestIdx = -1;

         for(int i = 0; i < vc; i++)
         {
            if(vals[i].event_id != events[e].id) continue;
            latestIdx = i;
            if(!hFirst) hist += ",";
            hFirst = false;
            hist += "{\\"valueId\\":\\"" + IntegerToString((long)vals[i].id) + "\\","
                  + "\\"time\\":\\"" + TimeToString(vals[i].time, TIME_DATE|TIME_MINUTES) + "\\","
                  + "\\"actual\\":" + ValToJson(vals[i].actual_value) + ","
                  + "\\"forecast\\":" + ValToJson(vals[i].forecast_value) + ","
                  + "\\"previous\\":" + ValToJson(vals[i].prev_value) + ","
                  + "\\"revisedPrevious\\":" + ValToJson(vals[i].revised_prev_value) + "}";
         }
         hist += "]";
         if(latestIdx < 0) continue;

         MqlCalendarValue lv = vals[latestIdx];
         if(!first) json += ",";
         first = false;

         json += "{\\"eventId\\":\\"" + IntegerToString((long)events[e].id) + "\\","
               + "\\"name\\":\\"" + EscapeJson(events[e].name) + "\\","
               + "\\"countryCode\\":\\"" + countries[c].code + "\\","
               + "\\"currency\\":\\"" + cur + "\\","
               + "\\"importance\\":" + IntegerToString((int)events[e].importance) + ","
               + "\\"eventCode\\":\\"" + EscapeJson(events[e].event_code) + "\\","
               + "\\"valueId\\":\\"" + IntegerToString((long)lv.id) + "\\","
               + "\\"releaseTime\\":\\"" + TimeToString(lv.time, TIME_DATE|TIME_MINUTES) + "\\","
               + "\\"actual\\":" + ValToJson(lv.actual_value) + ","
               + "\\"forecast\\":" + ValToJson(lv.forecast_value) + ","
               + "\\"previous\\":" + ValToJson(lv.prev_value) + ","
               + "\\"revisedPrevious\\":" + ValToJson(lv.revised_prev_value) + ","
               + "\\"history\\":" + hist + "}";
      }
   }
   json += "]}";

   char post[], result[];
   string headers = "Content-Type: application/json\\r\\n";
   if(StringLen(InpBridgeToken) > 0)
      headers += "Authorization: Bearer " + InpBridgeToken + "\\r\\n";

   StringToCharArray(json, post, 0, WHOLE_ARRAY, CP_UTF8);
   if(ArraySize(post) > 0) ArrayResize(post, ArraySize(post) - 1);

   string respHeaders;
   int code = WebRequest("POST", InpIngestUrl, headers, 10000, post, result, respHeaders);
   Print("VaalCalendarExporter -> HTTP ", code);
}

int OnInit()
{
   EventSetTimer(MathMax(60, InpIntervalSec));
   PushCalendarSnapshot();
   return(INIT_SUCCEEDED);
}

void OnDeinit(const int reason) { EventKillTimer(); }
void OnTimer() { PushCalendarSnapshot(); }
`;
}
