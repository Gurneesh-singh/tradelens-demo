"use client";

import { ChangeEvent, FormEvent, KeyboardEvent, useEffect, useMemo, useState, useTransition } from "react";
import { changePositionReviewStatus, importGrowwReport, previewGrowwReport, saveGuidedJournal, savePosition, savePositionChanges } from "./actions";
import { parsePaise, type AccountKind, type InstrumentKind, type PositionInput, type PositionRecord } from "@/domain/trades/position";
import { calculateRealisedPnl, formatInrFromPaise, type PositionDirection } from "@/domain/trades/realised-pnl";
import type { GrowwImportHistoryRecord, GrowwImportInspection, GrowwImportSummary } from "@/db/groww-import";
import { logoutAction } from "./auth-actions";
import { CalmOverview, CalmTradesWorkspace, ReplayWorkspace, ReviewsWorkspace, RulebookWorkspace } from "./workspace-sections";
import { JournalWorkspace } from "./journal-workspace";
import type { JournalSessionRecord, SaveJournalSessionInput } from "@/domain/journal";

const navItems = [
  { id: "overview", label: "Overview" },
  { id: "trades", label: "Trades" },
  { id: "journal", label: "Journal" },
  { id: "reviews", label: "Review Queue" },
  { id: "rulebook", label: "Rulebook" },
  { id: "replay", label: "Market Replay" },
] as const;
const money = (paise: number) => formatInrFromPaise(paise);
const localDate = (value: string) => new Intl.DateTimeFormat("en-IN", { day: "2-digit", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit", hour12: false, timeZone: "Asia/Kolkata" }).format(new Date(value));
const reportDate = (value: string) => new Intl.DateTimeFormat("en-IN", { day: "2-digit", month: "short", year: "numeric", timeZone: "Asia/Kolkata" }).format(new Date(`${value}T00:00:00+05:30`));
const paiseInput = (value: number | null) => value === null ? "" : (value / 100).toFixed(2).replace(/\.00$/, "");
const positionDate = (value: string, precision: "date" | "time") => precision === "date" ? reportDate(value.slice(0, 10)) : localDate(value);
const positionName = (position: PositionRecord) => position.displayName ?? position.symbol;

function indiaLocalInput(value: string | null): string {
  if (!value) return "";
  const parts = new Intl.DateTimeFormat("en-CA", { year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hour12: false, timeZone: "Asia/Kolkata" }).formatToParts(new Date(value));
  const part = (type: Intl.DateTimeFormatPartTypes) => parts.find((item) => item.type === type)?.value ?? "";
  return `${part("year")}-${part("month")}-${part("day")}T${part("hour")}:${part("minute")}`;
}

const blankForm: PositionInput = {
  account: "actual", status: "open", instrument: "stock", symbol: "RELIANCE", underlying: "NIFTY", expiry: "2026-10-29",
  strike: "25200", lotSize: "50", optionType: "CE", direction: "long", quantity: "1", entryPrice: "", exitPrice: "",
  charges: "0", entryTime: "", exitTime: "", reason: "", reflection: "",
};

function formFromPosition(position: PositionRecord, close = false): PositionInput {
  return {
    account: position.account, status: close ? "closed" : position.status, instrument: position.instrument,
    symbol: position.instrument === "stock" ? position.symbol : "", underlying: position.underlying ?? "", expiry: position.expiry ?? "",
    strike: paiseInput(position.strikePaise), lotSize: position.lotSize?.toString() ?? "", optionType: position.optionType === "put" ? "PE" : "CE",
    direction: position.direction, quantity: position.quantity.toString(), entryPrice: paiseInput(position.entryPricePaise),
    exitPrice: close ? "" : paiseInput(position.exitPricePaise), charges: paiseInput(position.chargesPaise) || "0",
    entryTime: indiaLocalInput(position.openedAtUtc), exitTime: close ? "" : indiaLocalInput(position.closedAtUtc), reason: position.reason, reflection: position.reflection,
  };
}

type SectionView = typeof navItems[number]["id"];
type View = SectionView | "detail" | "create" | "edit" | "import" | "history";
type ImportResult = GrowwImportSummary & { fileName: string };

export function PositionWorkspace({ user, initialPositions, initialImportHistory, initialJournals }: { user: { username: string; displayName: string }; initialPositions: Record<AccountKind, PositionRecord[]>; initialImportHistory: GrowwImportHistoryRecord[]; initialJournals: JournalSessionRecord[] }) {
  const [view, setView] = useState<View>("overview");
  const [accountFilter, setAccountFilter] = useState<AccountKind>("actual");
  const [positions, setPositions] = useState(initialPositions);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [savedMessage, setSavedMessage] = useState("");
  const [replayMessage, setReplayMessage] = useState("");
  const [formError, setFormError] = useState("");
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [isSaving, startSaving] = useTransition();
  const [isInspecting, startInspecting] = useTransition();
  const [isImporting, startImporting] = useTransition();
  const [isReviewing, startReviewing] = useTransition();
  const [form, setForm] = useState<PositionInput>(blankForm);
  const [initialForm, setInitialForm] = useState<PositionInput>(blankForm);
  const [importFileName, setImportFileName] = useState("");
  const [importFile, setImportFile] = useState<File | null>(null);
  const [importError, setImportError] = useState("");
  const [importInspection, setImportInspection] = useState<GrowwImportInspection | null>(null);
  const [importDirections, setImportDirections] = useState<Record<string, "long" | "short">>({});
  const [importHistory, setImportHistory] = useState(initialImportHistory);
  const [importResult, setImportResult] = useState<ImportResult | null>(null);
  const [journals, setJournals] = useState(initialJournals);
  const [journalDirty, setJournalDirty] = useState(false);
  const selected = useMemo(() => [...positions.actual, ...positions.simulation].find((item) => item.id === selectedId) ?? null, [positions, selectedId]);
  const dirty = (view === "create" || view === "edit") && JSON.stringify(form) !== JSON.stringify(initialForm);
  const initials = user.displayName.split(/\s+/).map((part) => part[0]).join("").slice(0, 2).toUpperCase();

  useEffect(() => {
    if (!dirty) return;
    const warn = (event: BeforeUnloadEvent) => event.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty]);

  const preview = useMemo(() => {
    if (form.status !== "closed") return null;
    const quantity = Number(form.quantity), entryPricePaise = parsePaise(form.entryPrice), exitPricePaise = parsePaise(form.exitPrice), chargesPaise = parsePaise(form.charges);
    if (!Number.isInteger(quantity) || quantity < 1 || entryPricePaise === null || exitPricePaise === null || chargesPaise === null) return null;
    try { return calculateRealisedPnl({ direction: form.direction, quantity, entryPricePaise, exitPricePaise, allocatedChargesPaise: chargesPaise }); } catch { return null; }
  }, [form]);

  const visiblePositions = positions[accountFilter];
  const closedPositions = visiblePositions.filter((position) => position.status === "closed");
  const knownResults = closedPositions.filter((position): position is PositionRecord & { netPaise: number } => position.netPaise !== null);
  const totalNet = knownResults.reduce((sum, position) => sum + position.netPaise, 0);
  const wins = knownResults.filter((position) => position.netPaise > 0).length;
  const losses = knownResults.filter((position) => position.netPaise < 0).length;
  const winRate = wins + losses === 0 ? 0 : Math.round((wins / (wins + losses)) * 100);

  function updateForm<K extends keyof PositionInput>(key: K, value: PositionInput[K]) {
    setForm((current) => ({ ...current, [key]: value }));
    setFieldErrors((current) => { if (!current[key]) return current; const next = { ...current }; delete next[key]; return next; });
  }
  function confirmLeave() { return (!dirty && !journalDirty) || window.confirm("Discard your unsaved changes?"); }
  function openSection(next: SectionView) {
    if (!confirmLeave()) return;
    setView(next);
    setFormError("");
    setFieldErrors({});
  }
  function openOverview() { openSection("overview"); }
  function openJournal(position?: PositionRecord) {
    if (!confirmLeave()) return;
    if (position) {
      setSelectedId(position.id);
      setAccountFilter(position.account);
    }
    setView("journal");
    setFormError("");
    setFieldErrors({});
  }
  function openCreate() {
    if (!confirmLeave()) return;
    const next = { ...blankForm, account: "actual" as const };
    setForm(next); setInitialForm(next); setSelectedId(null); setSavedMessage(""); setReplayMessage(""); setFormError(""); setFieldErrors({}); setView("create");
  }
  function openImport() {
    if (!confirmLeave()) return;
    setSelectedId(null); setSavedMessage(""); setReplayMessage(""); setImportError(""); setImportInspection(null); setImportFileName(""); setImportFile(null); setImportDirections({}); setView("import");
  }
  function openImportHistory() {
    if (!confirmLeave()) return;
    setSelectedId(null); setSavedMessage(""); setReplayMessage(""); setView("history");
  }
  function startReplay() {
    setSavedMessage("");
    setReplayMessage("The replay engine is not connected in this checkpoint. No position was created; future replay executions will be captured automatically in Simulation.");
  }
  function openDetail(position: PositionRecord) { if (!confirmLeave()) return; setSelectedId(position.id); setAccountFilter(position.account); setFormError(""); setFieldErrors({}); setView("detail"); }
  function openEdit(position: PositionRecord, close = false) {
    if (!confirmLeave()) return;
    const next = formFromPosition(position, close);
    setSelectedId(position.id); setForm(next); setInitialForm(next); setSavedMessage(""); setFormError(""); setFieldErrors({}); setView("edit");
  }
  function replacePosition(position: PositionRecord) {
    setPositions((current) => ({
      actual: [position, ...current.actual.filter((item) => item.id !== position.id)].filter((item) => item.account === "actual"),
      simulation: [position, ...current.simulation.filter((item) => item.id !== position.id)].filter((item) => item.account === "simulation"),
    }));
  }
  function submitPosition(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); setFormError(""); setFieldErrors({});
    startSaving(async () => {
      const result = view === "edit" && selectedId ? await savePositionChanges(selectedId, form) : await savePosition(form);
      if (!result.ok) { setFormError(result.message); setFieldErrors(result.fieldErrors); return; }
      replacePosition(result.position); setInitialForm(formFromPosition(result.position)); setSelectedId(result.position.id); setAccountFilter(result.position.account);
      setSavedMessage(`${result.position.symbol} was ${view === "edit" ? "updated" : "saved"} in the local database.`); setView(view === "edit" ? "detail" : "overview");
    });
  }
  function changeReviewStatus(position: PositionRecord, command: "track" | "skip") {
    setFormError("");
    startReviewing(async () => {
      const result = await changePositionReviewStatus(position.id, command);
      if (!result.ok) { setFormError(result.message); return; }
      replacePosition(result.position);
      setSavedMessage(command === "skip" ? "This review was skipped and removed from the review queue." : result.position.reviewStatus === "complete" ? "This position already has complete review evidence." : "This position was added to the review queue.");
    });
  }

  async function persistJournal(input: SaveJournalSessionInput): Promise<{ ok: boolean; message: string }> {
    const result = await saveGuidedJournal(input);
    if (!result.ok) return result;
    setJournals((current) => [result.journal, ...current.filter((journal) => journal.id !== result.journal.id)]);
    replacePosition(result.position);
    setSavedMessage(result.message);
    return { ok: true, message: result.message };
  }

  function acceptAgentJournal(journal: JournalSessionRecord, position: PositionRecord) {
    setJournals((current) => [journal, ...current.filter((item) => !(item.positionId === journal.positionId && item.stage === journal.stage))]);
    replacePosition(position);
    setSavedMessage(journal.stage === "entry" ? "AI-assisted entry plan saved to Journal." : "AI-assisted exit review saved to Journal.");
  }

  function chooseImportFile(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0] ?? null;
    setImportFileName(file?.name ?? "");
    setImportFile(file);
    setImportError("");
    setImportInspection(null);
    setImportDirections({});
  }

  function inspectGrowwReport(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const formData = new FormData(event.currentTarget);
    setImportError("");
    setImportInspection(null);
    startInspecting(async () => {
      const result = await previewGrowwReport(formData);
      if (!result.ok) { setImportError(result.message); return; }
      setImportInspection(result.inspection);
    });
  }

  function commitGrowwReport() {
    if (!importFile || !importInspection) return;
    const formData = new FormData();
    formData.append("report", importFile);
    formData.append("directions", JSON.stringify(importDirections));
    setImportError("");
    startImporting(async () => {
      const result = await importGrowwReport(formData);
      if (!result.ok) { setImportError(result.message); return; }
      setPositions((current) => ({ ...current, actual: result.positions }));
      setImportHistory(result.history);
      setAccountFilter("actual");
      const summary = result.summary;
      setImportResult({ ...summary, fileName: importFile.name });
      setSavedMessage(summary.alreadyImported
        ? "This Groww report was already imported. No duplicate positions were added."
        : `Groww import complete: ${summary.imported} added, ${summary.updated} updated and ${summary.skipped} skipped.`);
      setView("overview");
    });
  }

  const sectionView = navItems.some((item) => item.id === view);
  const pendingReviewCount = visiblePositions.filter((position) => position.reviewStatus === "pending").length;
  const breadcrumb = view === "overview" ? "Overview" : view === "trades" ? "Trades" : view === "journal" ? "Journal" : view === "reviews" ? "Review Queue" : view === "rulebook" ? "Rulebook" : view === "replay" ? "Market Replay" : view === "detail" ? "Position review" : view === "edit" ? "Edit position" : view === "import" ? "Import Groww report" : view === "history" ? "Import history" : "Record position";
  return <div className="workspace-shell calm-shell">
    <header className="app-header">
      <div className="header-utility">
        <button className="header-brand" type="button" onClick={openOverview} aria-label="Open TradeLens overview"><span>TL</span><strong>TradeLens</strong></button>
        <button className="global-search" type="button" onClick={() => openSection("trades")}><span aria-hidden="true">⌕</span><span>Search positions, symbols or ISIN</span><kbd>/</kbd></button>
        <div className="header-actions">
          <label className="account-control compact"><span>Workspace</span><select value={accountFilter} onChange={(event) => { setAccountFilter(event.target.value as AccountKind); setSavedMessage(""); setReplayMessage(""); }} disabled={!sectionView}><option value="actual">Actual</option><option value="simulation">Simulation</option></select></label>
          <button className="header-icon-action" type="button" onClick={() => openSection("replay")}><span aria-hidden="true">▶</span><span>Replay</span></button>
          <button className="header-icon-action" type="button" onClick={() => openSection("reviews")}><span aria-hidden="true">✓</span><span>Reviews</span>{pendingReviewCount > 0 && <b>{pendingReviewCount}</b>}</button>
          <div className="header-profile"><span className="avatar">{initials}</span><span><strong>{user.displayName}</strong><small>@{user.username}</small></span><form action={logoutAction}><button type="submit">Sign out</button></form></div>
        </div>
      </div>
      <nav className="header-nav-bar" aria-label="Primary navigation"><div className="nav-list">{navItems.map((item) => <button className={`nav-tab${view === item.id ? " active" : ""}`} key={item.id} type="button" onClick={() => openSection(item.id)}>{item.label}{item.id === "reviews" && pendingReviewCount > 0 && <span className="nav-count">{pendingReviewCount}</span>}</button>)}</div></nav>
    </header>
    <section className="workspace-main"><header className="context-bar"><div className="breadcrumb"><span>TradeLens</span><span>/</span><strong>{breadcrumb}</strong></div><div className="context-actions">{view !== "overview" && <button className="secondary-action dashboard-link" type="button" onClick={openOverview}><span aria-hidden="true">←</span> Back to dashboard</button>}<label className="account-control">Account<select value={accountFilter} onChange={(event) => { setAccountFilter(event.target.value as AccountKind); setSavedMessage(""); setReplayMessage(""); }} disabled={view !== "overview"}><option value="actual">Actual</option><option value="simulation">Simulation</option></select></label>{view === "overview" && (accountFilter === "actual" ? <button className="primary-action" type="button" onClick={openCreate}><span aria-hidden="true">+</span> Record position</button> : <button className="primary-action" type="button" onClick={startReplay}><span aria-hidden="true">▶</span> Start replay</button>)}</div></header>
      {view === "overview" && <CalmOverview positions={visiblePositions} totalNet={totalNet} winRate={winRate} closedCount={closedPositions.length} account={accountFilter} savedMessage={savedMessage} replayMessage={replayMessage} importResult={importResult} onTrades={() => openSection("trades")} onReviews={() => openSection("reviews")} onReplay={() => openSection("replay")} />}
      {view === "trades" && <CalmTradesWorkspace key={accountFilter} positions={visiblePositions} journals={journals} account={accountFilter} savedMessage={savedMessage} importResult={importResult} onCreate={openCreate} onImport={openImport} onImportHistory={openImportHistory} onStartReplay={startReplay} onReview={openDetail} onEdit={openEdit} onJournal={openJournal} />}
      {view === "journal" && <JournalWorkspace key={`${accountFilter}:${selected?.account === accountFilter ? selected.id : visiblePositions[0]?.id ?? "empty"}`} positions={visiblePositions} journals={journals} selected={selected?.account === accountFilter ? selected : null} onSelect={(position) => setSelectedId(position.id)} onReview={openDetail} onSave={persistJournal} onAgentSaved={acceptAgentJournal} onDirtyChange={setJournalDirty} />}
      {view === "reviews" && <ReviewsWorkspace positions={visiblePositions} onReview={openDetail} />}
      {view === "rulebook" && <RulebookWorkspace />}
      {view === "replay" && <ReplayWorkspace message={replayMessage} />}
      {view === "detail" && selected && <PositionDetail position={selected} savedMessage={savedMessage} reviewError={formError} isReviewing={isReviewing} onReviewChange={(command) => changeReviewStatus(selected, command)} onJournal={() => openJournal(selected)} onEdit={() => openEdit(selected)} onClose={() => openEdit(selected, true)} />}
      {(view === "create" || view === "edit") && <PositionForm mode={view} original={selected} form={form} preview={preview} updateForm={updateForm} onCancel={() => selected ? openDetail(selected) : openOverview()} onSubmit={submitPosition} formError={formError} fieldErrors={fieldErrors} isSaving={isSaving} />}
      {view === "import" && <GrowwImportPage fileName={importFileName} error={importError} inspection={importInspection} isInspecting={isInspecting} isImporting={isImporting} directions={importDirections} onDirectionChange={(row, direction) => setImportDirections((current) => ({ ...current, [row]: direction }))} onFileChange={chooseImportFile} onSubmit={inspectGrowwReport} onImport={commitGrowwReport} onHistory={openImportHistory} />}
      {view === "history" && <ImportHistory history={importHistory} onImport={openImport} />}
    </section>
  </div>;
}

export function LegacyTradesWorkspace({ positions, totalNet, winRate, closedCount, account, savedMessage, replayMessage, importResult, onCreate, onImport, onImportHistory, onStartReplay, onReview, onEdit }: { positions: PositionRecord[]; totalNet: number; winRate: number; closedCount: number; account: AccountKind; savedMessage: string; replayMessage: string; importResult: ImportResult | null; onCreate: () => void; onImport: () => void; onImportHistory: () => void; onStartReplay: () => void; onReview: (position: PositionRecord) => void; onEdit: (position: PositionRecord) => void }) {
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState<"all" | "open" | "closed">("all");
  const [instrumentFilter, setInstrumentFilter] = useState<"all" | "stock" | "option">("all");
  const [directionFilter, setDirectionFilter] = useState<"all" | "long" | "short">("all");
  const [sourceFilter, setSourceFilter] = useState<"all" | "manual" | "groww" | "replay">("all");
  const [dateFrom, setDateFrom] = useState("");
  const [dateTo, setDateTo] = useState("");
  const [sort, setSort] = useState<"newest" | "oldest" | "name" | "pnl-high" | "pnl-low">("newest");
  const [page, setPage] = useState(1);
  const pageSize = 10;
  const rowKey = (event: KeyboardEvent<HTMLTableRowElement>, position: PositionRecord) => { if (event.target !== event.currentTarget) return; if (event.key === "Enter" || event.key === " ") { event.preventDefault(); onReview(position); } };
  const openCount = positions.length - closedCount;
  const pendingReviews = positions.filter((position) => position.reviewStatus === "pending");
  const missingEntryCount = pendingReviews.filter((position) => !position.reason).length;
  const missingReflectionCount = pendingReviews.filter((position) => position.status === "closed" && !position.reflection).length;
  const attentionCount = pendingReviews.length;
  const skippedReviewCount = positions.filter((position) => position.reviewStatus === "skipped").length;
  const optionalImportCount = positions.filter((position) => position.reviewStatus === "not_requested").length;
  const filteredPositions = useMemo(() => {
    const query = search.trim().toLowerCase();
    return positions.filter((position) => {
      const opened = position.openedAtUtc.slice(0, 10);
      return (!query || [positionName(position), position.symbol, position.isin ?? ""].some((value) => value.toLowerCase().includes(query)))
        && (instrumentFilter === "all" || position.instrument === instrumentFilter)
        && (statusFilter === "all" || position.status === statusFilter)
        && (directionFilter === "all" || position.direction === directionFilter)
        && (sourceFilter === "all" || position.source === sourceFilter)
        && (!dateFrom || opened >= dateFrom)
        && (!dateTo || opened <= dateTo);
    }).sort((left, right) => {
      if (sort === "oldest") return left.openedAtUtc.localeCompare(right.openedAtUtc);
      if (sort === "name") return positionName(left).localeCompare(positionName(right));
      const leftPnl = left.netPaise ?? left.reportedPnlPaise ?? Number.NEGATIVE_INFINITY;
      const rightPnl = right.netPaise ?? right.reportedPnlPaise ?? Number.NEGATIVE_INFINITY;
      if (sort === "pnl-high") return rightPnl - leftPnl;
      if (sort === "pnl-low") return leftPnl - rightPnl;
      return right.openedAtUtc.localeCompare(left.openedAtUtc);
    });
  }, [positions, search, instrumentFilter, statusFilter, directionFilter, sourceFilter, dateFrom, dateTo, sort]);
  const pageCount = Math.max(1, Math.ceil(filteredPositions.length / pageSize));
  const currentPage = Math.min(page, pageCount);
  const pagePositions = filteredPositions.slice((currentPage - 1) * pageSize, currentPage * pageSize);
  return <main className="page-canvas"><div className="page-heading"><div><h1>Trading overview</h1><p>Financial results and decision evidence, kept deliberately separate.</p></div></div>
    {savedMessage && <div className="success-strip" role="status"><span aria-hidden="true">✓</span>{savedMessage}{account === "actual" && <button type="button" onClick={onCreate}>Record another</button>}</div>}
    {account === "actual" && importResult && <section className="import-result-card" aria-label="Latest Groww import result"><div><p className="section-kicker">Latest import</p><h2>{importResult.alreadyImported ? "No duplicates added" : "Groww report imported"}</h2><p>{importResult.fileName}</p></div><dl><div><dt>Added</dt><dd>{importResult.imported}</dd></div><div><dt>Updated</dt><dd>{importResult.updated}</dd></div><div><dt>Skipped</dt><dd>{importResult.skipped}</dd></div></dl><button className="secondary-action" type="button" onClick={onImportHistory}>View history</button></section>}
    {replayMessage && <div className="info-strip" role="status"><span aria-hidden="true">i</span><div><strong>Replay workflow</strong><p>{replayMessage}</p></div></div>}
    {account === "simulation" && !replayMessage && <div className="simulation-note"><strong>Simulation account</strong><span>Replay executions will be saved here automatically. Manual position entry is disabled for this account.</span></div>}
    <section className="metric-ledger" aria-label="Account summary"><div><span>Net realised P&amp;L</span><strong className={totalNet >= 0 ? "positive" : "negative"}>{money(totalNet)}</strong><small>{account === "actual" ? "Actual" : "Simulation"}</small></div><div><span>Win rate</span><strong>{winRate}%</strong><small>Closed positions only</small></div><div><span>Open positions</span><strong>{openCount}</strong><small>Awaiting an exit</small></div><div><span>Closed positions</span><strong>{closedCount}</strong><small>Included in realised results</small></div></section>
    {account === "actual" && <section className="trade-controls" aria-label="Trade log controls"><label className="trade-search"><span>Search trades</span><input type="search" value={search} placeholder="Stock, symbol or ISIN" onChange={(event) => setSearch(event.target.value)} /></label><div className="instrument-filter-control"><span>Instrument</span><div className="instrument-filter-buttons" role="group" aria-label="Filter by instrument type"><button type="button" className={instrumentFilter === "all" ? "active" : ""} aria-pressed={instrumentFilter === "all"} onClick={() => { setInstrumentFilter("all"); setPage(1); }}>All</button><button type="button" className={instrumentFilter === "stock" ? "active" : ""} aria-pressed={instrumentFilter === "stock"} onClick={() => { setInstrumentFilter("stock"); setPage(1); }}>Stocks</button><button type="button" className={instrumentFilter === "option" ? "active" : ""} aria-pressed={instrumentFilter === "option"} onClick={() => { setInstrumentFilter("option"); setPage(1); }}>Options</button></div></div><label><span>Status</span><select value={statusFilter} onChange={(event) => setStatusFilter(event.target.value as typeof statusFilter)}><option value="all">All</option><option value="open">Open</option><option value="closed">Closed</option></select></label><label><span>Side</span><select value={directionFilter} onChange={(event) => setDirectionFilter(event.target.value as typeof directionFilter)}><option value="all">All</option><option value="long">Long</option><option value="short">Short</option></select></label><label><span>Source</span><select value={sourceFilter} onChange={(event) => setSourceFilter(event.target.value as typeof sourceFilter)}><option value="all">All</option><option value="manual">Manual</option><option value="groww">Groww</option></select></label><label><span>From</span><input type="date" value={dateFrom} onChange={(event) => setDateFrom(event.target.value)} /></label><label><span>To</span><input type="date" value={dateTo} onChange={(event) => setDateTo(event.target.value)} /></label><label><span>Sort</span><select value={sort} onChange={(event) => setSort(event.target.value as typeof sort)}><option value="newest">Newest</option><option value="oldest">Oldest</option><option value="name">Name</option><option value="pnl-high">P&amp;L high</option><option value="pnl-low">P&amp;L low</option></select></label></section>}
    <div className="overview-grid"><section className="work-section trades-section"><div className="section-heading"><div><p className="section-kicker">Activity</p><h2>Trade log</h2></div><div className="section-actions">{account === "actual" && <button className="history-link" type="button" onClick={onImportHistory}>History</button>}<button className={account === "actual" ? "broker-import-action" : ""} type="button" onClick={account === "actual" ? onImport : onStartReplay}>{account === "actual" ? "Import from Groww" : "Start replay"}</button></div></div><div className="table-wrap"><table><thead><tr><th>Instrument</th><th>Status</th><th>Opened</th><th>Side</th><th>Qty.</th><th>Net P&amp;L</th><th><span className="sr-only">Actions</span></th></tr></thead><tbody>
      {pagePositions.length === 0 ? <tr><td colSpan={7} className="empty-table">{positions.length === 0 ? "No positions in this account yet." : "No positions match these filters."}</td></tr> : pagePositions.map((position) => { const shownPnl = position.netPaise ?? position.reportedPnlPaise; return <tr className="position-row" key={position.id} tabIndex={0} onClick={() => onReview(position)} onKeyDown={(event) => rowKey(event, position)} aria-label={`Review ${positionName(position)} ${position.status} position`}><td><strong>{positionName(position)}</strong><small>{position.instrument === "option" ? "Option" : position.source === "groww" ? `Groww · ${position.symbol}` : "Manual stock"}</small></td><td><span className={`position-status status-${position.status}`}>{position.status}</span></td><td>{positionDate(position.openedAtUtc, position.entryTimePrecision)}{position.entryTimePrecision === "date" && <small className="date-only-label">Date only</small>}</td><td className="capitalize">{position.direction}</td><td>{position.quantity}</td><td className={shownPnl === null ? "muted-result" : shownPnl >= 0 ? "positive" : "negative"}>{position.status === "open" ? "-" : shownPnl === null ? "Charges missing" : <>{money(shownPnl)}{position.netPaise === null && <small className="pnl-qualifier">Groww P&amp;L · charges separate</small>}</>}</td><td><button className="row-edit" type="button" onClick={(event) => { event.stopPropagation(); onEdit(position); }} aria-label={`Edit ${positionName(position)} position`}>Edit</button></td></tr>; })}
    </tbody></table></div><div className="table-pagination"><span>{filteredPositions.length === 0 ? "0 positions" : `${(currentPage - 1) * pageSize + 1}–${Math.min(currentPage * pageSize, filteredPositions.length)} of ${filteredPositions.length}`}</span><div><button type="button" disabled={currentPage <= 1} onClick={() => setPage(currentPage - 1)}>Previous</button><span>Page {currentPage} of {pageCount}</span><button type="button" disabled={currentPage >= pageCount} onClick={() => setPage(currentPage + 1)}>Next</button></div></div></section><aside className="work-section attention-section"><div className="section-heading"><div><p className="section-kicker">Review habit</p><h2>Review queue</h2></div><span className="count">{attentionCount}</span></div><div className="attention-item"><span className="attention-icon">{missingEntryCount}</span><div><strong>Entry reasons pending</strong><p>{missingEntryCount === 0 ? "No tracked position is missing an entry reason." : `${missingEntryCount} tracked position${missingEntryCount === 1 ? "" : "s"} need entry evidence.`}</p></div></div><div className="attention-item"><span className="attention-icon muted">{missingReflectionCount}</span><div><strong>Closed reflections pending</strong><p>{missingReflectionCount === 0 ? "No tracked closed position is missing a reflection." : `${missingReflectionCount} tracked closed position${missingReflectionCount === 1 ? "" : "s"} need a reflection.`}</p></div></div><div className="attention-item"><span className="attention-icon muted">{skippedReviewCount}</span><div><strong>Reviews skipped</strong><p>Skipped reviews are recorded but do not remain in the queue.</p></div></div><div className="attention-item"><span className="attention-icon muted">{optionalImportCount}</span><div><strong>Imported · optional</strong><p>Groww positions stay quiet until you add one to the review queue.</p></div></div></aside></div>
    <footer className="prototype-note">Preliminary local prototype · Seed values are synthetic and are not financial advice · Records persist in the local database</footer></main>;
}

function GrowwImportPage({ fileName, error, inspection, isInspecting, isImporting, directions, onDirectionChange, onFileChange, onSubmit, onImport, onHistory }: {
  fileName: string;
  error: string;
  inspection: GrowwImportInspection | null;
  isInspecting: boolean;
  isImporting: boolean;
  directions: Record<string, "long" | "short">;
  onDirectionChange: (row: string, direction: "long" | "short") => void;
  onFileChange: (event: ChangeEvent<HTMLInputElement>) => void;
  onSubmit: (event: FormEvent<HTMLFormElement>) => void;
  onImport: () => void;
  onHistory: () => void;
}) {
  const preview = inspection?.preview ?? null;
  const plan = inspection?.plan ?? null;
  const [showDirectionReviewOnly, setShowDirectionReviewOnly] = useState(true);
  const unresolved = preview?.positions.filter((position) => position.needsDirectionReview && !directions[String(position.sourceRow)]).length ?? 0;
  const canImport = Boolean(preview?.ready && plan?.conflicts === 0 && (plan?.alreadyImported || unresolved === 0) && !isImporting);
  const visibleImportPositions = preview?.positions.filter((position) => !showDirectionReviewOnly || position.needsDirectionReview) ?? [];
  return <main className="page-canvas import-page">
    <div className="page-heading compact"><div><p className="section-kicker">Actual / Broker import</p><h1>Import Groww report</h1><p>Review every position and reconciliation check before anything reaches your log.</p></div><div className="detail-actions"><button className="secondary-action" type="button" onClick={onHistory}>Import history</button><span className="demo-label">Validated import</span></div></div>
    <form className="work-section import-upload" onSubmit={onSubmit}>
      <label className="file-picker">
        <input name="report" type="file" accept=".xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" required onChange={onFileChange} />
        <span className="file-picker-title">{fileName || "Choose a Groww Stocks or F&O P&L workbook"}</span>
        <span className="file-picker-note">Original .xlsx file, up to 2 MB. Review happens before the database changes.</span>
      </label>
      <button className="primary-action" type="submit" disabled={!fileName || isInspecting}>{isInspecting ? "Checking report…" : "Review file"}</button>
    </form>
    {error && <div className="form-error import-error" role="alert"><strong>Report not accepted</strong><span>{error}</span></div>}
    {preview && <>
      <div className={`reconciliation-strip ${preview.ready ? "is-ready" : "has-issues"}`} role="status"><div><strong>{preview.ready ? "Workbook reconciled" : "Workbook needs attention"}</strong><span>{preview.ready ? `Trade Level, ${preview.summarySheetName}, P&L totals and charges agree.` : "Resolve the blocking checks before importing."}</span></div><span>{reportDate(preview.period.from)} to {reportDate(preview.period.to)}</span></div>
      <section className="import-metrics" aria-label="Groww import summary"><div><span>Positions found</span><strong>{preview.totalPositions}</strong><small>{preview.distinctInstruments} {preview.reportType === "fno" ? "contracts" : "stocks"}</small></div><div><span>Closed</span><strong>{preview.closedPositions}</strong><small>Realised lots</small></div><div><span>Open</span><strong>{preview.openPositions}</strong><small>Unrealised lots</small></div><div><span>Needs review</span><strong>{preview.needsReview}</strong><small>{preview.reportType === "fno" ? "Same-day direction" : "Intraday direction"}</small></div></section>
      {plan && <section className={`database-plan ${plan.conflicts ? "has-conflicts" : ""}`} aria-label="Database import plan"><div><span>New</span><strong>{plan.added}</strong><small>Will be added</small></div><div><span>Updates</span><strong>{plan.updated}</strong><small>Open to closed</small></div><div><span>Already imported</span><strong>{plan.skipped}</strong><small>Will be skipped</small></div><div><span>Conflicts</span><strong>{plan.conflicts}</strong><small>{plan.conflicts ? "Blocks import" : "None found"}</small></div></section>}
      {plan?.alreadyImported && <section className="import-notices duplicate-notice"><h2>This exact file was already imported</h2><p>All {plan.skipped} rows will be skipped. Importing it again will not change the Actual log.</p></section>}
      {(preview.blockingIssues.length > 0 || (plan?.conflicts ?? 0) > 0) && <section className="import-notices blocking-notices"><h2>Blocking checks</h2><ul>{preview.blockingIssues.map((issue) => <li key={issue}>{issue}</li>)}{plan?.rows.filter((row) => row.outcome === "conflict").map((row) => <li key={row.sourceRow}>Source row {row.sourceRow}: {row.note}</li>)}</ul></section>}
      <section className="import-notices"><h2>Before database import</h2><ul>{preview.warnings.map((warning) => <li key={warning}>{warning}</li>)}</ul><p>Groww reports {money(preview.totalChargesPaise)} in total charges for this file. The report does not allocate those charges to individual positions.</p></section>
      <section className="work-section import-results"><div className="section-heading"><div><p className="section-kicker">Trade Level</p><h2>Positions ready for review</h2></div><span className="import-count">{preview.positions.length} rows</span></div>
        {preview.needsReview > 0 && <div className="direction-review-toolbar"><div><strong>Classify {preview.reportType === "fno" ? "same-day option lots" : "intraday positions"}</strong><span>{unresolved === 0 ? "All direction choices are complete." : `${unresolved} of ${preview.needsReview} still need a Long or Short choice.`}</span></div><div className="import-filter" role="group" aria-label="Filter import positions"><button type="button" className={showDirectionReviewOnly ? "active" : ""} onClick={() => setShowDirectionReviewOnly(true)}>Needs direction <span>{preview.needsReview}</span></button><button type="button" className={!showDirectionReviewOnly ? "active" : ""} onClick={() => setShowDirectionReviewOnly(false)}>All positions <span>{preview.totalPositions}</span></button></div></div>}
        <div className="table-wrap import-table-wrap"><table><thead><tr><th>{preview.reportType === "fno" ? "Contract" : "Stock"}</th><th>State</th><th>Buy date</th><th>Sell date</th><th>Qty.</th><th>Groww P&amp;L</th><th>Database action</th><th>Direction / note</th></tr></thead><tbody>
        {visibleImportPositions.map((position) => { const selectedDirection = directions[String(position.sourceRow)]; const rowPlan = plan?.rows.find((row) => row.sourceRow === position.sourceRow); const identity = position.instrumentType === "stock" ? position.isin : `${position.underlyingSymbol} · ${reportDate(position.expiryDate!)} · ${money(position.strikePaise!)}`; return <tr className={position.needsDirectionReview ? selectedDirection ? "direction-row is-complete" : "direction-row needs-choice" : ""} key={`${position.status}-${position.sourceRow}`}><td><strong>{position.stockName}</strong><small>{identity}</small>{position.needsDirectionReview && <span className="intraday-badge">{preview.reportType === "fno" ? "Same day" : "Intraday"} · review</span>}</td><td><span className={`position-status status-${position.status}`}>{position.status}</span></td><td>{reportDate(position.entryDate)}</td><td>{position.exitDate ? reportDate(position.exitDate) : "Open"}</td><td>{position.quantity}</td><td className={position.reportedPnlPaise >= 0 ? "positive" : "negative"}>{money(position.reportedPnlPaise)}</td><td>{rowPlan && <span className={`import-outcome outcome-${rowPlan.outcome}`} title={rowPlan.note}>{rowPlan.outcome === "new" ? "Add new" : rowPlan.outcome === "update" ? "Update open" : rowPlan.outcome === "skip" ? "Skip existing" : "Conflict"}</span>}</td><td>{position.needsDirectionReview ? <div className="direction-review" role="group" aria-label={`Direction for ${position.stockName}`}><div className="direction-buttons"><button type="button" className={selectedDirection === "long" ? "selected" : ""} aria-pressed={selectedDirection === "long"} onClick={() => onDirectionChange(String(position.sourceRow), "long")}>Long</button><button type="button" className={selectedDirection === "short" ? "selected" : ""} aria-pressed={selectedDirection === "short"} onClick={() => onDirectionChange(String(position.sourceRow), "short")}>Short</button></div>{selectedDirection && <small>Classified as {selectedDirection}</small>}</div> : position.status === "open" ? "Closing price kept as snapshot" : `${position.inferredDirection === "short" ? "Short" : "Long"} position lot`}</td></tr>; })}
      </tbody></table></div><div className="import-footer"><div><strong>{plan?.alreadyImported ? "This file is already in import history." : plan?.conflicts ? `${plan.conflicts} conflict${plan.conflicts === 1 ? "" : "s"} must be resolved first.` : unresolved ? `${unresolved} direction ${unresolved === 1 ? "choice" : "choices"} remaining.` : "Ready for a safe database import."}</strong><span>{plan?.alreadyImported ? "Continue to verify that no duplicate positions are added." : "The server will recheck every row before saving."}</span></div><button className="primary-action" type="button" disabled={!canImport} onClick={onImport}>{isImporting ? "Importing…" : plan?.alreadyImported ? "Verify duplicate protection" : "Import into Actual"}</button></div></section>
    </>}
  </main>;
}

function ImportHistory({ history, onImport }: { history: GrowwImportHistoryRecord[]; onImport: () => void }) {
  return <main className="page-canvas history-page"><div className="page-heading"><div><p className="section-kicker">Actual / Broker imports</p><h1>Import history</h1><p>Every committed Groww workbook and its database outcome.</p></div><button className="primary-action" type="button" onClick={onImport}>Import another report</button></div>
    <section className="work-section history-section"><div className="section-heading"><div><p className="section-kicker">Audit trail</p><h2>Groww P&amp;L reports</h2></div><span className="import-count">{history.length} import{history.length === 1 ? "" : "s"}</span></div><div className="table-wrap"><table><thead><tr><th>File</th><th>Report period</th><th>Imported</th><th>Rows</th><th>Added</th><th>Updated</th><th>Skipped</th><th>File charges</th></tr></thead><tbody>{history.length === 0 ? <tr><td className="empty-table" colSpan={8}>No Groww reports have been imported yet.</td></tr> : history.map((item) => <tr key={item.id}><td><strong>{item.fileName}</strong><small>Groww · {item.reportType === "fno" ? "F&O" : "Stocks"} · completed</small></td><td>{reportDate(item.reportFrom)} – {reportDate(item.reportTo)}</td><td>{localDate(item.importedAtUtc)}</td><td>{item.sourceRows}</td><td>{item.importedPositions}</td><td>{item.updatedPositions}</td><td>{item.skippedPositions}</td><td>{money(item.totalChargesPaise)}<small className="pnl-qualifier">Report level</small></td></tr>)}</tbody></table></div></section>
    <p className="history-note">History is audit information. It records what each file changed, but does not guess how report-level charges should be distributed across positions.</p>
  </main>;
}

function PositionDetail({ position, savedMessage, reviewError, isReviewing, onReviewChange, onJournal, onEdit, onClose }: { position: PositionRecord; savedMessage: string; reviewError: string; isReviewing: boolean; onReviewChange: (command: "track" | "skip") => void; onJournal: () => void; onEdit: () => void; onClose: () => void }) {
  return <main className="page-canvas detail-page"><div className="page-heading detail-heading"><div><p className="section-kicker">Trade details / Review</p><div className="title-with-status"><h1>{positionName(position)}</h1><span className={`position-status status-${position.status}`}>{position.status}</span></div><p>{position.instrument === "option" ? "Option" : "Stock"} · <span className="capitalize">{position.direction}</span> · {position.quantity} units</p></div><div className="detail-actions"><button className="secondary-action" type="button" onClick={onJournal}>{position.reason || position.reflection ? "Open journal" : "Add to journal"}</button><button className="secondary-action" type="button" onClick={onEdit}>Edit position</button>{position.status === "open" && <button className="primary-action" type="button" onClick={onClose}>Close position</button>}</div></div>
    {savedMessage && <div className="success-strip" role="status"><span aria-hidden="true">✓</span>{savedMessage}</div>}
    {reviewError && <div className="form-error import-error" role="alert"><strong>Review status not changed</strong><span>{reviewError}</span></div>}
    <div className="detail-grid"><section className="work-section detail-section"><div className="section-heading"><div><p className="section-kicker">Execution</p><h2>Position ledger</h2></div></div><dl className="detail-ledger"><div><dt>Entry</dt><dd>{money(position.entryPricePaise)}</dd><small>{positionDate(position.openedAtUtc, position.entryTimePrecision)}</small></div><div><dt>Exit</dt><dd>{position.exitPricePaise === null ? "Not closed" : money(position.exitPricePaise)}</dd><small>{position.closedAtUtc && position.exitTimePrecision ? positionDate(position.closedAtUtc, position.exitTimePrecision) : "Open position"}</small></div><div><dt>Recorded charges</dt><dd>{position.chargesPaise === null ? "Not allocated" : money(position.chargesPaise)}</dd></div><div><dt>Gross realised P&amp;L</dt><dd className={position.grossPaise === null ? "muted-result" : position.grossPaise >= 0 ? "positive" : "negative"}>{position.grossPaise === null ? "-" : money(position.grossPaise)}</dd></div>{position.reportedPnlPaise !== null && <div><dt>Groww reported P&amp;L</dt><dd className={position.reportedPnlPaise >= 0 ? "positive" : "negative"}>{money(position.reportedPnlPaise)}</dd><small>File-level charges remain separate</small></div>}<div><dt>Net realised P&amp;L</dt><dd className={position.netPaise === null ? "muted-result" : position.netPaise >= 0 ? "positive" : "negative"}>{position.netPaise === null ? "Unavailable" : money(position.netPaise)}</dd></div></dl></section>
      <section className="work-section detail-section"><div className="section-heading"><div><p className="section-kicker">Decision record</p><h2>Evidence and reflection</h2></div></div><div className="notes-review"><article><span>Reason for entry</span><p>{position.reason || "No entry reason recorded."}</p></article><article><span>Post-trade reflection</span><p>{position.reflection || (position.status === "open" ? "Reflection can be added while editing or after the position is closed." : "No reflection recorded.")}</p></article><div className="review-meta"><span>Evidence: <strong>{position.evidence}</strong></span><span>Review: <strong>{position.reviewStatus === "not_requested" ? "Not requested" : position.reviewStatus === "pending" ? "Pending" : position.reviewStatus === "complete" ? "Complete" : "Skipped"}</strong></span><span>Rule assessment: <strong>Not assessed</strong></span></div><div className="review-queue-control"><div><strong>{position.reviewStatus === "not_requested" ? "Optional broker review" : position.reviewStatus === "skipped" ? "Review skipped" : position.reviewStatus === "pending" ? "In your review queue" : "Review evidence complete"}</strong><p>{position.reviewStatus === "not_requested" ? "Imported positions stay quiet unless you choose to review them." : position.reviewStatus === "skipped" ? "This choice is recorded and can be reversed." : position.reviewStatus === "pending" ? "Add the missing evidence, or deliberately skip this review." : "The expected evidence for this position is recorded."}</p></div>{position.reviewStatus === "pending" ? <button className="secondary-action" type="button" disabled={isReviewing} onClick={() => onReviewChange("skip")}>{isReviewing ? "Saving…" : "Skip this review"}</button> : (position.reviewStatus === "not_requested" || position.reviewStatus === "skipped") ? <button className="secondary-action" type="button" disabled={isReviewing} onClick={() => onReviewChange("track")}>{isReviewing ? "Saving…" : position.reviewStatus === "skipped" ? "Return to review queue" : "Add to review queue"}</button> : null}</div></div></section></div>
    <section className="work-section source-card"><div><p className="section-kicker">Record source</p><h2>{position.source === "groww" ? "Imported from Groww" : position.source === "manual" ? "Entered manually" : "Simulation record"}</h2></div><dl><div><dt>Identity</dt><dd>{position.isin ?? position.symbol}</dd></div><div><dt>Exchange</dt><dd>{position.exchange === "UNSPECIFIED" ? "Not supplied by report" : position.exchange}</dd></div><div><dt>Execution precision</dt><dd>{position.entryTimePrecision === "date" ? "Date only" : "Date and time"}</dd></div>{position.sourceFileName && <div><dt>Source file</dt><dd>{position.sourceFileName}{position.sourceRow && <small> · row {position.sourceRow}</small>}</dd></div>}{position.sourceReportFrom && position.sourceReportTo && <div><dt>Report period</dt><dd>{reportDate(position.sourceReportFrom)} – {reportDate(position.sourceReportTo)}</dd></div>}{position.importedAtUtc && <div><dt>Imported</dt><dd>{localDate(position.importedAtUtc)}</dd></div>}<div><dt>Charges</dt><dd>{position.chargesPaise === null ? "Available only at report level" : "Allocated to this position"}</dd></div></dl></section>
    {position.status === "open" && <p className="open-position-note">Realised P&amp;L is intentionally unavailable until an exit is recorded. TradeLens does not invent a live valuation.</p>}</main>;
}

function PositionForm({ mode, original, form, preview, updateForm, onCancel, onSubmit, formError, fieldErrors, isSaving }: { mode: "create" | "edit"; original: PositionRecord | null; form: PositionInput; preview: { grossPaise: number; netPaise: number } | null; updateForm: <K extends keyof PositionInput>(key: K, value: PositionInput[K]) => void; onCancel: () => void; onSubmit: (event: FormEvent<HTMLFormElement>) => void; formError: string; fieldErrors: Record<string, string>; isSaving: boolean }) {
  const chargePreview = parsePaise(form.charges), isLockedClosed = mode === "edit" && original?.status === "closed";
  return <main className="page-canvas record-page"><div className="page-heading compact"><div><p className="section-kicker">Trades / {mode === "edit" ? "Edit" : "New record"}</p><h1>{mode === "edit" ? `Edit ${original ? positionName(original) : "position"}` : "Record position"}</h1><p>{mode === "edit" ? "Correct the saved record, then confirm with Save changes." : "Record an open position now or a position that has already closed."}</p></div><span className="demo-label">Local save</span></div>
    <form className="trade-workspace" onSubmit={onSubmit}><div className="form-sheet">{formError && <div className="form-error" role="alert"><strong>Position not saved</strong><span>{formError}</span></div>}
      <fieldset><legend>Position state</legend><div className="position-choice" role="group" aria-label="Position state"><button type="button" className={form.status === "open" ? "selected" : ""} onClick={() => { updateForm("status", "open"); updateForm("exitPrice", ""); updateForm("exitTime", ""); }} disabled={isLockedClosed}>Open position</button><button type="button" className={form.status === "closed" ? "selected" : ""} onClick={() => updateForm("status", "closed")}>Closed position</button></div>{isLockedClosed && <p className="field-note">A closed position can be corrected, but it cannot be reopened in this checkpoint.</p>}{fieldErrors.status && <p className="field-error standalone-error">{fieldErrors.status}</p>}</fieldset>
      <fieldset><legend>Trade information</legend><div className="field-grid"><Field label="Account" hint={mode === "create" ? "Manual positions are recorded in Actual. Simulation positions come from Market Replay." : undefined} error={fieldErrors.account}><select value={form.account} onChange={(event) => updateForm("account", event.target.value as AccountKind)} disabled={mode === "create"}><option value="actual">Actual</option><option value="simulation">Simulation</option></select></Field><Field label="Instrument" error={fieldErrors.instrument}><select value={form.instrument} onChange={(event) => updateForm("instrument", event.target.value as InstrumentKind)}><option value="stock">Stock</option><option value="option">Option</option></select></Field>
        {form.instrument === "stock" ? <Field label="Symbol" error={fieldErrors.symbol}><input required value={form.symbol} onChange={(event) => updateForm("symbol", event.target.value)} /></Field> : <><Field label="Underlying" error={fieldErrors.underlying}><input required value={form.underlying} onChange={(event) => updateForm("underlying", event.target.value)} /></Field><Field label="Expiry" error={fieldErrors.expiry}><input required type="date" value={form.expiry} onChange={(event) => updateForm("expiry", event.target.value)} /></Field><Field label="Strike" error={fieldErrors.strike}><input required min="0.01" step="0.01" type="number" value={form.strike} onChange={(event) => updateForm("strike", event.target.value)} /></Field><Field label="Lot size" error={fieldErrors.lotSize}><input required min="1" step="1" type="number" value={form.lotSize} onChange={(event) => updateForm("lotSize", event.target.value)} /></Field><Field label="Contract" error={fieldErrors.optionType}><select value={form.optionType} onChange={(event) => updateForm("optionType", event.target.value as PositionInput["optionType"])}><option value="CE">Call (CE)</option><option value="PE">Put (PE)</option></select></Field></>}
        <Field label="Direction" error={fieldErrors.direction}><select value={form.direction} onChange={(event) => updateForm("direction", event.target.value as PositionDirection)}><option value="long">Long</option><option value="short">Short</option></select></Field><Field label="Quantity" error={fieldErrors.quantity}><input required min="1" step="1" type="number" value={form.quantity} onChange={(event) => updateForm("quantity", event.target.value)} /></Field></div></fieldset>
      <fieldset><legend>Execution</legend><div className="field-grid"><Field label="Entry price" error={fieldErrors.entryPrice}><div className="money-field"><span>₹</span><input required min="0.01" step="0.01" type="number" value={form.entryPrice} onChange={(event) => updateForm("entryPrice", event.target.value)} /></div></Field><Field label="Entry time" error={fieldErrors.entryTime}><input required type="datetime-local" value={form.entryTime} onChange={(event) => updateForm("entryTime", event.target.value)} /></Field>
        {form.status === "closed" && <><Field label="Exit price" error={fieldErrors.exitPrice}><div className="money-field"><span>₹</span><input required min="0" step="0.01" type="number" value={form.exitPrice} onChange={(event) => updateForm("exitPrice", event.target.value)} /></div></Field><Field label="Exit time" error={fieldErrors.exitTime}><input required type="datetime-local" value={form.exitTime} onChange={(event) => updateForm("exitTime", event.target.value)} /></Field></>}
        <Field label={form.status === "open" ? "Charges recorded so far" : "Total recorded charges"} hint="Enter 0 only if you have confirmed there were no charges." error={fieldErrors.charges}><div className="money-field"><span>₹</span><input required min="0" step="0.01" type="number" value={form.charges} onChange={(event) => updateForm("charges", event.target.value)} /></div></Field></div></fieldset>
      <fieldset><legend>Decision record</legend><div className="field-stack"><Field label="Reason for entry" hint="What evidence supported the decision?" error={fieldErrors.reason}><textarea rows={3} value={form.reason} onChange={(event) => updateForm("reason", event.target.value)} /></Field><Field label="Post-trade reflection" hint="What was followed, missed, or learned?" error={fieldErrors.reflection}><textarea rows={3} value={form.reflection} onChange={(event) => updateForm("reflection", event.target.value)} /></Field></div></fieldset>
      <div className="form-actions"><button className="secondary-action" type="button" onClick={onCancel} disabled={isSaving}>Cancel</button><button className="primary-action" type="submit" disabled={isSaving}>{isSaving ? "Saving…" : mode === "edit" ? "Save changes" : "Save position"}</button></div></div>
      <aside className="calculation-sheet"><p className="section-kicker">{form.status === "closed" ? "Live calculation" : "Position lifecycle"}</p><h2>{form.status === "closed" ? "Result preview" : "Open position"}</h2>{form.status === "closed" ? <><dl className="calculation-list"><div><dt>Gross realised P&amp;L</dt><dd className={(preview?.grossPaise ?? 0) >= 0 ? "positive" : "negative"}>{preview ? money(preview.grossPaise) : "—"}</dd></div><div><dt>Recorded charges</dt><dd>{chargePreview === null ? "Not recorded" : money(chargePreview)}</dd></div><div className="net-result"><dt>Net realised P&amp;L</dt><dd className={(preview?.netPaise ?? 0) >= 0 ? "positive" : "negative"}>{preview ? money(preview.netPaise) : "—"}</dd></div></dl><div className="formula-note"><strong>Calculation</strong><p>{form.direction === "long" ? "(Exit − entry) × quantity − charges" : "(Entry − exit) × quantity − charges"}</p></div></> : <div className="open-form-note"><strong>No realised result yet</strong><p>Only the entry fill is saved. Add the exit later with Close position or Edit.</p></div>}
        <div className="evidence-list"><p className="section-kicker">Evidence</p><div><span className={form.reason ? "evidence-ok" : "evidence-missing"}>{form.reason ? "✓" : "—"}</span><span>Entry reason</span><strong>{form.reason ? "Recorded" : "Missing"}</strong></div><div><span className={form.reflection ? "evidence-ok" : "evidence-missing"}>{form.reflection ? "✓" : "—"}</span><span>Reflection</span><strong>{form.reflection ? "Recorded" : "Missing"}</strong></div><div><span className="evidence-missing">—</span><span>Rule assessment</span><strong>Not yet assessed</strong></div></div><p className="aside-note">Save is explicit. Open positions do not receive an estimated or invented P&amp;L.</p></aside>
    </form></main>;
}

function Field({ label, hint, error, children }: { label: string; hint?: string; error?: string; children: React.ReactNode }) { return <label className={`field${error ? " field-invalid" : ""}`}><span>{label}</span>{children}{error ? <small className="field-error">{error}</small> : hint && <small>{hint}</small>}</label>; }
