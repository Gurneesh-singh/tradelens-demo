"use client";

import { Fragment, KeyboardEvent, useEffect, useMemo, useRef, useState } from "react";
import type { AccountKind, PositionRecord } from "@/domain/trades/position";
import { formatInrFromPaise } from "@/domain/trades/realised-pnl";
import type { JournalSessionRecord } from "@/domain/journal";
import { UpstoxReplayPanel } from "./upstox-replay-panel";
import { BinanceReplayPanel } from "./binance-replay-panel";

const money = (paise: number) => formatInrFromPaise(paise);
const compactMoney = (paise: number) => {
  const rupees = Math.abs(paise) / 100;
  const compact = rupees >= 100_000
    ? `${(rupees / 100_000).toFixed(1).replace(/\.0$/, "")}L`
    : rupees >= 1_000
      ? `${(rupees / 1_000).toFixed(1).replace(/\.0$/, "")}K`
      : new Intl.NumberFormat("en-IN", { maximumFractionDigits: 0 }).format(rupees);
  return `${paise > 0 ? "+" : paise < 0 ? "−" : ""}₹${compact}`;
};
const positionName = (position: PositionRecord) => position.displayName ?? position.symbol;
const resultFor = (position: PositionRecord) => position.netPaise ?? position.reportedPnlPaise;
const positionDate = (position: PositionRecord) => position.entryTimePrecision === "date"
  ? new Intl.DateTimeFormat("en-IN", { day: "2-digit", month: "short", year: "numeric", timeZone: "Asia/Kolkata" }).format(new Date(`${position.openedAtUtc.slice(0, 10)}T00:00:00+05:30`))
  : new Intl.DateTimeFormat("en-IN", { day: "2-digit", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit", hour12: false, timeZone: "Asia/Kolkata" }).format(new Date(position.openedAtUtc));

type ImportResult = { fileName: string; imported: number; updated: number; skipped: number; alreadyImported: boolean };
const TRADE_BATCH_SIZE = 30;

export function CalmOverview({ positions, totalNet, winRate, closedCount, account, savedMessage, replayMessage, importResult, onTrades, onReviews, onReplay }: {
  positions: PositionRecord[];
  totalNet: number;
  winRate: number;
  closedCount: number;
  account: AccountKind;
  savedMessage: string;
  replayMessage: string;
  importResult: ImportResult | null;
  onTrades: () => void;
  onReviews: () => void;
  onReplay: () => void;
}) {
  const now = new Date();
  const dayMs = 24 * 60 * 60 * 1000;
  const dateKey = (date: Date) => new Intl.DateTimeFormat("en-CA", { year: "numeric", month: "2-digit", day: "2-digit", timeZone: "Asia/Kolkata" }).format(date);
  const startOfWeek = (date: Date) => {
    const result = new Date(date.getFullYear(), date.getMonth(), date.getDate());
    const day = result.getDay();
    result.setDate(result.getDate() - (day === 0 ? 6 : day - 1));
    result.setHours(0, 0, 0, 0);
    return result;
  };
  const currentWeekStart = startOfWeek(now);
  const nextWeekStart = new Date(currentWeekStart.getTime() + 7 * dayMs);
  const closedInRange = (start: Date, end: Date) => positions.filter((position) => position.status === "closed" && position.closedAtUtc && new Date(position.closedAtUtc) >= start && new Date(position.closedAtUtc) < end && resultFor(position) !== null);
  const currentWeekClosed = closedInRange(currentWeekStart, nextWeekStart);
  const currentWeekNet = currentWeekClosed.reduce((sum, position) => sum + (resultFor(position) ?? 0), 0);
  const pending = positions.filter((position) => position.reviewStatus === "pending");
  const trackedReviews = positions.filter((position) => position.reviewStatus !== "not_requested");
  const reviewed = trackedReviews.filter((position) => position.reviewStatus === "complete").length;
  const reviewCompletion = trackedReviews.length === 0 ? null : Math.round(reviewed / trackedReviews.length * 100);
  const dated = positions.map((position) => new Date(position.openedAtUtc).getTime()).filter(Number.isFinite);
  const spanWeeks = dated.length > 1 ? Math.max(1, (Math.max(...dated) - Math.min(...dated)) / (7 * 24 * 60 * 60 * 1000)) : 1;
  const tradesPerWeek = positions.length === 0 ? 0 : positions.length / spanWeeks;
  const knownClosed = positions.filter((position) => position.status === "closed" && resultFor(position) !== null);
  const expectancy = knownClosed.length === 0 ? null : Math.round(knownClosed.reduce((sum, position) => sum + (resultFor(position) ?? 0), 0) / knownClosed.length);
  const wins = knownClosed.filter((position) => (resultFor(position) ?? 0) > 0).length;
  const losses = knownClosed.filter((position) => (resultFor(position) ?? 0) < 0).length;
  const breakeven = knownClosed.length - wins - losses;
  const chartWeeks = Array.from({ length: 6 }, (_, index) => {
    const start = new Date(currentWeekStart.getTime() - (5 - index) * 7 * dayMs);
    const end = new Date(start.getTime() + 7 * dayMs);
    const value = closedInRange(start, end).reduce((sum, position) => sum + (resultFor(position) ?? 0), 0);
    return { label: new Intl.DateTimeFormat("en-IN", { day: "2-digit", month: "short" }).format(start), value };
  });
  const maxChart = Math.max(1, ...chartWeeks.map((week) => Math.abs(week.value)));
  const activityDays = Array.from({ length: 28 }, (_, index) => {
    const date = new Date(now.getFullYear(), now.getMonth(), now.getDate() - (27 - index));
    const key = dateKey(date);
    const opened = positions.filter((position) => dateKey(new Date(position.openedAtUtc)) === key).length;
    const realised = positions.filter((position) => position.closedAtUtc && dateKey(new Date(position.closedAtUtc)) === key && resultFor(position) !== null);
    const pnl = realised.reduce((sum, position) => sum + (resultFor(position) ?? 0), 0);
    return { key, day: date.getDate(), opened, realised: realised.length, pnl };
  });
  const stocks = positions.filter((position) => position.instrument === "stock");
  const options = positions.filter((position) => position.instrument === "option");
  const longs = positions.filter((position) => position.direction === "long").length;
  const shorts = positions.filter((position) => position.direction === "short").length;
  const splitWidth = (value: number, total: number) => `${total === 0 ? 0 : Math.round(value / total * 100)}%`;
  return <main className="page-canvas overview-page">
    <div className="page-heading calm-heading"><div><p className="section-kicker">{account === "actual" ? "Actual workspace" : "Simulation workspace"}</p><h1>Trading overview</h1><p>A concise view of performance, activity, and review readiness.</p></div><button className="secondary-action" type="button" onClick={onTrades}>Open trade log</button></div>
    {savedMessage && <div className="success-strip" role="status"><span aria-hidden="true">✓</span>{savedMessage}</div>}
    {account === "actual" && importResult && <section className="import-result-card" aria-label="Latest Groww import result"><div><p className="section-kicker">Latest import</p><h2>{importResult.alreadyImported ? "No duplicates added" : "Groww report imported"}</h2><p>{importResult.fileName}</p></div><dl><div><dt>Added</dt><dd>{importResult.imported}</dd></div><div><dt>Updated</dt><dd>{importResult.updated}</dd></div><div><dt>Skipped</dt><dd>{importResult.skipped}</dd></div></dl></section>}
    {replayMessage && <div className="info-strip" role="status"><span aria-hidden="true">i</span><div><strong>Replay workflow</strong><p>{replayMessage}</p></div></div>}
    <section className="metric-ledger overview-metrics" aria-label="Account summary"><div><span>Net realised P&amp;L</span><strong className={totalNet >= 0 ? "positive" : "negative"}>{money(totalNet)}</strong><small>Known results only</small></div><div><span>This week</span><strong className={currentWeekNet >= 0 ? "positive" : "negative"}>{money(currentWeekNet)}</strong><small>{currentWeekClosed.length} closed position{currentWeekClosed.length === 1 ? "" : "s"}</small></div><div><span>Win rate</span><strong>{winRate}%</strong><small>Known closed results</small></div><div><span>Average trades / week</span><strong>{tradesPerWeek.toFixed(1)}</strong><small>Across recorded history</small></div><div><span>Expectancy</span><strong className={expectancy === null ? "" : expectancy >= 0 ? "positive" : "negative"}>{expectancy === null ? "—" : money(expectancy)}</strong><small>Average known result</small></div><div><span>Review completion</span><strong>{reviewCompletion === null ? "—" : `${reviewCompletion}%`}</strong><small>{trackedReviews.length === 0 ? "No tracked reviews" : `${reviewed} of ${trackedReviews.length} tracked`}</small></div><div><span>Open / closed</span><strong>{positions.length - closedCount} <span>/ {closedCount}</span></strong><small>Current account</small></div></section>
    <div className="analytics-grid">
      <section className="analytics-panel distribution-panel"><div className="panel-heading"><div><p className="section-kicker">Outcomes</p><h2>Win / loss distribution</h2></div><span>{knownClosed.length} known</span></div><div className="distribution-rail" aria-label={`${wins} wins, ${losses} losses, ${breakeven} breakeven`}><span className="wins" style={{ width: splitWidth(wins, knownClosed.length) }} /><span className="losses" style={{ width: splitWidth(losses, knownClosed.length) }} /><span className="breakeven" style={{ width: splitWidth(breakeven, knownClosed.length) }} /></div><div className="distribution-legend"><div><i className="win-dot" /><span>Wins</span><strong>{wins}</strong></div><div><i className="loss-dot" /><span>Losses</span><strong>{losses}</strong></div><div><i className="flat-dot" /><span>Breakeven</span><strong>{breakeven}</strong></div></div></section>
      <section className="analytics-panel performance-panel six-week-panel"><div className="panel-heading"><div><p className="section-kicker">Weekly comparison</p><h2>Six-week realised P&amp;L</h2></div><span>INR</span></div><div className="pnl-bars">{chartWeeks.map((week) => <div className="pnl-bar-column" key={week.label}><div className="bar-track"><span className={week.value >= 0 ? "gain" : "loss"} style={{ height: `${week.value === 0 ? 0 : Math.max(4, Math.round(Math.abs(week.value) / maxChart * 100))}%` }} /></div><strong className={week.value >= 0 ? "positive" : "negative"}>{week.value === 0 ? "—" : money(week.value)}</strong><small>{week.label}</small></div>)}</div></section>
      <section className="analytics-panel activity-panel"><div className="panel-heading"><div><p className="section-kicker">Activity</p><h2>Recent performance calendar</h2></div><span>28 days</span></div><div className="activity-calendar">{activityDays.map((item) => { const outcome = item.realised === 0 ? item.opened > 0 ? "day-active" : "day-empty" : item.pnl > 0 ? "day-gain" : item.pnl < 0 ? "day-loss" : "day-flat"; return <div className={`activity-day ${outcome}`} key={item.key} title={`${item.key}: ${item.opened} opened, ${item.realised} realised, ${item.realised === 0 ? "no known result" : money(item.pnl)}`}><span className="activity-date">{item.day}</span>{item.realised > 0 ? <strong className="activity-pnl">{compactMoney(item.pnl)}</strong> : item.opened > 0 ? <strong className="activity-pnl activity-only">Open</strong> : null}</div>; })}</div><div className="calendar-legend"><span><i className="day-gain" />Profit</span><span><i className="day-loss" />Loss</span><span><i className="day-active" />Activity only</span></div><p className="panel-note">Calendar values show known daily realised P&amp;L. Neutral “Open” days have activity but no signed result yet.</p></section>
      <section className="analytics-panel split-panel"><div className="panel-heading"><div><p className="section-kicker">Exposure</p><h2>Direction and instrument split</h2></div></div><SplitRow label="Direction" firstLabel="Long" firstValue={longs} secondLabel="Short" secondValue={shorts} /><SplitRow label="Instrument" firstLabel="Stocks" firstValue={stocks.length} secondLabel="Options" secondValue={options.length} /></section>
      <section className="analytics-panel review-readiness"><div className="panel-heading"><div><p className="section-kicker">Decision evidence</p><h2>Review readiness</h2></div><button type="button" onClick={onReviews}>Open queue</button></div><div className="readiness-value"><strong>{pending.length}</strong><span>pending review{pending.length === 1 ? "" : "s"}</span></div><div className="progress-track"><span style={{ width: `${reviewCompletion ?? 0}%` }} /></div><p className="panel-note">{trackedReviews.length === 0 ? "No reviews are currently tracked. Imported positions remain optional." : `${reviewed} of ${trackedReviews.length} tracked reviews are complete. Imported positions remain optional.`}</p></section>
    </div>
    {account === "simulation" && <section className="replay-callout"><div><p className="section-kicker">Practice workspace</p><h2>Replay without mixing simulated and actual activity</h2><p>Replay executions will be recorded here when the engine is connected.</p></div><button className="primary-action" type="button" onClick={onReplay}>Open Market Replay</button></section>}
  </main>;
}

function SplitRow({ label, firstLabel, firstValue, secondLabel, secondValue }: { label: string; firstLabel: string; firstValue: number; secondLabel: string; secondValue: number }) {
  const total = firstValue + secondValue;
  const firstWidth = total === 0 ? 0 : Math.round(firstValue / total * 100);
  return <div className="split-row"><div className="split-row-heading"><strong>{label}</strong><span>{total} positions</span></div><div className="split-rail" aria-label={`${firstLabel} ${firstValue}, ${secondLabel} ${secondValue}`}><span className="first" style={{ width: `${firstWidth}%` }} /><span className="second" style={{ width: `${100 - firstWidth}%` }} /></div><div className="split-labels"><span>{firstLabel} <strong>{firstValue}</strong></span><span>{secondLabel} <strong>{secondValue}</strong></span></div></div>;
}

export function CalmTradesWorkspace({ positions, journals, account, savedMessage, importResult, onCreate, onImport, onImportHistory, onStartReplay, onReview, onEdit, onJournal }: {
  positions: PositionRecord[];
  journals: JournalSessionRecord[];
  account: AccountKind;
  savedMessage: string;
  importResult: ImportResult | null;
  onCreate: () => void;
  onImport: () => void;
  onImportHistory: () => void;
  onStartReplay: () => void;
  onReview: (position: PositionRecord) => void;
  onEdit: (position: PositionRecord) => void;
  onJournal: (position: PositionRecord) => void;
}) {
  const [search, setSearch] = useState("");
  const [instrument, setInstrument] = useState<"all" | "stock" | "option">("all");
  const [status, setStatus] = useState<"all" | "open" | "closed">("all");
  const [direction, setDirection] = useState<"all" | "long" | "short">("all");
  const [source, setSource] = useState<"all" | "manual" | "groww" | "replay">("all");
  const [dateFrom, setDateFrom] = useState("");
  const [dateTo, setDateTo] = useState("");
  const [sort, setSort] = useState<"newest" | "oldest" | "name" | "pnl-high" | "pnl-low">("newest");
  const [visibleCount, setVisibleCount] = useState(TRADE_BATCH_SIZE);
  const loadMoreRef = useRef<HTMLDivElement | null>(null);
  const filtered = useMemo(() => {
    const query = search.trim().toLowerCase();
    return positions.filter((position) => {
      const opened = position.openedAtUtc.slice(0, 10);
      return (!query || [positionName(position), position.symbol, position.isin ?? ""].some((value) => value.toLowerCase().includes(query)))
        && (instrument === "all" || position.instrument === instrument)
        && (status === "all" || position.status === status)
        && (direction === "all" || position.direction === direction)
        && (source === "all" || position.source === source)
        && (!dateFrom || opened >= dateFrom)
        && (!dateTo || opened <= dateTo);
    }).sort((left, right) => {
      if (sort === "oldest") return left.openedAtUtc.localeCompare(right.openedAtUtc);
      if (sort === "name") return positionName(left).localeCompare(positionName(right));
      if (sort === "pnl-high") return (resultFor(right) ?? Number.NEGATIVE_INFINITY) - (resultFor(left) ?? Number.NEGATIVE_INFINITY);
      if (sort === "pnl-low") return (resultFor(left) ?? Number.POSITIVE_INFINITY) - (resultFor(right) ?? Number.POSITIVE_INFINITY);
      return right.openedAtUtc.localeCompare(left.openedAtUtc);
    });
  }, [positions, search, instrument, status, direction, source, dateFrom, dateTo, sort]);
  const shown = filtered.slice(0, visibleCount);
  const hasMore = shown.length < filtered.length;
  const reset = () => setVisibleCount(TRADE_BATCH_SIZE);
  const chronologicalSort = sort === "newest" || sort === "oldest";
  const monthLabel = (position: PositionRecord) => new Intl.DateTimeFormat("en-IN", { month: "long", year: "numeric", timeZone: "Asia/Kolkata" }).format(position.entryTimePrecision === "date" ? new Date(`${position.openedAtUtc.slice(0, 10)}T00:00:00+05:30`) : new Date(position.openedAtUtc));

  useEffect(() => {
    const target = loadMoreRef.current;
    if (!target || !hasMore) return;
    const observer = new IntersectionObserver((entries) => {
      if (entries.some((entry) => entry.isIntersecting)) setVisibleCount((current) => Math.min(current + TRADE_BATCH_SIZE, filtered.length));
    }, { rootMargin: "240px 0px" });
    observer.observe(target);
    return () => observer.disconnect();
  }, [filtered.length, hasMore]);
  const rowKey = (event: KeyboardEvent<HTMLTableRowElement>, position: PositionRecord) => {
    if (event.target === event.currentTarget && (event.key === "Enter" || event.key === " ")) {
      event.preventDefault();
      onReview(position);
    }
  };
  return <main className="page-canvas trades-page">
    <div className="page-heading calm-heading"><div><p className="section-kicker">{account === "actual" ? "Actual workspace" : "Simulation workspace"}</p><h1>Trades</h1><p>Search, inspect, edit, import, and journal individual positions.</p></div><div className="page-actions">{account === "actual" ? <><button className="secondary-action" type="button" onClick={onImportHistory}>Import history</button><button className="secondary-action" type="button" onClick={onImport}>Import from Groww</button><button className="primary-action" type="button" onClick={onCreate}>Record position</button></> : <button className="primary-action" type="button" onClick={onStartReplay}>Start replay</button>}</div></div>
    {savedMessage && <div className="success-strip" role="status"><span aria-hidden="true">✓</span>{savedMessage}</div>}
    {account === "actual" && importResult && <section className="import-result-card" aria-label="Latest Groww import result"><div><p className="section-kicker">Latest import</p><h2>{importResult.alreadyImported ? "No duplicates added" : "Groww report imported"}</h2><p>{importResult.fileName}</p></div><dl><div><dt>Added</dt><dd>{importResult.imported}</dd></div><div><dt>Updated</dt><dd>{importResult.updated}</dd></div><div><dt>Skipped</dt><dd>{importResult.skipped}</dd></div></dl></section>}
    <section className="trade-controls" aria-label="Trade log controls"><label className="trade-search"><span>Search trades</span><input type="search" value={search} placeholder="Stock, symbol or ISIN" onChange={(event) => { setSearch(event.target.value); reset(); }} /></label><div className="instrument-filter-control"><span>Instrument</span><div className="instrument-filter-buttons" role="group" aria-label="Filter by instrument type">{([['all', 'All'], ['stock', 'Stocks'], ['option', 'Options']] as const).map(([id, label]) => <button type="button" key={id} className={instrument === id ? "active" : ""} aria-pressed={instrument === id} onClick={() => { setInstrument(id); reset(); }}>{label}</button>)}</div></div><label><span>Status</span><select value={status} onChange={(event) => { setStatus(event.target.value as typeof status); reset(); }}><option value="all">All</option><option value="open">Open</option><option value="closed">Closed</option></select></label><label><span>Side</span><select value={direction} onChange={(event) => { setDirection(event.target.value as typeof direction); reset(); }}><option value="all">All</option><option value="long">Long</option><option value="short">Short</option></select></label><label><span>Source</span><select value={source} onChange={(event) => { setSource(event.target.value as typeof source); reset(); }}><option value="all">All</option><option value="manual">Manual</option><option value="groww">Groww</option><option value="replay">Replay</option></select></label><label><span>From</span><input type="date" value={dateFrom} onChange={(event) => { setDateFrom(event.target.value); reset(); }} /></label><label><span>To</span><input type="date" value={dateTo} onChange={(event) => { setDateTo(event.target.value); reset(); }} /></label><label><span>Sort</span><select value={sort} onChange={(event) => { setSort(event.target.value as typeof sort); reset(); }}><option value="newest">Newest</option><option value="oldest">Oldest</option><option value="name">Name</option><option value="pnl-high">P&amp;L high</option><option value="pnl-low">P&amp;L low</option></select></label></section>
    <section className="work-section trades-section">
      <div className="section-heading"><div><p className="section-kicker">Position register</p><h2>Trade log</h2></div><span className="import-count">{filtered.length} result{filtered.length === 1 ? "" : "s"}</span></div>
      <div className="table-wrap"><table><thead><tr><th>Instrument</th><th>Status</th><th>Opened</th><th>Side</th><th>Qty.</th><th>Net P&amp;L</th><th>Journal</th><th><span className="sr-only">Actions</span></th></tr></thead><tbody>
        {shown.length === 0 ? <tr><td colSpan={8} className="empty-table">{positions.length === 0 ? "No positions in this account yet." : "No positions match these filters."}</td></tr> : shown.map((position, index) => {
          const pnl = resultFor(position);
          const hasJournal = Boolean(position.reason || position.reflection || journals.some((journal) => journal.positionId === position.id));
          const month = monthLabel(position);
          const previousMonth = index === 0 ? null : monthLabel(shown[index - 1]);
          return <Fragment key={position.id}>
            {chronologicalSort && month !== previousMonth ? <tr className="trade-month-divider"><td colSpan={8}><span>{month}</span></td></tr> : null}
            <tr className="position-row" tabIndex={0} onClick={() => onReview(position)} onKeyDown={(event) => rowKey(event, position)}>
              <td><strong>{positionName(position)}</strong><small>{position.instrument === "option" ? "Option contract" : position.source === "groww" ? `Groww · ${position.symbol}` : "Manual stock"}</small></td>
              <td><span className={`position-status status-${position.status}`}>{position.status}</span></td>
              <td>{positionDate(position)}{position.entryTimePrecision === "date" && <small className="date-only-label">Date only</small>}</td>
              <td className="capitalize">{position.direction}</td><td>{position.quantity}</td>
              <td className={pnl === null ? "muted-result" : pnl >= 0 ? "positive" : "negative"}>{position.status === "open" ? "—" : pnl === null ? "Charges missing" : <>{money(pnl)}{position.netPaise === null && <small className="pnl-qualifier">Groww P&amp;L · charges separate</small>}</>}</td>
              <td><button className="text-action" type="button" onClick={(event) => { event.stopPropagation(); onJournal(position); }}>{hasJournal ? "Open journal" : "Add to journal"}</button></td>
              <td><button className="row-edit" type="button" onClick={(event) => { event.stopPropagation(); onEdit(position); }}>Edit</button></td>
            </tr>
          </Fragment>;
        })}
      </tbody></table></div>
      <div className="infinite-scroll-status" ref={loadMoreRef} aria-live="polite">{filtered.length === 0 ? "0 positions" : hasMore ? `Showing ${shown.length} of ${filtered.length} · Scroll for more` : `All ${filtered.length} positions shown`}</div>
    </section>
  </main>;
}

export function LegacyJournalWorkspace({ positions, selected, onSelect, onReview, onEdit }: { positions: PositionRecord[]; selected: PositionRecord | null; onSelect: (position: PositionRecord) => void; onReview: (position: PositionRecord) => void; onEdit: (position: PositionRecord) => void }) {
  const journalPositions = positions.filter((position) => position.reason || position.reflection || position.reviewStatus === "pending" || position.reviewStatus === "complete" || position.id === selected?.id);
  const active = selected && journalPositions.some((position) => position.id === selected.id) ? selected : journalPositions[0] ?? null;
  return <main className="page-canvas journal-page"><div className="page-heading calm-heading"><div><p className="section-kicker">Decision journal</p><h1>Journal</h1><p>Plans and reflections linked to the trade that produced them.</p></div><span className="quiet-badge">Guided voice capture comes next</span></div><div className="journal-layout">
    <aside className="journal-list"><div className="journal-list-heading"><strong>Journal entries</strong><span>{journalPositions.length}</span></div>{journalPositions.length === 0 ? <div className="empty-panel"><strong>No journal entries yet</strong><p>Open a position from Trades and choose Add to journal. Imported positions remain optional.</p></div> : journalPositions.map((position) => <button className={active?.id === position.id ? "active" : ""} type="button" key={position.id} onClick={() => onSelect(position)}><span><strong>{positionName(position)}</strong><small>{positionDate(position)} · {position.status}</small></span><b className={position.reflection ? "complete" : "pending"}>{position.reflection ? "Reviewed" : position.reason ? "Plan only" : "Pending"}</b></button>)}</aside>
    <section className="journal-editor">{active ? <><div className="journal-entry-header"><div><p className="section-kicker">{active.instrument === "option" ? "Option position" : "Stock position"}</p><h2>{positionName(active)}</h2><p><span className={`position-status status-${active.status}`}>{active.status}</span> <span className="capitalize">{active.direction}</span> · {active.quantity} units</p></div><div><button className="secondary-action" type="button" onClick={() => onReview(active)}>Trade details</button><button className="primary-action" type="button" onClick={() => onEdit(active)}>Edit evidence</button></div></div><div className="journal-phase-grid"><JournalPhase number="01" title="Entry plan" subtitle="What was known before or around entry" fields={[['Setup', 'Not captured yet'], ['Reasoning', active.reason || 'No reasoning recorded.'], ['Expectation', 'Not captured yet'], ['Invalidation', 'Not captured yet'], ['Exit plan', 'Not captured yet']]} /><JournalPhase number="02" title="Exit review" subtitle={active.status === "open" ? "Available after the position closes" : "Compare outcome with the plan"} locked={active.status === "open"} fields={[['What happened', active.reflection || (active.status === 'open' ? 'Position is still open.' : 'No reflection recorded.')], ['Plan followed', 'Not assessed'], ['What changed', 'Not captured yet'], ['Main learning', 'Not captured yet'], ['Repeat or avoid', 'Not captured yet']]} /></div><div className="journal-disclosure"><strong>Why some fields say “Not captured yet”</strong><p>The existing database stores one entry reason and one reflection. These richer fields define the next journal milestone; TradeLens does not invent content to make the screen look complete.</p></div></> : <div className="empty-panel large"><strong>Select a journal entry</strong><p>Choose a position from Trades to start or review its decision record.</p></div>}</section>
  </div></main>;
}

function JournalPhase({ number, title, subtitle, fields, locked = false }: { number: string; title: string; subtitle: string; fields: [string, string][]; locked?: boolean }) {
  return <section className={locked ? "locked-phase" : ""}><div className="phase-heading"><span>{number}</span><div><strong>{title}</strong><small>{subtitle}</small></div></div><dl className="journal-fields">{fields.map(([label, value], index) => <div className={index === 1 ? "wide" : ""} key={label}><dt>{label}</dt><dd>{value}</dd></div>)}</dl></section>;
}

export function ReviewsWorkspace({ positions, onReview }: { positions: PositionRecord[]; onReview: (position: PositionRecord) => void }) {
  const [filter, setFilter] = useState<"pending" | "complete" | "skipped" | "optional">("pending");
  const groups = { pending: positions.filter((position) => position.reviewStatus === "pending"), complete: positions.filter((position) => position.reviewStatus === "complete"), skipped: positions.filter((position) => position.reviewStatus === "skipped"), optional: positions.filter((position) => position.reviewStatus === "not_requested") };
  const shown = groups[filter];
  return <main className="page-canvas reviews-page"><div className="page-heading calm-heading"><div><p className="section-kicker">Review habit</p><h1>Review Queue</h1><p>Decide what needs reflection without turning every imported trade into homework.</p></div></div><section className="review-summary-row">{([['pending', 'Needs attention', 'Tracked and incomplete'], ['complete', 'Complete', 'Evidence recorded'], ['skipped', 'Skipped', 'Deliberate choice'], ['optional', 'Imported · optional', 'No reminder created']] as const).map(([id, label, note]) => <button className={filter === id ? "active" : ""} type="button" key={id} onClick={() => setFilter(id)}><span>{label}</span><strong>{groups[id].length}</strong><small>{note}</small></button>)}</section><section className="work-section review-list-section"><div className="section-heading"><div><p className="section-kicker">{filter}</p><h2>{filter === "pending" ? "Positions needing attention" : filter === "complete" ? "Completed reviews" : filter === "skipped" ? "Skipped reviews" : "Optional broker records"}</h2></div><span className="import-count">{shown.length}</span></div>{shown.length === 0 ? <div className="empty-panel large"><strong>Nothing here</strong><p>This review state currently has no positions.</p></div> : <div className="review-list">{shown.map((position) => <button type="button" key={position.id} onClick={() => onReview(position)}><span className={`review-state-icon ${filter}`}>{filter === "complete" ? "✓" : filter === "pending" ? "!" : "·"}</span><span className="review-list-copy"><strong>{positionName(position)}</strong><small>{position.status === "open" ? "Entry plan" : "Post-trade reflection"} · {positionDate(position)}</small></span><span className="review-evidence">{!position.reason ? "Entry reason missing" : position.status === "closed" && !position.reflection ? "Reflection missing" : filter === "optional" ? "Review not requested" : filter === "skipped" ? "Review skipped" : "Evidence complete"}</span><span aria-hidden="true">→</span></button>)}</div>}</section></main>;
}

export function RulebookWorkspace() {
  return <main className="page-canvas rulebook-page"><div className="page-heading calm-heading"><div><p className="section-kicker">Personal process</p><h1>Rulebook</h1><p>Define rules first; assess them later using explicit evidence.</p></div><button className="primary-action" type="button" disabled>Add rule</button></div><div className="rulebook-grid"><section className="work-section"><div className="section-heading"><div><p className="section-kicker">Your rules</p><h2>No personal rules recorded yet</h2></div></div><div className="empty-panel large"><strong>Build the rulebook before scoring discipline</strong><p>The current app intentionally does not invent a discipline percentage. Rule creation and evidence-linked assessment will be implemented as their own milestone.</p></div></section><aside className="rule-guidance"><p className="section-kicker">Good rule structure</p><h2>Make each rule assessable</h2><ol><li><strong>State the behaviour</strong><span>Use an action the trader controls.</span></li><li><strong>Define the evidence</strong><span>Say what proves followed, violated, or unassessed.</span></li><li><strong>Set the scope</strong><span>Choose which trades or sessions it applies to.</span></li></ol><div className="rule-template"><span>Template</span><p>“Before entry, record the invalidation condition.”</p><small>Evidence: a timestamped entry plan linked to the position.</small></div></aside></div></main>;
}

export function ReplayWorkspace({ message }: { message: string }) {
  const [source, setSource] = useState<"upstox" | "btc">("upstox");
  return <><div className="replay-source-row"><div className="replay-view-switch" role="group" aria-label="Market Replay data source"><button type="button" aria-pressed={source === "upstox"} onClick={() => setSource("upstox")}>Indian markets · Upstox</button><button type="button" aria-pressed={source === "btc"} onClick={() => setSource("btc")}>BTCUSDT · 1-second test</button></div></div>{source === "upstox" ? <UpstoxReplayPanel message={message} /> : <BinanceReplayPanel />}</>;
}
