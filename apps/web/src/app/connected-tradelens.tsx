"use client";

import { FormEvent, useMemo, useState, useTransition } from "react";
import { saveCompletedTrade } from "./actions";
import {
  parsePaise,
  type AccountKind,
  type CompletedTradeInput,
  type CompletedTradeRecord,
  type InstrumentKind,
} from "@/domain/trades/completed-trade";
import { calculateRealisedPnl, formatInrFromPaise, type PositionDirection } from "@/domain/trades/realised-pnl";

const navItems = ["Overview", "Trades", "Journal", "Rulebook", "Reviews", "Ideas & setups", "Market replay"];
const navMarks = ["OV", "TR", "JN", "RB", "RV", "ID", "MR"];
const money = (paise: number) => formatInrFromPaise(paise);
const openedAt = (value: string) => new Intl.DateTimeFormat("en-IN", {
  day: "2-digit",
  month: "short",
  hour: "2-digit",
  minute: "2-digit",
  hour12: false,
  timeZone: "Asia/Kolkata",
}).format(new Date(value)).replace(",", " ·");

function Mark({ children }: { children: React.ReactNode }) {
  return <span className="nav-mark" aria-hidden="true">{children}</span>;
}

export function ConnectedTradeLens({ initialTrades }: { initialTrades: Record<AccountKind, CompletedTradeRecord[]> }) {
  const [view, setView] = useState<"overview" | "record">("overview");
  const [accountFilter, setAccountFilter] = useState<AccountKind>("actual");
  const [trades, setTrades] = useState(initialTrades);
  const [savedMessage, setSavedMessage] = useState("");
  const [formError, setFormError] = useState("");
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [isSaving, startSaving] = useTransition();
  const [form, setForm] = useState<CompletedTradeInput>({
    account: "actual",
    instrument: "stock",
    symbol: "RELIANCE",
    underlying: "NIFTY",
    expiry: "2026-10-29",
    strike: "25200",
    lotSize: "50",
    optionType: "CE",
    direction: "long",
    quantity: "4",
    entryPrice: "100",
    exitPrice: "120",
    charges: "2.75",
    entryTime: "2026-10-24T10:15",
    exitTime: "2026-10-24T11:05",
    reason: "Breakout confirmed above the opening range.",
    reflection: "Followed the planned exit and avoided adding to the position.",
  });

  const preview = useMemo(() => {
    const quantity = Number(form.quantity);
    const entryPricePaise = parsePaise(form.entryPrice);
    const exitPricePaise = parsePaise(form.exitPrice);
    const allocatedChargesPaise = parsePaise(form.charges);
    if (!Number.isInteger(quantity) || quantity < 1 || entryPricePaise === null || exitPricePaise === null || allocatedChargesPaise === null) return null;
    try {
      return calculateRealisedPnl({ direction: form.direction, quantity, entryPricePaise, exitPricePaise, allocatedChargesPaise });
    } catch {
      return null;
    }
  }, [form]);

  const visibleTrades = trades[accountFilter];
  const knownResults = visibleTrades.filter((trade): trade is CompletedTradeRecord & { netPaise: number } => trade.netPaise !== null);
  const totalNet = knownResults.reduce((sum, trade) => sum + trade.netPaise, 0);
  const wins = knownResults.filter((trade) => trade.netPaise > 0).length;
  const losses = knownResults.filter((trade) => trade.netPaise < 0).length;
  const winRate = wins + losses === 0 ? 0 : Math.round((wins / (wins + losses)) * 100);

  function updateForm<K extends keyof CompletedTradeInput>(key: K, value: CompletedTradeInput[K]) {
    setForm((current) => ({ ...current, [key]: value }));
    setFieldErrors((current) => {
      if (!current[key]) return current;
      const next = { ...current };
      delete next[key];
      return next;
    });
  }

  function openTradeForm() {
    setSavedMessage("");
    setFormError("");
    setFieldErrors({});
    setView("record");
  }

  function saveTrade(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!preview) return;
    setFormError("");
    setFieldErrors({});
    startSaving(async () => {
      const result = await saveCompletedTrade(form);
      if (!result.ok) {
        setFormError(result.message);
        setFieldErrors(result.fieldErrors);
        return;
      }
      setTrades((current) => ({ ...current, [result.trade.account]: [result.trade, ...current[result.trade.account]] }));
      setAccountFilter(result.trade.account);
      setSavedMessage(`${result.trade.symbol} was saved to the local database.`);
      setView("overview");
    });
  }

  return (
    <div className="workspace-shell">
      <aside className="workspace-nav">
        <div className="wordmark"><span>TL</span><strong>TradeLens</strong></div>
        <p className="workspace-label">Workspace</p>
        <nav aria-label="Primary navigation">
          {navItems.map((item, index) => (
            <button className={`nav-link${view === "overview" && index === 0 ? " active" : ""}`} key={item} type="button" onClick={index === 0 ? () => setView("overview") : undefined} disabled={index !== 0}>
              <Mark>{navMarks[index]}</Mark>{item}
              {index !== 0 && <span className="planned-dot" title="Planned module" />}
            </button>
          ))}
        </nav>
        <div className="nav-footer"><div className="demo-person"><span className="avatar">AM</span><div><strong>Aarav Mehta</strong><small>Demo workspace</small></div></div></div>
      </aside>

      <section className="workspace-main">
        <header className="context-bar">
          <div className="breadcrumb"><span>TradeLens</span><span>/</span><strong>{view === "overview" ? "Overview" : "Record trade"}</strong></div>
          <div className="context-actions">
            <label className="account-control">Account
              <select value={accountFilter} onChange={(event) => setAccountFilter(event.target.value as AccountKind)} disabled={view === "record"}>
                <option value="actual">Actual trading</option><option value="simulation">Market replay</option>
              </select>
            </label>
            {view === "overview" && <button className="primary-action" type="button" onClick={openTradeForm}><span aria-hidden="true">+</span> Record trade</button>}
          </div>
        </header>
        {view === "overview"
          ? <Overview trades={visibleTrades} totalNet={totalNet} winRate={winRate} account={accountFilter} savedMessage={savedMessage} onRecord={openTradeForm} />
          : <TradeForm form={form} preview={preview} updateForm={updateForm} onCancel={() => setView("overview")} onSubmit={saveTrade} formError={formError} fieldErrors={fieldErrors} isSaving={isSaving} />}
      </section>
    </div>
  );
}

function Overview({ trades, totalNet, winRate, account, savedMessage, onRecord }: { trades: CompletedTradeRecord[]; totalNet: number; winRate: number; account: AccountKind; savedMessage: string; onRecord: () => void }) {
  return (
    <main className="page-canvas">
      <div className="page-heading"><div><h1>Trading overview</h1><p>Financial results and decision evidence, kept deliberately separate.</p></div></div>
      {savedMessage && <div className="success-strip" role="status"><span>✓</span>{savedMessage}<button type="button" onClick={onRecord}>Record another</button></div>}
      <section className="metric-ledger" aria-label="Account summary">
        <div><span>Net realised P&amp;L</span><strong className={totalNet >= 0 ? "positive" : "negative"}>{money(totalNet)}</strong><small>{account === "actual" ? "Actual account" : "Simulation account"}</small></div>
        <div><span>Win rate</span><strong>{winRate}%</strong><small>{trades.length} closed positions</small></div>
        <div><span>Discipline</span><strong>78<span>/100</span></strong><small>3 rules assessable</small></div>
        <div><span>Evidence coverage</span><strong>72%</strong><small>2 records need attention</small></div>
      </section>
      <div className="overview-grid">
        <section className="work-section trades-section">
          <div className="section-heading"><div><p className="section-kicker">Activity</p><h2>Recent positions</h2></div><button type="button" onClick={onRecord}>Add completed trade</button></div>
          <div className="table-wrap"><table><thead><tr><th>Instrument</th><th>Opened</th><th>Side</th><th>Qty.</th><th>Net P&amp;L</th><th>Evidence</th><th>Discipline</th></tr></thead><tbody>
            {trades.length === 0
              ? <tr><td colSpan={7} className="empty-table">No completed trades in this account yet.</td></tr>
              : trades.map((trade) => <tr key={trade.id}><td><strong>{trade.symbol}</strong><small>{trade.instrument === "option" ? "Option" : "Stock"}</small></td><td>{openedAt(trade.openedAtUtc)}</td><td className="capitalize">{trade.direction}</td><td>{trade.quantity}</td><td className={trade.netPaise === null ? "muted-result" : trade.netPaise >= 0 ? "positive" : "negative"}>{trade.netPaise === null ? "Charges missing" : money(trade.netPaise)}</td><td>{trade.evidence}</td><td><span className={`state state-${trade.discipline.toLowerCase()}`}>{trade.discipline}</span></td></tr>)}
          </tbody></table></div>
        </section>
        <aside className="work-section attention-section">
          <div className="section-heading"><div><p className="section-kicker">Decision quality</p><h2>Needs attention</h2></div><span className="count">2</span></div>
          <div className="attention-item"><span className="attention-icon">!</span><div><strong>Entry evidence incomplete</strong><p>One profitable trade has no recorded confirmation.</p></div></div>
          <div className="attention-item"><span className="attention-icon muted">?</span><div><strong>Daily loss rule unassessed</strong><p>Capital evidence was not available for this period.</p></div></div>
          <div className="rule-summary"><div><span>Preferred trading hours</span><strong>92%</strong></div><progress value="92" max="100" /><div><span>Maximum trades per day</span><strong>80%</strong></div><progress value="80" max="100" /><div><span>Planned risk limit</span><strong>67%</strong></div><progress value="67" max="100" /></div>
        </aside>
      </div>
      <footer className="prototype-note">Preliminary local prototype · Seed values are synthetic and are not financial advice · New records persist in the local database</footer>
    </main>
  );
}

function TradeForm({ form, preview, updateForm, onCancel, onSubmit, formError, fieldErrors, isSaving }: {
  form: CompletedTradeInput;
  preview: { grossPaise: number; netPaise: number } | null;
  updateForm: <K extends keyof CompletedTradeInput>(key: K, value: CompletedTradeInput[K]) => void;
  onCancel: () => void;
  onSubmit: (event: FormEvent<HTMLFormElement>) => void;
  formError: string;
  fieldErrors: Record<string, string>;
  isSaving: boolean;
}) {
  const chargePreview = parsePaise(form.charges);
  return (
    <main className="page-canvas record-page">
      <div className="page-heading compact"><div><p className="section-kicker">Trades / New record</p><h1>Record completed trade</h1><p>A concise entry for the first connected workflow.</p></div><span className="demo-label">Local save</span></div>
      <form className="trade-workspace" onSubmit={onSubmit}>
        <div className="form-sheet">
          {formError && <div className="form-error" role="alert"><strong>Trade not saved</strong><span>{formError}</span></div>}
          <fieldset><legend>Trade information</legend><div className="field-grid">
            <Field label="Account" error={fieldErrors.account}><select value={form.account} onChange={(event) => updateForm("account", event.target.value as AccountKind)}><option value="actual">Actual trading</option><option value="simulation">Market replay</option></select></Field>
            <Field label="Instrument" error={fieldErrors.instrument}><select value={form.instrument} onChange={(event) => updateForm("instrument", event.target.value as InstrumentKind)}><option value="stock">Stock</option><option value="option">Option</option></select></Field>
            {form.instrument === "stock"
              ? <Field label="Symbol" error={fieldErrors.symbol}><input required value={form.symbol} onChange={(event) => updateForm("symbol", event.target.value)} /></Field>
              : <><Field label="Underlying" error={fieldErrors.underlying}><input required value={form.underlying} onChange={(event) => updateForm("underlying", event.target.value)} /></Field><Field label="Expiry" error={fieldErrors.expiry}><input required type="date" value={form.expiry} onChange={(event) => updateForm("expiry", event.target.value)} /></Field><Field label="Strike" error={fieldErrors.strike}><input required min="0.01" step="0.01" type="number" value={form.strike} onChange={(event) => updateForm("strike", event.target.value)} /></Field><Field label="Lot size" error={fieldErrors.lotSize}><input required min="1" step="1" type="number" value={form.lotSize} onChange={(event) => updateForm("lotSize", event.target.value)} /></Field><Field label="Contract" error={fieldErrors.optionType}><select value={form.optionType} onChange={(event) => updateForm("optionType", event.target.value as CompletedTradeInput["optionType"])}><option value="CE">Call (CE)</option><option value="PE">Put (PE)</option></select></Field></>}
            <Field label="Direction" error={fieldErrors.direction}><select value={form.direction} onChange={(event) => updateForm("direction", event.target.value as PositionDirection)}><option value="long">Long</option><option value="short">Short</option></select></Field>
            <Field label="Quantity" error={fieldErrors.quantity}><input required min="1" step="1" type="number" value={form.quantity} onChange={(event) => updateForm("quantity", event.target.value)} /></Field>
          </div></fieldset>
          <fieldset><legend>Execution</legend><div className="field-grid">
            <Field label="Entry price" error={fieldErrors.entryPrice}><div className="money-field"><span>₹</span><input required min="0.01" step="0.01" type="number" value={form.entryPrice} onChange={(event) => updateForm("entryPrice", event.target.value)} /></div></Field>
            <Field label="Entry time" error={fieldErrors.entryTime}><input required type="datetime-local" value={form.entryTime} onChange={(event) => updateForm("entryTime", event.target.value)} /></Field>
            <Field label="Exit price" error={fieldErrors.exitPrice}><div className="money-field"><span>₹</span><input required min="0" step="0.01" type="number" value={form.exitPrice} onChange={(event) => updateForm("exitPrice", event.target.value)} /></div></Field>
            <Field label="Exit time" error={fieldErrors.exitTime}><input required type="datetime-local" value={form.exitTime} onChange={(event) => updateForm("exitTime", event.target.value)} /></Field>
            <Field label="Recorded charges" hint="Enter 0 only if you have confirmed there were no charges." error={fieldErrors.charges}><div className="money-field"><span>₹</span><input required min="0" step="0.01" type="number" value={form.charges} onChange={(event) => updateForm("charges", event.target.value)} /></div></Field>
          </div></fieldset>
          <fieldset><legend>Decision record</legend><div className="field-stack"><Field label="Reason for entry" hint="What evidence supported the decision?" error={fieldErrors.reason}><textarea rows={3} value={form.reason} onChange={(event) => updateForm("reason", event.target.value)} /></Field><Field label="Post-trade reflection" hint="What was followed, missed, or learned?" error={fieldErrors.reflection}><textarea rows={3} value={form.reflection} onChange={(event) => updateForm("reflection", event.target.value)} /></Field></div></fieldset>
          <div className="form-actions"><button className="secondary-action" type="button" onClick={onCancel} disabled={isSaving}>Cancel</button><button className="primary-action" type="submit" disabled={!preview || isSaving}>{isSaving ? "Saving…" : "Save completed trade"}</button></div>
        </div>
        <aside className="calculation-sheet">
          <p className="section-kicker">Live calculation</p><h2>Result preview</h2>
          <dl className="calculation-list"><div><dt>Gross realised P&amp;L</dt><dd className={(preview?.grossPaise ?? 0) >= 0 ? "positive" : "negative"}>{preview ? money(preview.grossPaise) : "—"}</dd></div><div><dt>Recorded charges</dt><dd>{chargePreview === null ? "Not recorded" : money(chargePreview)}</dd></div><div className="net-result"><dt>Net realised P&amp;L</dt><dd className={(preview?.netPaise ?? 0) >= 0 ? "positive" : "negative"}>{preview ? money(preview.netPaise) : "—"}</dd></div></dl>
          <div className="formula-note"><strong>Calculation</strong><p>{form.direction === "long" ? "(Exit - entry) × quantity - charges" : "(Entry - exit) × quantity - charges"}</p></div>
          <div className="evidence-list"><p className="section-kicker">Evidence</p><div><span className={form.reason ? "evidence-ok" : "evidence-missing"}>{form.reason ? "✓" : "—"}</span><span>Entry reason</span><strong>{form.reason ? "Recorded" : "Missing"}</strong></div><div><span className={form.reflection ? "evidence-ok" : "evidence-missing"}>{form.reflection ? "✓" : "—"}</span><span>Reflection</span><strong>{form.reflection ? "Recorded" : "Missing"}</strong></div><div><span className="evidence-missing">—</span><span>Rule assessment</span><strong>Not yet assessed</strong></div></div>
          <p className="aside-note">Preview values are deterministic. Saving creates paired entry and exit fills in the local database.</p>
        </aside>
      </form>
    </main>
  );
}

function Field({ label, hint, error, children }: { label: string; hint?: string; error?: string; children: React.ReactNode }) {
  return <label className={`field${error ? " field-invalid" : ""}`}><span>{label}</span>{children}{error ? <small className="field-error">{error}</small> : hint && <small>{hint}</small>}</label>;
}
