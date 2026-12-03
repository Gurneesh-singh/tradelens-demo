"use client";

import { FormEvent, useMemo, useState } from "react";
import { calculateRealisedPnl, formatInrFromPaise, type PositionDirection } from "@/domain/trades/realised-pnl";

type AccountKind = "actual" | "simulation";
type InstrumentKind = "stock" | "option";

type TradeRecord = {
  id: number;
  account: AccountKind;
  instrument: InstrumentKind;
  symbol: string;
  direction: PositionDirection;
  quantity: number;
  grossPaise: number;
  netPaise: number;
  openedAt: string;
  evidence: string;
  discipline: "Followed" | "Review" | "Unassessed";
};

const initialTrades: TradeRecord[] = [
  { id: 1, account: "actual", instrument: "stock", symbol: "RELIANCE", direction: "long", quantity: 10, grossPaise: 324_000, netPaise: 319_800, openedAt: "24 Oct · 10:18", evidence: "Plan and reflection", discipline: "Followed" },
  { id: 2, account: "actual", instrument: "option", symbol: "NIFTY 25200 CE", direction: "long", quantity: 50, grossPaise: 192_500, netPaise: 187_500, openedAt: "24 Oct · 11:07", evidence: "Entry note only", discipline: "Review" },
  { id: 3, account: "actual", instrument: "stock", symbol: "HDFCBANK", direction: "long", quantity: 8, grossPaise: -88_000, netPaise: -92_000, openedAt: "23 Oct · 14:22", evidence: "Complete", discipline: "Followed" },
  { id: 4, account: "simulation", instrument: "option", symbol: "BANKNIFTY 51800 PE", direction: "short", quantity: 30, grossPaise: 72_000, netPaise: 68_500, openedAt: "22 Oct · 12:40", evidence: "Replay notes", discipline: "Unassessed" },
];

const navItems = ["Overview", "Trades", "Journal", "Rulebook", "Reviews", "Ideas & setups", "Market replay"];

const money = (paise: number) => formatInrFromPaise(paise);

function Mark({ children }: { children: React.ReactNode }) {
  return <span className="nav-mark" aria-hidden="true">{children}</span>;
}

export function TradeLensDemo() {
  const [view, setView] = useState<"overview" | "record">("overview");
  const [accountFilter, setAccountFilter] = useState<AccountKind>("actual");
  const [trades, setTrades] = useState(initialTrades);
  const [savedMessage, setSavedMessage] = useState("");
  const [form, setForm] = useState({
    account: "actual" as AccountKind,
    instrument: "stock" as InstrumentKind,
    symbol: "RELIANCE",
    underlying: "NIFTY",
    expiry: "2026-10-29",
    strike: "25200",
    optionType: "CE",
    direction: "long" as PositionDirection,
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
    const entryPricePaise = Math.round(Number(form.entryPrice) * 100);
    const exitPricePaise = Math.round(Number(form.exitPrice) * 100);
    const allocatedChargesPaise = Math.round(Number(form.charges || 0) * 100);
    if (!Number.isInteger(quantity) || quantity < 1 || !Number.isFinite(entryPricePaise) || !Number.isFinite(exitPricePaise) || !Number.isFinite(allocatedChargesPaise)) return null;
    try {
      return calculateRealisedPnl({ direction: form.direction, quantity, entryPricePaise, exitPricePaise, allocatedChargesPaise });
    } catch {
      return null;
    }
  }, [form]);

  const visibleTrades = trades.filter((trade) => trade.account === accountFilter);
  const totalNet = visibleTrades.reduce((sum, trade) => sum + trade.netPaise, 0);
  const wins = visibleTrades.filter((trade) => trade.netPaise > 0).length;
  const losses = visibleTrades.filter((trade) => trade.netPaise < 0).length;
  const winRate = wins + losses === 0 ? 0 : Math.round((wins / (wins + losses)) * 100);

  function updateForm<K extends keyof typeof form>(key: K, value: (typeof form)[K]) {
    setForm((current) => ({ ...current, [key]: value }));
  }

  function openTradeForm() {
    setSavedMessage("");
    setView("record");
  }

  function saveTrade(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!preview) return;
    const symbol = form.instrument === "stock" ? form.symbol.trim().toUpperCase() : `${form.underlying.trim().toUpperCase()} ${form.strike} ${form.optionType}`;
    const openedAt = new Intl.DateTimeFormat("en-IN", { day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit", hour12: false }).format(new Date(form.entryTime));
    setTrades((current) => [{
      id: Date.now(), account: form.account, instrument: form.instrument, symbol, direction: form.direction,
      quantity: Number(form.quantity), grossPaise: preview.grossPaise, netPaise: preview.netPaise, openedAt,
      evidence: form.reason && form.reflection ? "Plan and reflection" : form.reason || form.reflection ? "Partial" : "Missing",
      discipline: "Unassessed",
    }, ...current]);
    setAccountFilter(form.account);
    setSavedMessage(`${symbol} was added to this demo session.`);
    setView("overview");
  }

  return (
    <div className="workspace-shell">
      <aside className="workspace-nav">
        <div className="wordmark"><span>TL</span><strong>TradeLens</strong></div>
        <p className="workspace-label">Workspace</p>
        <nav aria-label="Primary navigation">
          {navItems.map((item, index) => (
            <button className={`nav-link${view === "overview" && index === 0 ? " active" : ""}`} key={item} type="button" onClick={index === 0 ? () => setView("overview") : undefined} disabled={index !== 0}>
              <Mark>{["⌂", "↕", "▤", "✓", "◫", "◇", "▷"][index]}</Mark>{item}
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
            {view === "overview" && <button className="primary-action" type="button" onClick={openTradeForm}><span aria-hidden="true">＋</span> Record trade</button>}
          </div>
        </header>
        {view === "overview" ? <Overview trades={visibleTrades} totalNet={totalNet} winRate={winRate} account={accountFilter} savedMessage={savedMessage} onRecord={openTradeForm} /> : <TradeForm form={form} preview={preview} updateForm={updateForm} onCancel={() => setView("overview")} onSubmit={saveTrade} />}
      </section>
    </div>
  );
}

function Overview({ trades, totalNet, winRate, account, savedMessage, onRecord }: { trades: TradeRecord[]; totalNet: number; winRate: number; account: AccountKind; savedMessage: string; onRecord: () => void }) {
  return (
    <main className="page-canvas">
      <div className="page-heading"><div><h1>Trading overview</h1><p>Financial results and decision evidence, kept deliberately separate.</p></div><span className="demo-label">Synthetic data</span></div>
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
            {trades.map((trade) => <tr key={trade.id}><td><strong>{trade.symbol}</strong><small>{trade.instrument === "option" ? "Option" : "Stock"}</small></td><td>{trade.openedAt}</td><td className="capitalize">{trade.direction}</td><td>{trade.quantity}</td><td className={trade.netPaise >= 0 ? "positive" : "negative"}>{money(trade.netPaise)}</td><td>{trade.evidence}</td><td><span className={`state state-${trade.discipline.toLowerCase()}`}>{trade.discipline}</span></td></tr>)}
          </tbody></table></div>
        </section>
        <aside className="work-section attention-section">
          <div className="section-heading"><div><p className="section-kicker">Decision quality</p><h2>Needs attention</h2></div><span className="count">2</span></div>
          <div className="attention-item"><span className="attention-icon">!</span><div><strong>Entry evidence incomplete</strong><p>One profitable trade has no recorded confirmation.</p></div></div>
          <div className="attention-item"><span className="attention-icon muted">?</span><div><strong>Daily loss rule unassessed</strong><p>Capital evidence was not available for this period.</p></div></div>
          <div className="rule-summary"><div><span>Preferred trading hours</span><strong>92%</strong></div><progress value="92" max="100" /><div><span>Maximum trades per day</span><strong>80%</strong></div><progress value="80" max="100" /><div><span>Planned risk limit</span><strong>67%</strong></div><progress value="67" max="100" /></div>
        </aside>
      </div>
      <footer className="prototype-note">Preliminary local prototype · Values are synthetic and are not financial advice · Changes are stored only for this browser session</footer>
    </main>
  );
}

type DemoForm = { account: AccountKind; instrument: InstrumentKind; symbol: string; underlying: string; expiry: string; strike: string; optionType: string; direction: PositionDirection; quantity: string; entryPrice: string; exitPrice: string; charges: string; entryTime: string; exitTime: string; reason: string; reflection: string };

function TradeForm({ form, preview, updateForm, onCancel, onSubmit }: { form: DemoForm; preview: { grossPaise: number; netPaise: number } | null; updateForm: <K extends keyof DemoForm>(key: K, value: DemoForm[K]) => void; onCancel: () => void; onSubmit: (event: FormEvent<HTMLFormElement>) => void }) {
  return (
    <main className="page-canvas record-page">
      <div className="page-heading compact"><div><p className="section-kicker">Trades / New record</p><h1>Record completed trade</h1><p>A concise entry for the first connected workflow.</p></div><span className="demo-label">Demo session</span></div>
      <form className="trade-workspace" onSubmit={onSubmit}>
        <div className="form-sheet">
          <fieldset><legend>Trade information</legend><div className="field-grid">
            <Field label="Account"><select value={form.account} onChange={(e) => updateForm("account", e.target.value as AccountKind)}><option value="actual">Actual trading</option><option value="simulation">Market replay</option></select></Field>
            <Field label="Instrument"><select value={form.instrument} onChange={(e) => updateForm("instrument", e.target.value as InstrumentKind)}><option value="stock">Stock</option><option value="option">Option</option></select></Field>
            {form.instrument === "stock" ? <Field label="Symbol"><input required value={form.symbol} onChange={(e) => updateForm("symbol", e.target.value)} /></Field> : <><Field label="Underlying"><input required value={form.underlying} onChange={(e) => updateForm("underlying", e.target.value)} /></Field><Field label="Expiry"><input required type="date" value={form.expiry} onChange={(e) => updateForm("expiry", e.target.value)} /></Field><Field label="Strike"><input required min="0" step="0.05" type="number" value={form.strike} onChange={(e) => updateForm("strike", e.target.value)} /></Field><Field label="Contract"><select value={form.optionType} onChange={(e) => updateForm("optionType", e.target.value)}><option value="CE">Call (CE)</option><option value="PE">Put (PE)</option></select></Field></>}
            <Field label="Direction"><select value={form.direction} onChange={(e) => updateForm("direction", e.target.value as PositionDirection)}><option value="long">Long</option><option value="short">Short</option></select></Field>
            <Field label="Quantity"><input required min="1" step="1" type="number" value={form.quantity} onChange={(e) => updateForm("quantity", e.target.value)} /></Field>
          </div></fieldset>
          <fieldset><legend>Execution</legend><div className="field-grid">
            <Field label="Entry price"><div className="money-field"><span>₹</span><input required min="0" step="0.01" type="number" value={form.entryPrice} onChange={(e) => updateForm("entryPrice", e.target.value)} /></div></Field>
            <Field label="Entry time"><input required type="datetime-local" value={form.entryTime} onChange={(e) => updateForm("entryTime", e.target.value)} /></Field>
            <Field label="Exit price"><div className="money-field"><span>₹</span><input required min="0" step="0.01" type="number" value={form.exitPrice} onChange={(e) => updateForm("exitPrice", e.target.value)} /></div></Field>
            <Field label="Exit time"><input required type="datetime-local" value={form.exitTime} onChange={(e) => updateForm("exitTime", e.target.value)} /></Field>
            <Field label="Recorded charges"><div className="money-field"><span>₹</span><input min="0" step="0.01" type="number" value={form.charges} onChange={(e) => updateForm("charges", e.target.value)} /></div></Field>
          </div></fieldset>
          <fieldset><legend>Decision record</legend><div className="field-stack"><Field label="Reason for entry" hint="What evidence supported the decision?"><textarea rows={3} value={form.reason} onChange={(e) => updateForm("reason", e.target.value)} /></Field><Field label="Post-trade reflection" hint="What was followed, missed, or learned?"><textarea rows={3} value={form.reflection} onChange={(e) => updateForm("reflection", e.target.value)} /></Field></div></fieldset>
          <div className="form-actions"><button className="secondary-action" type="button" onClick={onCancel}>Cancel</button><button className="primary-action" type="submit" disabled={!preview}>Save completed trade</button></div>
        </div>
        <aside className="calculation-sheet">
          <p className="section-kicker">Live calculation</p><h2>Result preview</h2>
          <dl className="calculation-list"><div><dt>Gross realised P&amp;L</dt><dd className={(preview?.grossPaise ?? 0) >= 0 ? "positive" : "negative"}>{preview ? money(preview.grossPaise) : "—"}</dd></div><div><dt>Recorded charges</dt><dd>{money(Math.round(Number(form.charges || 0) * 100))}</dd></div><div className="net-result"><dt>Net realised P&amp;L</dt><dd className={(preview?.netPaise ?? 0) >= 0 ? "positive" : "negative"}>{preview ? money(preview.netPaise) : "—"}</dd></div></dl>
          <div className="formula-note"><strong>Calculation</strong><p>{form.direction === "long" ? "(Exit − entry) × quantity − charges" : "(Entry − exit) × quantity − charges"}</p></div>
          <div className="evidence-list"><p className="section-kicker">Evidence</p><div><span className={form.reason ? "evidence-ok" : "evidence-missing"}>{form.reason ? "✓" : "—"}</span><span>Entry reason</span><strong>{form.reason ? "Recorded" : "Missing"}</strong></div><div><span className={form.reflection ? "evidence-ok" : "evidence-missing"}>{form.reflection ? "✓" : "—"}</span><span>Reflection</span><strong>{form.reflection ? "Recorded" : "Missing"}</strong></div><div><span className="evidence-missing">—</span><span>Rule assessment</span><strong>Not yet assessed</strong></div></div>
          <p className="aside-note">Preview values are deterministic. This preliminary screen does not yet persist records after a refresh.</p>
        </aside>
      </form>
    </main>
  );
}

function Field({ label, hint, children }: { label: string; hint?: string; children: React.ReactNode }) {
  return <label className="field"><span>{label}</span>{children}{hint && <small>{hint}</small>}</label>;
}
