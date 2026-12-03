"use client";

import { useEffect, useMemo, useState, useTransition } from "react";
import {
  BINANCE_REPLAY_DATE,
  BINANCE_REPLAY_SYMBOL,
  formatUsdt,
  type BinanceReplayCandle,
} from "@/domain/binance-replay";
import {
  advanceReplayCursor,
  initialReplayCursor,
  isReplayComplete,
  visibleReplayItems,
  type ReplaySpeed,
} from "@/domain/replay-playback";
import { loadBinanceReplayCandles } from "./binance-replay-actions";

const utcTime = (timestamp: string) => new Intl.DateTimeFormat("en-GB", {
  hour: "2-digit", minute: "2-digit", second: "2-digit", hour12: false, timeZone: "UTC",
}).format(new Date(timestamp));
const volume = (value: number) => `${new Intl.NumberFormat("en-US", { maximumFractionDigits: 8 }).format(value)} BTC`;

function BinanceCandleChart({ candles }: { candles: BinanceReplayCandle[] }) {
  const shown = candles.slice(-90);
  const minimum = Math.min(...shown.map((candle) => candle.lowUnits));
  const maximum = Math.max(...shown.map((candle) => candle.highUnits));
  const range = Math.max(1, maximum - minimum);
  const width = 1200;
  const height = 430;
  const top = 24;
  const plotHeight = height - top - 42;
  const plotWidth = width - 114;
  const step = plotWidth / 90;
  const y = (value: number) => top + (maximum - value) / range * plotHeight;

  return <div className="tl-replay-chart" aria-label="One-second BTCUSDT candlesticks revealed so far">
    <svg role="img" viewBox={`0 0 ${width} ${height}`} preserveAspectRatio="none">
      <title>Historical one-second BTCUSDT candles; future candles are hidden</title>
      {Array.from({ length: 5 }, (_, index) => {
        const level = maximum - range * index / 4;
        const lineY = top + plotHeight * index / 4;
        return <g key={index}><line className="tl-replay-gridline" x1="0" x2={width - 80} y1={lineY} y2={lineY} /><text className="tl-replay-axis-label" x={width - 73} y={lineY + 4}>{formatUsdt(Math.round(level))}</text></g>;
      })}
      {shown.map((candle, index) => {
        const x = 20 + step * (index + 0.5);
        return <g key={candle.timestampUtc} className={candle.closeUnits >= candle.openUnits ? "tl-replay-up" : "tl-replay-down"}>
          <line x1={x} x2={x} y1={y(candle.highUnits)} y2={y(candle.lowUnits)} />
          <rect x={x - 4} y={Math.min(y(candle.openUnits), y(candle.closeUnits))} width={8} height={Math.max(2, Math.abs(y(candle.closeUnits) - y(candle.openUnits)))} />
        </g>;
      })}
      {shown[0] && <text className="tl-replay-time-label" x="20" y={height - 12}>{utcTime(shown[0].timestampUtc)} UTC</text>}
      {shown.at(-1) && <text className="tl-replay-time-label" x={width - 95} y={height - 12} textAnchor="end">{utcTime(shown.at(-1)!.timestampUtc)} UTC</text>}
    </svg>
  </div>;
}

export function BinanceReplayPanel() {
  const [layout, setLayout] = useState<"chart-first" | "research-desk">("chart-first");
  const [hourUtc, setHourUtc] = useState(0);
  const [loadedHour, setLoadedHour] = useState<number | null>(null);
  const [candles, setCandles] = useState<BinanceReplayCandle[]>([]);
  const [cursor, setCursor] = useState(-1);
  const [playing, setPlaying] = useState(false);
  const [speed, setSpeed] = useState<ReplaySpeed>(1);
  const [error, setError] = useState("");
  const [loading, startLoading] = useTransition();
  const visible = useMemo(() => visibleReplayItems(candles, cursor), [candles, cursor]);
  const current = visible.at(-1) ?? null;
  const finished = isReplayComplete(cursor, candles.length);
  const running = playing && !finished;
  const summary = useMemo(() => visible.length ? {
    open: visible[0].openUnits,
    high: Math.max(...visible.map((candle) => candle.highUnits)),
    low: Math.min(...visible.map((candle) => candle.lowUnits)),
    close: visible.at(-1)!.closeUnits,
    volume: visible.reduce((total, candle) => total + candle.volumeBtc, 0),
  } : null, [visible]);

  useEffect(() => {
    if (!running) return;
    const timer = window.setInterval(() => setCursor((value) => advanceReplayCursor(value, candles.length)), 1_000 / speed);
    return () => window.clearInterval(timer);
  }, [candles.length, running, speed]);

  const load = () => startLoading(async () => {
    setError("");
    setPlaying(false);
    setCandles([]);
    setCursor(-1);
    setLoadedHour(null);
    const result = await loadBinanceReplayCandles(hourUtc);
    if (!result.ok) { setError(result.error); return; }
    setCandles(result.candles);
    setCursor(initialReplayCursor(result.candles.length));
    setLoadedHour(hourUtc);
  });

  const play = (nextSpeed: ReplaySpeed) => {
    if (running && speed === nextSpeed) { setPlaying(false); return; }
    if (finished) setCursor(initialReplayCursor(candles.length));
    setSpeed(nextSpeed);
    setPlaying(true);
  };
  const stop = () => { setPlaying(false); setSpeed(1); setCursor(initialReplayCursor(candles.length)); };

  return <main className="page-canvas replay-page replay-studio" data-layout={layout}>
    <div className="replay-studio-top"><div><p className="section-kicker">Historical practice / Binance archive</p><h1>BTCUSDT Replay</h1></div><div className="replay-view-switch" role="group" aria-label="Replay layout"><button type="button" aria-pressed={layout === "chart-first"} onClick={() => setLayout("chart-first")}>Chart-first</button><button type="button" aria-pressed={layout === "research-desk"} onClick={() => setLayout("research-desk")}>Research desk</button></div></div>
    <section className="replay-session-bar" aria-label="BTC session selection">
      <div className="replay-provider-heading"><div><p className="section-kicker">One-day prototype</p><h2>Choose an hour of the supplied BTC day</h2><p>Binance spot BTCUSDT, 30 November 2026 UTC. Prices are in USDT; volume is in BTC. No INR conversion.</p></div></div>
      <div className="replay-toolbar binance-replay-toolbar">
        <label>Market<span className="replay-fixed-value">BTC / USDT spot</span></label>
        <label>Date (UTC)<span className="replay-fixed-value">{BINANCE_REPLAY_DATE}</span></label>
        <label>Hour (UTC)<select value={hourUtc} onChange={(event) => { setHourUtc(Number(event.target.value)); setPlaying(false); setCandles([]); setLoadedHour(null); setCursor(-1); }}>
          {Array.from({ length: 24 }, (_, hour) => <option key={hour} value={hour}>{String(hour).padStart(2, "0")}:00–{String(hour).padStart(2, "0")}:59 UTC</option>)}
        </select></label>
        <label>Interval<span className="replay-fixed-value">1 second</span></label>
        <button className="primary-action" type="button" onClick={load} disabled={loading}>{loading ? "Validating day…" : "Load hour"}</button>
      </div>
      {error && <div className="replay-error" role="alert">{error}</div>}
    </section>
    <div className="replay-layout replay-studio-layout">
      <section className="replay-stage">
        <div className="replay-chart-header"><div><strong>{loadedHour === null ? "No hour loaded" : BINANCE_REPLAY_SYMBOL}</strong><span>{loadedHour === null ? "Choose a UTC hour to begin" : `${BINANCE_REPLAY_DATE} · ${String(loadedHour).padStart(2, "0")}:00 UTC · Binance spot · 1-second candles`}</span>{current && <div className="replay-chart-ohlcv"><span>O {formatUsdt(current.openUnits)}</span><span>H {formatUsdt(current.highUnits)}</span><span>L {formatUsdt(current.lowUnits)}</span><span>C {formatUsdt(current.closeUnits)}</span><span>Vol {volume(current.volumeBtc)}</span></div>}</div><span className="replay-chart-status">{current ? `${utcTime(current.timestampUtc)} UTC · ${running ? `${speed}x playing` : finished ? "Complete" : "Paused"}` : "Waiting for hour"}</span></div>
        {current ? <BinanceCandleChart candles={visible} /> : <div className="chart-placeholder"><div className="chart-grid-lines" /><div className="chart-message"><strong>No BTC hour loaded</strong><p>Only the supplied, validated historical candles will be shown.</p></div></div>}
        <div className="replay-controls"><button type="button" onClick={() => { setPlaying(false); setCursor((value) => advanceReplayCursor(value, candles.length)); }} disabled={!candles.length || finished}>Step 1s</button><button className={running && speed === 1 ? "active" : ""} type="button" onClick={() => play(1)} disabled={!candles.length}>{running && speed === 1 ? "Pause" : finished ? "Replay" : "Play 1x"}</button><button className={running && speed === 4 ? "active" : ""} type="button" onClick={() => play(4)} disabled={!candles.length}>{running && speed === 4 ? "Pause 4x" : "Fast-forward 4x"}</button><button type="button" onClick={stop} disabled={!candles.length || (!running && cursor === 0)}>Stop</button></div>
        <div className="replay-progress" aria-label="BTC replay progress"><span>{candles.length ? `${visible.length} of ${candles.length} seconds revealed` : "No hour loaded"}</span><div role="progressbar" aria-label="Seconds revealed" aria-valuemin={0} aria-valuemax={candles.length} aria-valuenow={visible.length}><span style={{ width: `${candles.length ? visible.length / candles.length * 100 : 0}%` }} /></div><span>{current ? `${utcTime(current.timestampUtc)} UTC` : "—"}</span></div>
        {summary && <div className="replay-data-summary" aria-label="Revealed BTC hour summary"><div><span>Seconds</span><strong>{visible.length} / {candles.length}</strong></div><div><span>Open</span><strong>{formatUsdt(summary.open)}</strong></div><div><span>High</span><strong>{formatUsdt(summary.high)}</strong></div><div><span>Low</span><strong>{formatUsdt(summary.low)}</strong></div><div><span>Close</span><strong>{formatUsdt(summary.close)}</strong></div><div><span>Volume</span><strong>{volume(summary.volume)}</strong></div></div>}
        {candles.length > 0 && <details className="replay-candle-table"><summary>Revealed candles <span>Latest {Math.min(8, visible.length)} of {visible.length}</span></summary><div className="replay-candle-table-content"><table><thead><tr><th>Time (UTC)</th><th>Open (USDT)</th><th>High (USDT)</th><th>Low (USDT)</th><th>Close (USDT)</th><th>Volume (BTC)</th></tr></thead><tbody>{visible.slice(-8).map((candle) => <tr key={candle.timestampUtc}><td>{utcTime(candle.timestampUtc)}</td><td>{formatUsdt(candle.openUnits)}</td><td>{formatUsdt(candle.highUnits)}</td><td>{formatUsdt(candle.lowUnits)}</td><td>{formatUsdt(candle.closeUnits)}</td><td>{volume(candle.volumeBtc)}</td></tr>)}</tbody></table><p>Showing only revealed seconds. Future seconds stay hidden until playback advances.</p></div></details>}
      </section>
      <aside className="replay-side"><section><p className="section-kicker">Latest revealed candle</p><h2>{current ? `${utcTime(current.timestampUtc)} UTC` : "Not loaded"}</h2><dl><div><dt>Open</dt><dd>{current ? formatUsdt(current.openUnits) : "—"}</dd></div><div><dt>High</dt><dd>{current ? formatUsdt(current.highUnits) : "—"}</dd></div><div><dt>Low</dt><dd>{current ? formatUsdt(current.lowUnits) : "—"}</dd></div><div><dt>Close</dt><dd>{current ? formatUsdt(current.closeUnits) : "—"}</dd></div><div><dt>Volume</dt><dd>{current ? volume(current.volumeBtc) : "—"}</dd></div></dl></section><section><p className="section-kicker">Dataset and boundaries</p><h2>{candles.length ? "Validated hour" : "Not loaded"}</h2><dl><div><dt>Provider</dt><dd>Binance archive</dd></div><div><dt>Market</dt><dd>Spot BTCUSDT</dd></div><div><dt>Interval</dt><dd>1 second</dd></div><div><dt>Storage</dt><dd>In memory</dd></div></dl><p>The bundled archive covers only {BINANCE_REPLAY_DATE} UTC. Select one hour at a time for browser performance. No orders, fills, positions, or Journal changes.</p></section></aside>
    </div>
  </main>;
}
