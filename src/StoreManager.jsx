import { useState, useEffect, useCallback } from "react";
import * as api from "./api";
import { useSticky } from "./sticky";
import { channelLabel, daysOverdue, getOrderAttention, ATTENTION_TYPES, startOfToday, latestDeliveryDate, formatDeliveryDate, orderStage, parseDeliveryDate } from "./ui";
import { isHeld, openProblems } from "./vendorLogic";
import { followUpState, todayStr, dayDiff } from "./followUp";
import { buildReportText, copyText } from "./DailyReport";
import { Go, leadHref, orderHref } from "./links";

// "My stores" panel on Home for store managers (User.manages, set in Settings > Users).
//
// One card per managed store with its critical items, worst first, each with a running age badge
// ("timer"), and today's daily report for that store (Copy / WhatsApp).
//
// Critical items:
//   Orders (from the orders the app already has, active only, archived skipped):
//     - late: past expected delivery            amber from day 1, red from VERY_LATE_DAYS
//     - stuck at a gate (no vendor, raw photos, at warehouse, QC failed): days at that stage
//                                               amber from 3 days, red from 7
//     - balance unpaid once dispatched or delivered: paid = sum of payments, or the advance for
//       orders saved before payments were logged       amber, red from 15 days since dispatch
//   Leads (GET /api/stores/leads: every open lead of the store, whoever the salesperson):
//     - follow-up due today (hours left today) or overdue (days)   same rule as the Leads Today view
//     - high-value lead (estimated value >= HIGH_VALUE) quiet for QUIET_DAYS+ days
//
// Ages count from data already saved; an item with no date to count from shows no timer
// rather than a guessed one (old orders without stage history, for example).

export const HIGH_VALUE = 200000;
export const VERY_LATE_DAYS = 7;
const GATE_AMBER = 3, GATE_RED = 7;
const QUIET_DAYS = 3, QUIET_RED = 7;
const BALANCE_RED = 15;
const SHOW_FIRST = 6;
const DAY_MS = 86400000;

const inr = n => "₹" + Math.round(Number(n) || 0).toLocaleString("en-IN");
const lakh = n => (n >= 100000 ? `₹${(n / 100000).toFixed(n % 100000 === 0 ? 0 : 1)}L` : inr(n));

const TONE = {
  red: { bg: "#FCEBEB", fg: "#791F1F", border: "#F09595" },
  amber: { bg: "#FAEEDA", fg: "#633806", border: "#EF9F27" },
  gray: { bg: "var(--color-background-secondary)", fg: "var(--color-text-secondary)", border: "var(--color-border-tertiary)" },
};
const RANK = { red: 3, amber: 2, gray: 1 };

// Days since the item entered its current stage (stage history), or since the order date for an
// item still looking for a vendor. null when nothing tells us.
function daysSince(value, today) {
  const d = parseDeliveryDate(value);
  return d ? Math.max(0, Math.round((today - d) / DAY_MS)) : null;
}
function daysAtStage(item, order, today) {
  let at = null;
  const h = Array.isArray(item.stageHistory) ? [...item.stageHistory].reverse().find(x => x && x.stageIndex === item.stageIndex) : null;
  if (h && h.enteredAt) at = new Date(h.enteredAt);
  if ((!at || isNaN(at)) && item.stageIndex === 0 && order.date) at = new Date(order.date);
  if (!at || isNaN(at)) return null;
  const d = new Date(at.getFullYear(), at.getMonth(), at.getDate());
  return Math.max(0, Math.round((today - d) / DAY_MS));
}

// When the first item was dispatched (stage 6 in its history), as days ago. null if unknown.
function daysSinceDispatch(order, today) {
  let first = null;
  for (const it of order.items || []) {
    for (const h of it.stageHistory || []) {
      if (!h || h.stageIndex < 6 || !h.enteredAt) continue;
      const t = new Date(h.enteredAt);
      if (!isNaN(t) && (!first || t < first)) first = t;
    }
  }
  if (!first) return null;
  const d = new Date(first.getFullYear(), first.getMonth(), first.getDate());
  return Math.max(0, Math.round((today - d) / DAY_MS));
}

export function orderBalance(o) {
  const value = Number(o.value);
  if (!Number.isFinite(value) || value <= 0) return 0;
  const pays = Array.isArray(o.payments) ? o.payments : [];
  const paid = pays.length ? pays.reduce((s, p) => s + (Number(p && p.amount) || 0), 0) : Number(o.advance) || 0;
  return Math.max(0, Math.round(value - paid));
}

/** Critical rows for one store's orders. Each row: { key, kind, tone, title, sub, chips, orderId } */
export function orderRows(orders, store, today = startOfToday()) {
  const rows = [];
  for (const o of orders) {
    if (!o || o.channel !== store || o.status === "archived" || !Array.isArray(o.items) || !o.items.length) continue;
    const chips = [];
    const late = daysOverdue(o, today);
    if (late > 0) chips.push({ text: `Late ${late}d`, tone: late >= VERY_LATE_DAYS ? "red" : "amber", days: late });
    for (const a of getOrderAttention(o)) {
      let worst = null;
      for (const it of o.items) {
        const atGate = (a.type === "vendor" && it.stageIndex === 0) || (a.type === "raw" && it.stageIndex === 2 && !it.rawPhotosApproved)
          || (a.type === "warehouse" && it.stageIndex === 7) || (a.type === "qcfail" && it.qcStatus === "fail" && it.stageIndex < 8) || (a.type === "problem" && isHeld(it)) || a.type === "atrisk";
        if (!atGate) continue;
        const d = a.type === "atrisk" ? null : a.type === "problem" ? daysSince(openProblems(it).map(f => f.date).sort()[0], today) : daysAtStage(it, o, today);
        if (d !== null && (worst === null || d > worst)) worst = d;
      }
      const label = ATTENTION_TYPES[a.type].chip;
      const tone = a.type === "qcfail" || a.type === "problem" || a.type === "atrisk" ? (worst !== null && worst >= GATE_RED ? "red" : "amber")
        : worst === null ? "gray" : worst >= GATE_RED ? "red" : worst >= GATE_AMBER ? "amber" : "gray";
      chips.push({ text: worst === null ? label : `${label} ${worst}d`, tone, days: worst || 0 });
    }
    if (orderStage(o) >= 6) {
      const bal = orderBalance(o);
      if (bal > 0) {
        const since = daysSinceDispatch(o, today);
        chips.push({ text: `Balance due ${inr(bal)}${since !== null ? ` · ${since}d` : ""}`, tone: since !== null && since >= BALANCE_RED ? "red" : "amber", days: since || 0 });
      }
    }
    // Only the tags that need a look: grey gate tags alone (just entered the gate) don't list the order.
    if (!chips.some(c => c.tone !== "gray")) continue;
    const tone = chips.reduce((t, c) => (RANK[c.tone] > RANK[t] ? c.tone : t), "gray");
    const due = latestDeliveryDate(o);
    rows.push({
      key: "o:" + (o._id || o.id), kind: "order", tone, orderId: o.id,
      title: `${o.id} · ${(o.customer && o.customer.name) || "No name"}`,
      sub: [o.salesperson, due ? `Delivery ${formatDeliveryDate(due)}` : ""].filter(Boolean).join(" · "),
      chips, weight: Math.max(...chips.map(c => c.days || 0)),
    });
  }
  return rows;
}

// Hours left in the local day (staff are in India, so local = IST).
function hoursLeftToday(now) {
  const end = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1);
  return Math.max(0, Math.ceil((end - now) / 3600000));
}

/** Critical rows for one store's open leads. */
export function leadRows(leads, store, now = new Date()) {
  const today = todayStr(now);
  const rows = [];
  for (const l of leads) {
    if (!l || l.store !== store) continue;
    const chips = [];
    const f = followUpState(l, today);
    if (f.bucket === "today") {
      if (f.overdueDays > 0) chips.push({ text: `Follow-up overdue ${f.overdueDays}d`, tone: f.overdueDays >= 3 ? "red" : "amber", days: f.overdueDays });
      else chips.push({ text: `Follow-up today · ${hoursLeftToday(now)}h left`, tone: "amber", days: 0 });
    }
    const value = Number(l.estimatedValue) || 0;
    if (value >= HIGH_VALUE && l.lastActivity) {
      const quiet = dayDiff(l.lastActivity, today);
      if (quiet >= QUIET_DAYS) chips.push({ text: `${lakh(value)} lead quiet ${quiet}d`, tone: quiet >= QUIET_RED ? "red" : "amber", days: quiet });
    }
    if (!chips.length) continue;
    const tone = chips.reduce((t, c) => (RANK[c.tone] > RANK[t] ? c.tone : t), "gray");
    rows.push({
      key: "l:" + l._id, kind: "lead", tone, dealId: l._id, canOpen: l.canOpen, phone: l.customerPhone,
      title: `${l.number ? l.number + " · " : ""}${l.customerName || "No name"}`,
      sub: [l.salesperson, l.stage, value ? lakh(value) : ""].filter(Boolean).join(" · "),
      chips, weight: Math.max(...chips.map(c => c.days || 0)) + (value >= HIGH_VALUE ? 0.5 : 0),
    });
  }
  return rows;
}

export const sortRows = rows => [...rows].sort((a, b) => RANK[b.tone] - RANK[a.tone] || b.weight - a.weight);

function Chip({ c }) {
  const t = TONE[c.tone] || TONE.gray;
  return (
    <span style={{ fontSize: 11, padding: "2px 8px", borderRadius: 6, background: t.bg, color: t.fg, border: `0.5px solid ${t.border}`, fontWeight: 500, whiteSpace: "nowrap", display: "inline-flex", alignItems: "center", gap: 3 }}>
      <i className="ti ti-clock" style={{ fontSize: 11 }} />{c.text}
    </span>
  );
}

function ItemRow({ row, onOrderClick, onOpenDeal }) {
  const open = row.kind === "order" ? () => onOrderClick(row.orderId) : row.canOpen ? () => onOpenDeal(row.dealId) : null;
  const edge = TONE[row.tone].fg;
  const Row = open ? Go : "div";
  const link = open ? { to: row.kind === "order" ? orderHref(row.orderId) : leadHref(row.dealId), onGo: open } : {};
  return (
    <Row {...link}
      style={{ display: "flex", gap: 10, alignItems: "flex-start", padding: "8px 10px", borderTop: "0.5px solid var(--color-border-tertiary)", cursor: open ? "pointer" : "default", borderLeft: `3px solid ${edge}` }}>
      <i className={`ti ${row.kind === "order" ? "ti-package" : "ti-user"}`} style={{ fontSize: 15, color: "var(--color-text-secondary)", marginTop: 2 }} />
      <div style={{ flex: 1, minWidth: 0 }}>
        <div style={{ fontSize: 13, fontWeight: 500, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{row.title}</div>
        {row.sub && <div style={{ fontSize: 11, color: "var(--color-text-secondary)", marginTop: 1 }}>{row.sub}</div>}
        <div style={{ display: "flex", gap: 5, flexWrap: "wrap", marginTop: 5 }}>
          {row.chips.map((c, i) => <Chip key={i} c={c} />)}
        </div>
      </div>
      {row.kind === "lead" && !row.canOpen && row.phone && (
        <a href={`tel:${row.phone}`} onClick={e => e.stopPropagation()} title="Call"
          style={{ fontSize: 12, color: "var(--color-text-info)", textDecoration: "none", whiteSpace: "nowrap", marginTop: 2 }}>
          <i className="ti ti-phone" /> Call
        </a>
      )}
    </Row>
  );
}

function ReportStrip({ store, report, error, onOpenReport }) {
  const [msg, setMsg] = useState("");
  if (error) return <div style={{ fontSize: 12, color: "#C0392B", padding: "10px 12px" }}>Today's report: {error}</div>;
  if (!report) return <div style={{ fontSize: 12, color: "var(--color-text-secondary)", padding: "10px 12px" }}>Loading today's report…</div>;
  const text = buildReportText(report);
  async function onCopy() {
    const ok = await copyText(text);
    setMsg(ok ? "Copied" : "Couldn't copy");
    setTimeout(() => setMsg(""), 2500);
  }
  const BTN = { fontSize: 12, padding: "5px 10px", borderRadius: 8, border: "0.5px solid var(--color-border-secondary)", background: "var(--color-background-primary)", color: "var(--color-text-primary)", cursor: "pointer", fontFamily: "inherit", display: "inline-flex", alignItems: "center", gap: 5, textDecoration: "none" };
  const Fig = ({ label, value }) => (
    <div style={{ minWidth: 0 }}>
      <div style={{ fontSize: 11, color: "var(--color-text-secondary)" }}>{label}</div>
      <div style={{ fontSize: 15, fontWeight: 500 }}>{value}</div>
    </div>
  );
  return (
    <div style={{ padding: "10px 12px", background: "var(--color-background-secondary)", borderTop: "0.5px solid var(--color-border-tertiary)" }}>
      <div style={{ fontSize: 12, fontWeight: 600, marginBottom: 6 }}>Today's report</div>
      <div style={{ display: "grid", gridTemplateColumns: "repeat(3, minmax(0,1fr))", gap: 8, marginBottom: 8 }}>
        <Fig label="Enquiries" value={report.enquiries.count} />
        <Fig label="Received" value={inr(report.payments.total)} />
        <Fig label={`Orders (${report.orders.count})`} value={inr(report.orders.total)} />
      </div>
      <div style={{ display: "flex", gap: 6, flexWrap: "wrap", alignItems: "center" }}>
        <button style={BTN} onClick={onCopy}><i className="ti ti-copy" /> Copy</button>
        <a style={BTN} href={`https://wa.me/?text=${encodeURIComponent(text)}`} target="_blank" rel="noopener noreferrer">
          <i className="ti ti-brand-whatsapp" /> WhatsApp
        </a>
        <button style={BTN} onClick={() => onOpenReport(store)}><i className="ti ti-list-details" /> Details</button>
        {msg && <span style={{ fontSize: 11, color: "#27500A" }}>{msg}</span>}
      </div>
    </div>
  );
}

function StoreCard({ store, orders, leads, report, reportError, onOrderClick, onOpenDeal, onOpenReport, now }) {
  const [showAll, setShowAll] = useState(false);
  const [collapsed, setCollapsed] = useSticky("mystores", "collapsed:" + store, false);
  const rows = sortRows([...orderRows(orders, store), ...leadRows(leads, store, now)]);
  const reds = rows.filter(r => r.tone === "red").length;
  const shown = showAll ? rows : rows.slice(0, SHOW_FIRST);
  return (
    <div style={{ background: "var(--color-background-primary)", border: `0.5px solid ${reds ? "#F09595" : "var(--color-border-tertiary)"}`, borderRadius: 12, overflow: "hidden", display: "flex", flexDirection: "column" }}>
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", padding: "10px 12px", gap: 8 }}>
        <button onClick={() => setCollapsed(c => !c)} aria-expanded={!collapsed} title={collapsed ? "Show this store" : "Hide this store"}
          style={{ fontSize: 14, fontWeight: 600, border: "none", background: "transparent", cursor: "pointer", fontFamily: "inherit", color: "inherit", padding: 0, display: "flex", alignItems: "center", gap: 6 }}>
          <i className={`ti ${collapsed ? "ti-chevron-right" : "ti-chevron-down"}`} style={{ fontSize: 14 }} />
          <i className="ti ti-building-store" />{channelLabel(store)}
        </button>
        <div style={{ fontSize: 12, color: rows.length ? (reds ? "#791F1F" : "#633806") : "#27500A", fontWeight: 500 }}>
          {rows.length ? `${rows.length} to look at${reds ? ` · ${reds} urgent` : ""}` : "All clear"}
        </div>
      </div>
      {!collapsed && rows.length === 0 && <div style={{ fontSize: 12, color: "var(--color-text-secondary)", padding: "0 12px 10px" }}>Nothing late, stuck or waiting on a follow-up.</div>}
      {!collapsed && shown.map(r => <ItemRow key={r.key} row={r} onOrderClick={onOrderClick} onOpenDeal={onOpenDeal} />)}
      {!collapsed && rows.length > SHOW_FIRST && (
        <button onClick={() => setShowAll(s => !s)}
          style={{ fontSize: 12, padding: "7px 12px", border: "none", borderTop: "0.5px solid var(--color-border-tertiary)", background: "transparent", color: "var(--color-text-info)", cursor: "pointer", fontFamily: "inherit", textAlign: "left" }}>
          {showAll ? "Show fewer" : `Show all ${rows.length}`}
        </button>
      )}
      {!collapsed && (
        <div style={{ marginTop: "auto" }}>
          <ReportStrip store={store} report={report} error={reportError} onOpenReport={onOpenReport} />
        </div>
      )}
    </div>
  );
}

export default function MyStoresPanel({ orders, role, onOrderClick, onOpenDeal, onOpenReport }) {
  const [data, setData] = useState(null); // { manages, available, leads }
  const [reports, setReports] = useState({});
  const [errors, setErrors] = useState({});
  const [now, setNow] = useState(() => new Date());
  // The whole panel can be folded away; an admin can also pick which stores to look at. Both are
  // remembered for this sign-in. Until they pick, the default is the stores they manage.
  const [open, setOpen] = useSticky("mystores", "open", true);
  const [picked, setPicked] = useSticky("mystores", "picked", null);

  const load = useCallback(async () => {
    try { setData(await api.fetchStoreLeads()); }
    catch (e) { setData({ manages: [], available: [], leads: [] }); }
  }, []);
  useEffect(() => { if (role !== "qc" && role !== "operations") load(); }, [role, load]);

  const available = (data && data.available) || [];
  const canSwitch = role === "admin" && available.length > 1;
  const stores = (() => {
    if (!data) return [];
    const base = Array.isArray(picked) ? picked.filter(s => available.includes(s)) : (data.manages || []).length ? data.manages : available;
    return available.filter(s => base.includes(s)); // keep the usual store order
  })();

  // Today's report for each store on show (loaded once per store, refreshed with the leads).
  const loadReports = useCallback(async (list, force) => {
    await Promise.all(list.map(async s => {
      try { const r = await api.fetchDailyReport(s); setReports(p => ({ ...p, [s]: r })); setErrors(p => ({ ...p, [s]: "" })); }
      catch (e) { setErrors(p => ({ ...p, [s]: (e && e.message) || "Couldn't load" })); }
    }));
  }, []);
  const key = stores.join("|");
  useEffect(() => {
    if (!open) return;
    const missing = stores.filter(s => !reports[s]);
    if (missing.length) loadReports(missing);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, open]);

  // The timers tick: re-render every minute, reload everything every 10 minutes.
  useEffect(() => {
    const t = setInterval(() => setNow(new Date()), 60000);
    const r = setInterval(() => { load(); loadReports(stores); }, 600000);
    return () => { clearInterval(t); clearInterval(r); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [load, loadReports, key]);

  if (role === "qc" || role === "operations" || !data || !available.length) return null;
  const toggleStore = s => setPicked(stores.includes(s) ? stores.filter(x => x !== s) : [...stores, s]);
  const CHIPB = on => ({ fontSize: 12, padding: "4px 11px", borderRadius: 14, cursor: "pointer", fontFamily: "inherit",
    border: on ? "0.5px solid #185FA5" : "0.5px solid var(--color-border-secondary)",
    background: on ? "#E6F1FB" : "var(--color-background-primary)", color: on ? "#0C447C" : "var(--color-text-primary)", fontWeight: on ? 500 : 400 });
  return (
    <div style={{ marginBottom: 16 }}>
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 8, gap: "6px 10px", flexWrap: "wrap" }}>
        <button onClick={() => setOpen(o => !o)} aria-expanded={open} title={open ? "Hide My stores" : "Show My stores"}
          style={{ fontSize: 15, fontWeight: 600, border: "none", background: "transparent", cursor: "pointer", fontFamily: "inherit", color: "inherit", padding: 0, display: "flex", alignItems: "center", gap: 6 }}>
          <i className={`ti ${open ? "ti-chevron-down" : "ti-chevron-right"}`} style={{ fontSize: 15 }} />My stores
          {!open && <span style={{ fontSize: 12, fontWeight: 400, color: "var(--color-text-secondary)" }}>· {stores.map(channelLabel).join(", ") || "none picked"}</span>}
        </button>
        {open && canSwitch && (
          <div style={{ display: "flex", gap: 6, flexWrap: "wrap", alignItems: "center" }}>
            {available.map(s => <button key={s} style={CHIPB(stores.includes(s))} onClick={() => toggleStore(s)}>{channelLabel(s)}</button>)}
            <button style={{ ...CHIPB(false), border: "none", background: "transparent", color: "var(--color-text-info)" }} onClick={() => setPicked(available)}>All</button>
            {(data.manages || []).length > 0 && <button style={{ ...CHIPB(false), border: "none", background: "transparent", color: "var(--color-text-info)" }} onClick={() => setPicked(null)}>Mine</button>}
          </div>
        )}
      </div>
      {open && (
        <>
          <div style={{ fontSize: 11, color: "var(--color-text-secondary)", marginBottom: 8 }}>Late orders, stuck items, unpaid balances, follow-ups and quiet leads from {lakh(HIGH_VALUE)}</div>
          {stores.length === 0 && <div style={{ fontSize: 12, color: "var(--color-text-secondary)" }}>Pick a store above.</div>}
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(320px, 1fr))", gap: 12 }}>
            {stores.map(s => (
              <StoreCard key={s} store={s} orders={orders} leads={data.leads || []} report={reports[s]} reportError={errors[s]}
                onOrderClick={onOrderClick} onOpenDeal={onOpenDeal} onOpenReport={onOpenReport} now={now} />
            ))}
          </div>
        </>
      )}
    </div>
  );
}
