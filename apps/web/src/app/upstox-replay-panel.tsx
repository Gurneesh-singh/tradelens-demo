"use client";

import { useEffect, useMemo, useState, useTransition } from "react";
import { dateKeyInIndia, type ReplayCandle, type UpstoxInstrument } from "@/domain/upstox-market-data";
import {
  advanceReplayCursor,
  initialReplayCursor,
  isReplayComplete,
  visibleReplayItems,
  type ReplaySpeed,
} from "@/domain/replay-playback";
import { formatInrFromPaise } from "@/domain/trades/realised-pnl";
import { loadUpstoxReplayCandles, searchUpstoxReplayInstruments } from "./replay-actions";

const inr = (value: number) => formatInrFromPaise(value);
const istTime = (value: string) => new Intl.DateTimeFormat("en-IN", {
  hour: "2-digit", minute: "2-digit", hour12: false, timeZone: "Asia/Kolkata",
}).format(new Date(value));

function instrumentLabel(instrument: UpstoxInstrument): string {
  const expiry = instrument.expiry ? ` · ${instrument.expiry}` : "";
  return `${instrument.tradingSymbol} — ${instrument.name} · ${instrument.segment} · ${instrument.instrumentType}${expiry}`;
}

function CandleChart({ candles, windowSize }: { candles: ReplayCandle[]; windowSize: number | null }) {
  const chart = useMemo(() => {
    const shown = windowSize === null ? candles : candles.slice(-windowSize);
    const minimum = Math.min(...shown.map((candle) => candle.lowPaise));
    const maximum = Math.max(...shown.map((candle) => candle.highPaise));
    const range = Math.max(1, maximum - minimum);
    const width = 1200;
    const height = 430;
    const left = 20;
    const right = 94;
    const top = 24;
    const bottom = 42;
    const plotHeight = height - top - bottom;
    const capacity = Math.max(12, windowSize ?? shown.length);
    const step = (width - left - right) / capacity;
    const bodyWidth = Math.max(2, Math.min(12, step * 0.68));
    const y = (value: number) => top + (maximum - value) / range * plotHeight;
    return {
      width, height, minimum, maximum,
      levels: Array.from({ length: 5 }, (_, index) => ({ value: maximum - range * index / 4, y: top + plotHeight * index / 4 })),
      marks: shown.map((candle, index) => ({
        key: candle.timestampUtc,
        x: left + step * (index + 0.5),
        openY: y(candle.openPaise), closeY: y(candle.closePaise),
        highY: y(candle.highPaise), lowY: y(candle.lowPaise),
        bodyWidth, rising: candle.closePaise >= candle.openPaise,
      })),
      firstTime: shown[0]?.timestampUtc,
      lastTime: shown.at(-1)?.timestampUtc,
    };
  }, [candles, windowSize]);

  return <div className="tl-replay-chart" aria-label={`One-minute OHLC candlesticks for revealed data, from ${inr(chart.minimum)} to ${inr(chart.maximum)}`}>
    <svg role="img" viewBox={`0 0 ${chart.width} ${chart.height}`} preserveAspectRatio="none">
      <title>Validated one-minute candlesticks; future candles are hidden</title>
      {chart.levels.map((level) => <g key={level.y}><line className="tl-replay-gridline" x1="0" x2={chart.width - 80} y1={level.y} y2={level.y} /><text className="tl-replay-axis-label" x={chart.width - 73} y={level.y + 4}>{inr(Math.round(level.value))}</text></g>)}
      {chart.marks.map((mark) => <g key={mark.key} className={mark.rising ? "tl-replay-up" : "tl-replay-down"}>
        <line x1={mark.x} x2={mark.x} y1={mark.highY} y2={mark.lowY} />
        <rect x={mark.x - mark.bodyWidth / 2} y={Math.min(mark.openY, mark.closeY)} width={mark.bodyWidth} height={Math.max(2, Math.abs(mark.closeY - mark.openY))} />
      </g>)}
      {chart.firstTime && <text className="tl-replay-time-label" x="20" y={chart.height - 12}>{istTime(chart.firstTime)} IST</text>}
      {chart.lastTime && <text className="tl-replay-time-label" x={chart.width - 95} y={chart.height - 12} textAnchor="end">{istTime(chart.lastTime)} IST</text>}
    </svg>
  </div>;
}

export function UpstoxReplayPanel({ message }: { message: string }) {
  const [layout, setLayout] = useState<"chart-first" | "research-desk">("chart-first");
  const [chartWindow, setChartWindow] = useState<number | null>(90);
  const [query, setQuery] = useState("");
  const [instruments, setInstruments] = useState<UpstoxInstrument[]>([]);
  const [instrumentKey, setInstrumentKey] = useState("");
  const [sessionDate, setSessionDate] = useState("");
  const [candles, setCandles] = useState<ReplayCandle[]>([]);
  const [replayCursor, setReplayCursor] = useState(-1);
  const [isPlaying, setIsPlaying] = useState(false);
  const [playbackSpeed, setPlaybackSpeed] = useState<ReplaySpeed>(1);
  const [error, setError] = useState("");
  const [searchMessage, setSearchMessage] = useState("");
  const [isSearching, startSearching] = useTransition();
  const [isLoading, startLoading] = useTransition();
  const selectedInstrument = instruments.find((instrument) => instrument.instrumentKey === instrumentKey) ?? null;
  const visibleCandles = useMemo(() => visibleReplayItems(candles, replayCursor), [candles, replayCursor]);
  const replayFinished = isReplayComplete(replayCursor, candles.length);
  const replayRunning = isPlaying && !replayFinished;
  const currentCandle = visibleCandles.at(-1) ?? null;
  const summary = useMemo(() => {
    if (visibleCandles.length === 0) return null;
    return {
      open: visibleCandles[0].openPaise,
      close: visibleCandles.at(-1)?.closePaise ?? visibleCandles[0].closePaise,
      high: Math.max(...visibleCandles.map((candle) => candle.highPaise)),
      low: Math.min(...visibleCandles.map((candle) => candle.lowPaise)),
      volume: visibleCandles.reduce((total, candle) => total + candle.volume, 0),
    };
  }, [visibleCandles]);

  const clearReplay = () => {
    setCandles([]);
    setReplayCursor(-1);
    setIsPlaying(false);
    setPlaybackSpeed(1);
  };

  useEffect(() => {
    if (!replayRunning || candles.length === 0) return;
    const timer = window.setInterval(() => {
      setReplayCursor((current) => advanceReplayCursor(current, candles.length));
    }, Math.max(80, 500 / playbackSpeed));
    return () => window.clearInterval(timer);
  }, [candles.length, playbackSpeed, replayRunning]);

  const search = () => startSearching(async () => {
    setError("");
    setSearchMessage("");
    clearReplay();
    const result = await searchUpstoxReplayInstruments(query);
    if (!result.ok) {
      setInstruments([]);
      setInstrumentKey("");
      setError(result.error);
      return;
    }
    setInstruments(result.instruments);
    setInstrumentKey(result.instruments[0]?.instrumentKey ?? "");
    setSearchMessage(result.instruments.length === 0 ? "No matching Upstox instruments were found." : `${result.instruments.length} matching instrument${result.instruments.length === 1 ? "" : "s"} found.`);
  });

  const load = () => {
    if (!selectedInstrument) {
      setError("Search for and select an Upstox instrument first.");
      return;
    }
    startLoading(async () => {
      setError("");
      clearReplay();
      const result = await loadUpstoxReplayCandles({ instrumentKey, sessionDate });
      if (!result.ok) {
        setError(result.error);
        return;
      }
      setCandles(result.candles);
      setReplayCursor(initialReplayCursor(result.candles.length));
      setIsPlaying(false);
      setPlaybackSpeed(1);
    });
  };

  const step = () => {
    setIsPlaying(false);
    setReplayCursor((current) => advanceReplayCursor(current, candles.length));
  };

  const togglePlay = () => {
    if (replayRunning) {
      setIsPlaying(false);
      return;
    }
    if (replayFinished) setReplayCursor(initialReplayCursor(candles.length));
    setPlaybackSpeed(1);
    setIsPlaying(true);
  };

  const fastForward = () => {
    if (replayRunning && playbackSpeed === 4) {
      setIsPlaying(false);
      return;
    }
    if (replayFinished) setReplayCursor(initialReplayCursor(candles.length));
    setPlaybackSpeed(4);
    setIsPlaying(true);
  };

  const stop = () => {
    setIsPlaying(false);
    setPlaybackSpeed(1);
    setReplayCursor(initialReplayCursor(candles.length));
  };

  const zoomIn = () => setChartWindow((size) => Math.max(20, Math.floor((size ?? visibleCandles.length) / 1.5)));
  const zoomOut = () => setChartWindow((size) => Math.min(Math.max(90, candles.length), Math.ceil((size ?? visibleCandles.length) * 1.5)));

  return <main className="page-canvas replay-page replay-studio" data-layout={layout}>
    <div className="replay-studio-top"><div><p className="section-kicker">Historical practice / Upstox</p><h1>Market Replay</h1></div><div className="replay-view-switch" role="group" aria-label="Replay layout"><button type="button" aria-pressed={layout === "chart-first"} onClick={() => setLayout("chart-first")}>Chart-first</button><button type="button" aria-pressed={layout === "research-desk"} onClick={() => setLayout("research-desk")}>Research desk</button></div></div>
    {message && <p className="replay-studio-note" role="status">{message}</p>}
    <section className="replay-session-bar" aria-label="Replay session selection">
        <div className="replay-provider-heading"><div><p className="section-kicker">Session setup</p><h2>Choose a market and trading day</h2><p>One-minute Upstox candles, kept in memory for historical study.</p></div></div>
        <div className="upstox-search-strip">
          <label>Symbol or company name<input value={query} placeholder="Example: RELIANCE or NIFTY" onChange={(event) => setQuery(event.target.value)} onKeyDown={(event) => { if (event.key === "Enter") search(); }} /></label>
          <button className="secondary-action" type="button" onClick={search} disabled={isSearching}>{isSearching ? "Searching…" : "Search"}</button>
        </div>
        {searchMessage && <p className="replay-search-message" role="status">{searchMessage}</p>}
        <div className="replay-toolbar upstox-replay-toolbar">
          <label>Upstox instrument<select value={instrumentKey} onChange={(event) => { setInstrumentKey(event.target.value); clearReplay(); }} disabled={instruments.length === 0}>
            {instruments.length === 0 ? <option value="">Search to choose an instrument</option> : instruments.map((instrument) => <option value={instrument.instrumentKey} key={instrument.instrumentKey}>{instrumentLabel(instrument)}</option>)}
          </select></label>
          <label>Trading date<input type="date" min="2022-01-01" max={dateKeyInIndia()} value={sessionDate} onChange={(event) => { setSessionDate(event.target.value); clearReplay(); }} /></label>
          <label className="replay-fixed-interval">Interval<span>1 minute</span></label>
          <button className="primary-action" type="button" onClick={load} disabled={isLoading || !selectedInstrument || !sessionDate}>{isLoading ? "Loading…" : "Load session"}</button>
        </div>
        {selectedInstrument && <div className="replay-selected-instrument"><strong>{selectedInstrument.tradingSymbol}</strong><span>{selectedInstrument.name}</span><span>{selectedInstrument.exchange} · {selectedInstrument.instrumentType}{selectedInstrument.expiry ? ` · expires ${selectedInstrument.expiry}` : ""}</span></div>}
        {error && <div className="replay-error" role="alert">{error}</div>}
    </section>
    <div className="replay-layout replay-studio-layout">
      <section className="replay-stage">
        <div className="replay-chart-header">
          <div><strong>{candles.length > 0 ? selectedInstrument?.tradingSymbol : "No session loaded"}</strong><span>{candles.length > 0 ? `${sessionDate} · Upstox · 1-minute candles` : "Choose an instrument and trading date to begin"}</span>{currentCandle && <div className="replay-chart-ohlcv"><span>O {inr(currentCandle.openPaise)}</span><span>H {inr(currentCandle.highPaise)}</span><span>L {inr(currentCandle.lowPaise)}</span><span>C {inr(currentCandle.closePaise)}</span><span>Vol {currentCandle.volume.toLocaleString("en-IN")}</span></div>}</div>
          <span className="replay-chart-status">{currentCandle ? `${istTime(currentCandle.timestampUtc)} IST · ${replayRunning ? `${playbackSpeed}x playing` : replayFinished ? "Complete" : "Paused"}` : "Waiting for session"}</span>
          <div className="replay-zoom" role="group" aria-label="Chart zoom"><button type="button" disabled={!candles.length} onClick={zoomOut} aria-label="Zoom out">−</button><button type="button" disabled={!candles.length} onClick={zoomIn} aria-label="Zoom in">+</button><button type="button" disabled={!candles.length} onClick={() => setChartWindow(null)}>Fit revealed</button></div>
        </div>
        {candles.length === 0 ? <div className="chart-placeholder"><div className="chart-grid-lines" /><div className="chart-message"><strong>No verified session loaded</strong><p>TradeLens draws only validated candles returned by Upstox. The Analytics Token stays on the server.</p></div></div> : <CandleChart candles={visibleCandles} windowSize={chartWindow} />}
        <div className="replay-controls">
          <button type="button" onClick={step} disabled={candles.length === 0 || replayFinished}>Step</button>
          <button className={replayRunning && playbackSpeed === 1 ? "active" : ""} type="button" onClick={togglePlay} disabled={candles.length === 0}>{replayRunning ? "Pause" : replayFinished ? "Replay" : "Play"}</button>
          <button className={replayRunning && playbackSpeed === 4 ? "active" : ""} type="button" onClick={fastForward} disabled={candles.length === 0}>{replayRunning && playbackSpeed === 4 ? "Pause 4×" : "Fast-forward 4×"}</button>
          <button type="button" onClick={stop} disabled={candles.length === 0 || (!replayRunning && replayCursor === 0)}>Stop</button>
        </div>
        <div className="replay-progress" aria-label="Replay progress"><span>{candles.length > 0 ? `${visibleCandles.length} of ${candles.length} candles revealed` : "No session"}</span><div role="progressbar" aria-label="Candles revealed" aria-valuemin={0} aria-valuemax={candles.length} aria-valuenow={visibleCandles.length}><span style={{ width: `${candles.length > 0 ? visibleCandles.length / candles.length * 100 : 0}%` }} /></div><span>{currentCandle ? `${istTime(currentCandle.timestampUtc)} IST` : "—"}</span></div>
        {summary && <div className="replay-data-summary" aria-label="Revealed session summary"><div><span>Candles</span><strong>{visibleCandles.length} / {candles.length}</strong></div><div><span>Open</span><strong>{inr(summary.open)}</strong></div><div><span>High</span><strong>{inr(summary.high)}</strong></div><div><span>Low</span><strong>{inr(summary.low)}</strong></div><div><span>Close</span><strong>{inr(summary.close)}</strong></div><div><span>Volume</span><strong>{summary.volume.toLocaleString("en-IN")}</strong></div></div>}
        {candles.length > 0 && <details className="replay-candle-table"><summary>Revealed candles <span>Latest {Math.min(8, visibleCandles.length)} of {visibleCandles.length}</span></summary><div className="replay-candle-table-content"><table><thead><tr><th>Time (IST)</th><th>Open</th><th>High</th><th>Low</th><th>Close</th><th>Volume</th></tr></thead><tbody>{visibleCandles.slice(-8).map((candle) => <tr key={candle.timestampUtc}><td>{istTime(candle.timestampUtc)}</td><td>{inr(candle.openPaise)}</td><td>{inr(candle.highPaise)}</td><td>{inr(candle.lowPaise)}</td><td>{inr(candle.closePaise)}</td><td>{candle.volume.toLocaleString("en-IN")}</td></tr>)}</tbody></table><p>Showing only revealed candles. Future candles remain hidden until playback advances.</p></div></details>}
      </section>
      <aside className="replay-side"><section><p className="section-kicker">Latest revealed candle</p><h2>{currentCandle ? `${istTime(currentCandle.timestampUtc)} IST` : "Not loaded"}</h2><dl><div><dt>Open</dt><dd>{currentCandle ? inr(currentCandle.openPaise) : "—"}</dd></div><div><dt>High</dt><dd>{currentCandle ? inr(currentCandle.highPaise) : "—"}</dd></div><div><dt>Low</dt><dd>{currentCandle ? inr(currentCandle.lowPaise) : "—"}</dd></div><div><dt>Close</dt><dd>{currentCandle ? inr(currentCandle.closePaise) : "—"}</dd></div><div><dt>Volume</dt><dd>{currentCandle ? currentCandle.volume.toLocaleString("en-IN") : "—"}</dd></div></dl></section><section><p className="section-kicker">Dataset and boundaries</p><h2>{candles.length > 0 ? "Validated preview" : "Not loaded"}</h2><dl><div><dt>Provider</dt><dd>Upstox</dd></div><div><dt>Interval</dt><dd>1 minute</dd></div><div><dt>Storage</dt><dd>In memory</dd></div></dl><p>Historical study only. No broker orders, simulated fills, positions, or Journal changes. The read-only Analytics Token stays on the server.</p></section></aside>
    </div>
  </main>;
}
