import { useState, useEffect, useCallback, useMemo } from "react";
import * as api from "./api";
import PersonOrders from "./PersonOrders";
import { Drill, DetailPanel } from "./DetailPanel";
import { useSticky } from "./sticky";
import { leadHref, orderHref } from "./links";

const inr = n => "₹" + Math.round(Number(n) || 0).toLocaleString("en-IN");
// ₹1,20,000 -> ₹1.2L, ₹2,50,00,000 -> ₹2.5Cr
function short(n) {
  const v = Number(n) || 0;
  if (v >= 10000000) return "₹" + parseFloat((v / 10000000).toFixed(2)) + "Cr";
  if (v >= 100000) return "₹" + parseFloat((v / 100000).toFixed(2)) + "L";
  return inr(v);
}
const plural = (n, one, many) => (n === 1 ? one : many);
// Which columns a figure's rows use (matches the `kind` the server sends back).
function kindGuess(metric) {
  if (["revenue", "delivered", "inProgress", "unmatched"].includes(metric)) return "orders";
  if (["level", "interest", "walkInsNotAdded"].includes(metric)) return "visits";
  if (metric === "enquiries") return "enquiries";
  if (metric === "commission") return "commission";
  return "deals";
}
const NOTES = {
  revenue: "Every channel, Wholesale included. Archived orders that were never delivered are left out. Values include GST. Click an order to open it.",
  delivered: "Orders where every item has been delivered. Click an order to open it.",
  inProgress: "Orders with at least one item not delivered yet. Click an order to open it.",
  enquiries: "Showroom walk-ins plus deals added straight into Leads (website and others).",
  commission: "Commission on delivered orders, less what has been paid. Click a person to see their orders.",
  unmatched: "This salesperson name doesn't match any user, so these orders earn no one commission. Fix the salesperson on the order.",
  lostReason: "Deals marked Lost this month, whenever they were added.",
};
const CARD = { background: "var(--color-background-primary)", border: "0.5px solid var(--color-border-tertiary)", borderRadius: 12, padding: 16 };
const MUTED = { color: "var(--color-text-secondary)" };
const H = { fontSize: 14, fontWeight: 600, marginBottom: 10 };

function shiftMonth(month, delta) {
  const [y, m] = month.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1 + delta, 1)).toISOString().slice(0, 7);
}
function monthLabel(month) {
  const [y, m] = month.split("-").map(Number);
  return new Date(y, m - 1, 1).toLocaleDateString("en-IN", { month: "long", year: "numeric" });
}

function Tile({ label, value, sub, subColor, onClick }) {
  return (
    <Drill block onClick={onClick} label={`Show what makes up ${label.toLowerCase()}`} style={{ ...CARD, padding: "12px 14px", minWidth: 0 }}>
      <div style={{ fontSize: 12, ...MUTED }}>{label}</div>
      <div style={{ fontSize: 22, fontWeight: 500, marginTop: 3 }}>{value}{onClick && <i className="ti ti-chevron-right drill-chev" aria-hidden="true" />}</div>
      {sub && <div style={{ fontSize: 12, marginTop: 3, color: subColor || "var(--color-text-secondary)" }}>{sub}</div>}
    </Drill>
  );
}

// ── what each figure opens ──
// Figures for "this month" open a panel listing the rows behind them (there's no list
// elsewhere filtered by month). Figures about right now (open deals, going cold) open Leads
// with the matching filter instead.
const fmtDate = d => (d ? new Date(d).toLocaleDateString("en-IN", { day: "numeric", month: "short" }) : "—");
const COLUMNS = {
  orders: [
    { key: "id", label: "Order" }, { key: "customer", label: "Customer" }, { key: "channel", label: "Channel", wide: true },
    { key: "date", label: "Date", render: r => fmtDate(r.date) }, { key: "status", label: "Status", wide: true },
    { key: "value", label: "Value", money: true, sum: true },
  ],
  deals: [
    { key: "customer", label: "Customer" }, { key: "salesperson", label: "Salesperson" }, { key: "stage", label: "Stage", render: r => r.stage + (r.lostReason ? ` (${r.lostReason})` : "") },
    { key: "source", label: "Source", wide: true }, { key: "created", label: "Added", render: r => fmtDate(r.created), wide: true },
    { key: "value", label: "Est. value", money: true, sum: true },
  ],
  visits: [
    { key: "date", label: "Date", render: r => fmtDate(r.date) }, { key: "channel", label: "Store" }, { key: "salesperson", label: "Logged by", wide: true },
    { key: "customer", label: "Visitor" }, { key: "level", label: "Level" }, { key: "interests", label: "Looked at", wide: true }, { key: "inPipeline", label: "In Leads" },
  ],
  enquiries: [
    { key: "date", label: "Date", render: r => fmtDate(r.date) }, { key: "kind", label: "Type" }, { key: "channel", label: "Channel", wide: true },
    { key: "salesperson", label: "Salesperson" }, { key: "customer", label: "Customer" }, { key: "inPipeline", label: "In Leads" },
  ],
  commission: [
    { key: "name", label: "Salesperson" }, { key: "earned", label: "Earned", money: true, sum: true },
    { key: "paid", label: "Paid", money: true, sum: true }, { key: "unpaid", label: "Unpaid", money: true, sum: true },
  ],
};
const UNITS = { orders: ["order", "orders"], deals: ["deal", "deals"], visits: ["visit", "visits"], enquiries: ["enquiry", "enquiries"], commission: ["person", "people"] };

function Bar({ pct, color = "#639922" }) {
  return (
    <div style={{ height: 8, borderRadius: 4, background: "var(--color-background-secondary)", overflow: "hidden" }}>
      <div style={{ width: `${Math.max(0, Math.min(100, pct))}%`, height: "100%", background: color }} />
    </div>
  );
}

const CHEV = <i className="ti ti-chevron-right drill-chev" aria-hidden="true" />;

function Row({ left, right, sub, onClick, label }) {
  const click = onClick ? { role: "button", tabIndex: 0, className: "drill drill-block", "aria-label": label, onClick, onKeyDown: e => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); onClick(); } } } : {};
  return (
    <div {...click} style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", gap: 10, padding: "7px 0", borderTop: "0.5px solid var(--color-border-tertiary)", fontSize: 13, cursor: onClick ? "pointer" : "default" }}>
      <span style={{ minWidth: 0 }}>{left}{sub && <span style={{ fontSize: 12, ...MUTED }}> {sub}</span>}</span>
      <span style={{ fontWeight: 500, whiteSpace: "nowrap" }}>{right}</span>
    </div>
  );
}

function Revenue({ r, drill }) {
  const max = Math.max(1, ...r.channels.map(c => c.value));
  return (
    <div style={CARD}>
      <div style={H}>Revenue by channel</div>
      {r.channels.length === 0 && <div style={{ fontSize: 13, ...MUTED }}>No orders this month.</div>}
      {r.channels.map(c => {
        const delta = c.prev > 0 ? Math.round(((c.value - c.prev) / c.prev) * 100) : null;
        return (
          <div key={c.channel} style={{ marginBottom: 12 }}>
            <Drill block onClick={() => drill("revenue", c.channel, `${c.channel === "Wholesale" ? "Wholesale (B2B)" : c.channel} revenue`)} label={`Show ${c.channel} orders`} style={{ padding: "2px 0" }}>
              <div style={{ display: "flex", justifyContent: "space-between", fontSize: 13, marginBottom: 4 }}>
                <span>{c.channel === "Wholesale" ? "Wholesale (B2B)" : c.channel} <span style={{ fontSize: 12, ...MUTED }}>{c.orders} {plural(c.orders, "order", "orders")}</span></span>
                <span><span style={{ fontWeight: 500 }}>{short(c.value)}</span> <span style={{ fontSize: 12, ...MUTED }}>{c.share !== null ? `${c.share}%` : ""}{delta !== null ? ` · ${delta >= 0 ? "+" : ""}${delta}% vs last month` : ""}</span><i className="ti ti-chevron-right drill-chev" aria-hidden="true" /></span>
              </div>
              <Bar pct={(c.value / max) * 100} color={c.channel === "Wholesale" ? "#B5B2F0" : "#639922"} />
            </Drill>
          </div>
        );
      })}
      {r.total > 0 && (
        <div style={{ fontSize: 12, ...MUTED, marginTop: 4 }}>
          <Drill onClick={() => drill("delivered", "", "Delivered orders")} label="Show delivered orders">{short(r.delivered)} delivered</Drill>,{" "}
          <Drill onClick={() => drill("inProgress", "", "Orders still in progress")} label="Show orders still in progress">{short(r.inProgress)} still in progress</Drill>. Order values include GST.
        </div>
      )}
    </div>
  );
}

function Funnel({ e, drill }) {
  const f = e.funnel;
  const steps = [
    { label: "Enquiries", n: f.enquiries, hint: `${e.walkIns} walk-in, ${e.direct} website and other`, metric: "enquiries", title: "Enquiries this month" },
    { label: "In the pipeline", n: f.inPipeline, metric: "pipeline", title: "Deals added this month" },
    { label: "Reached negotiation", n: f.negotiationPlus, metric: "negotiationPlus", title: "Deals that reached negotiation" },
    { label: "Won", n: f.won, metric: "won", title: "Deals won (added this month)" },
  ];
  const top = Math.max(1, f.enquiries, f.inPipeline);
  return (
    <div style={CARD}>
      <div style={H}>Enquiries this month</div>
      {f.enquiries === 0 && f.inPipeline === 0 && <div style={{ fontSize: 13, ...MUTED }}>No visits or enquiries logged this month.</div>}
      {(f.enquiries > 0 || f.inPipeline > 0) && steps.map((s, i) => {
        const prevN = i === 0 ? null : steps[i - 1].n;
        const conv = prevN ? Math.round((s.n / prevN) * 100) : null;
        return (
          <Drill block key={s.label} onClick={() => drill(s.metric, "", s.title)} label={`Show ${s.label.toLowerCase()}`} style={{ marginBottom: 10, padding: "2px 0" }}>
            <div style={{ display: "flex", justifyContent: "space-between", fontSize: 13, marginBottom: 4 }}>
              <span>{s.label}{s.hint && <span style={{ fontSize: 12, ...MUTED }}> ({s.hint})</span>}</span>
              <span><span style={{ fontWeight: 500 }}>{s.n}</span>{conv !== null && <span style={{ fontSize: 12, ...MUTED }}> · {conv}% of previous step</span>}<i className="ti ti-chevron-right drill-chev" aria-hidden="true" /></span>
            </div>
            <Bar pct={(s.n / top) * 100} color={i === 3 ? "#27500A" : "#85B7EB"} />
          </Drill>
        );
      })}
      {(f.enquiries > 0 || f.inPipeline > 0) && (
        <div style={{ fontSize: 12, ...MUTED }}>
          Counts what started this month. Deals still open haven't won yet, so recent months look low.
          {f.lost > 0 && <> <Drill onClick={() => drill("lostStarted", "", "Deals lost (added this month)")} label="Show lost deals">{f.lost} {plural(f.lost, "deal", "deals")} lost</Drill>.</>}
          {e.walkInsNotAdded > 0 && <> <Drill onClick={() => drill("walkInsNotAdded", "", "Walk-ins not added to Leads")} label="Show walk-ins not added to Leads">{e.walkInsNotAdded} walk-in {plural(e.walkInsNotAdded, "visit was", "visits were")} never added to the pipeline</Drill>.</>}
        </div>
      )}
    </div>
  );
}

function SourcesAndPeople({ e, drill }) {
  const rate = (w, d) => (d > 0 ? `${Math.round((w / d) * 100)}%` : "–");
  return (
    <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(260px, 1fr))", gap: 12 }}>
      <div style={CARD}>
        <div style={H}>Where deals come from</div>
        {e.bySource.length === 0 && <div style={{ fontSize: 13, ...MUTED }}>No deals started this month.</div>}
        {e.bySource.map(s => <Row key={s.source} left={s.source} sub={`${s.deals} ${plural(s.deals, "deal", "deals")}`} right={<>{s.won} won · {rate(s.won, s.deals)}{CHEV}</>} onClick={() => drill("source", s.source, `Deals from ${s.source}`)} label={`Show deals from ${s.source}`} />)}
      </div>
      <div style={CARD}>
        <div style={H}>Deals by salesperson</div>
        {e.byPerson.length === 0 && <div style={{ fontSize: 13, ...MUTED }}>No deals started this month.</div>}
        {e.byPerson.map(p => <Row key={p.key || p.name} left={p.name || "Unassigned"} sub={`${p.deals} ${plural(p.deals, "deal", "deals")}`} right={<>{p.won} won · {rate(p.won, p.deals)}{CHEV}</>} onClick={() => drill("person", p.key, `${p.name || "Unassigned"}: deals added`)} label={`Show ${p.name || "unassigned"} deals`} />)}
      </div>
    </div>
  );
}

function Showroom({ e, drill }) {
  const L = e.levels;
  if (e.walkIns === 0 && e.lostReasons.length === 0) return null;
  return (
    <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(260px, 1fr))", gap: 12 }}>
      {e.walkIns > 0 && (
        <div style={CARD}>
          <div style={H}>Showroom visitors</div>
          {["Hot", "Interested", "Browsing"].map(l => <Row key={l} left={l} right={<>{L[l]}{CHEV}</>} onClick={() => drill("level", l, `${l} walk-ins`)} label={`Show ${l} walk-ins`} />)}
          {e.topInterests.length > 0 && <div style={{ fontSize: 12, ...MUTED, marginTop: 8 }}>Most asked about: {e.topInterests.map((i, n) => <span key={i.name}>{n > 0 ? ", " : ""}<Drill onClick={() => drill("interest", i.name, `Walk-ins who looked at ${i.name}`)} label={`Show walk-ins who looked at ${i.name}`}>{i.name} ({i.count})</Drill></span>)}</div>}
        </div>
      )}
      {e.lostReasons.length > 0 && (
        <div style={CARD}>
          <div style={H}>Why deals were lost this month</div>
          {e.lostReasons.map(l => <Row key={l.reason} left={l.reason} right={<>{l.count}{CHEV}</>} onClick={() => drill("lostReason", l.reason, `Lost: ${l.reason}`)} label={`Show deals lost for ${l.reason}`} />)}
        </div>
      )}
    </div>
  );
}

function Team({ c, onOpenPerson }) {
  return (
    <div style={CARD}>
      <div style={H}>Team and commission</div>
      {c.people.length === 0 && <div style={{ fontSize: 13, ...MUTED }}>No orders counted toward commission.</div>}
      {c.people.map(p => <Row key={p.key} left={p.name} sub={`${short(p.sales)} sold · ${p.rate}% slab`} right={<>{inr(p.commission)} <i className="ti ti-chevron-right" style={{ fontSize: 13, color: "var(--color-text-secondary)", verticalAlign: -2 }} aria-hidden="true" /></>} onClick={() => onOpenPerson(p)} label={`Review ${p.name}'s orders`} />)}
      {c.people.length > 0 && (
        <div style={{ fontSize: 12, ...MUTED, marginTop: 8 }}>
          {inr(c.earned)} earned on delivered orders, {inr(c.pending)} waiting on delivery, {inr(c.paid)} paid.
        </div>
      )}
    </div>
  );
}

export default function Overview({ onOpenPayouts, onOpenPipeline, onOpenLeads, onOpenDeal, onOrderClick }) {
  // Kept across leaving the page, so Back from an order lands on the same month and panel.
  const [month, setMonth] = useSticky("business", "month", null); // null = this month
  const [drillSpec, setDrillSpec] = useSticky("business", "drill", null); // { month, metric, key, title }
  const [data, setData] = useState(null);
  const [err, setErr] = useState("");
  const [loading, setLoading] = useState(true);
  const [reviewing, setReviewing] = useState(null);

  const load = useCallback(() => {
    let live = true;
    setLoading(true); setErr("");
    api.fetchOverview(month)
      .then(d => { if (live) setData(d); })
      .catch(e => { if (live) setErr((e && e.message) || "Couldn't load the overview."); })
      .finally(() => { if (live) setLoading(false); });
    return () => { live = false; };
  }, [month]);
  useEffect(() => load(), [load]);

  const shown = data ? data.month : null;
  const isCurrent = data && !data.closed;
  const rev = data && data.revenue;
  const a = data && data.attention;

  const drill = (metric, key, title, forMonth) => shown && setDrillSpec({ month: forMonth || shown, metric, key: key || "", title });
  const closeDrill = useCallback(() => setDrillSpec(null), [setDrillSpec]);
  const panel = useMemo(() => {
    if (!drillSpec) return null;
    const { month: m, metric, key, title } = drillSpec;
    const load = () => api.fetchOverviewDetail(m, metric, key).then(d => ({ rows: d.rows }));
    return { m, metric, title, load };
  }, [drillSpec]);
  const kind = panel ? kindGuess(panel.metric) : null;
  function onRow(r) {
    if (kind === "orders") return onOrderClick && onOrderClick(r.id);
    if (kind === "commission") return setReviewing({ key: r.personKey, name: r.name, month: panel.m });
    if (r.dealId && onOpenDeal) return onOpenDeal(r.dealId);
  }
  const rowHref = r => (kind === "orders" ? orderHref(r.id) : kind !== "commission" && r.dealId ? leadHref(r.dealId) : null);
  const leads = f => onOpenLeads ? onOpenLeads(f) : onOpenPipeline && onOpenPipeline();

  return (
    <div style={{ maxWidth: 860, margin: "0 auto", display: "flex", flexDirection: "column", gap: 12 }}>
      <div style={{ display: "flex", alignItems: "center", gap: 4 }}>
        <button onClick={() => shown && setMonth(shiftMonth(shown, -1))} disabled={!shown} aria-label="Previous month" style={{ background: "none", border: "none", cursor: "pointer", fontSize: 18, color: "var(--color-text-secondary)", padding: 6 }}><i className="ti ti-chevron-left" /></button>
        <span style={{ fontSize: 16, fontWeight: 500, minWidth: 150, textAlign: "center" }}>{shown ? monthLabel(shown) : "…"}</span>
        <button onClick={() => shown && setMonth(shiftMonth(shown, 1))} disabled={!shown || isCurrent} aria-label="Next month" style={{ background: "none", border: "none", cursor: !shown || isCurrent ? "default" : "pointer", fontSize: 18, color: "var(--color-text-secondary)", padding: 6, opacity: !shown || isCurrent ? 0.3 : 1 }}><i className="ti ti-chevron-right" /></button>
        <span style={{ fontSize: 12, ...MUTED, marginLeft: 8 }}>Sales overview{isCurrent ? ", month so far" : ""}</span>
      </div>

      {err && (
        <div role="alert" style={{ fontSize: 13, color: "#C0392B", background: "#FCEBEB", padding: "9px 12px", borderRadius: 8, border: "0.5px solid #f09595", display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8 }}>
          <span><i className="ti ti-alert-circle" style={{ marginRight: 6 }} />{err}</span>
          <button onClick={() => load()} style={{ fontSize: 12, padding: "4px 10px", borderRadius: 6, border: "0.5px solid #f09595", background: "white", color: "#791F1F", cursor: "pointer", fontFamily: "inherit" }}>Retry</button>
        </div>
      )}
      {loading && !data && !err && <div style={{ fontSize: 13, ...MUTED, padding: "24px 0", textAlign: "center" }}>Loading overview…</div>}

      {data && (
        <div style={{ display: "flex", flexDirection: "column", gap: 12, opacity: loading ? 0.6 : 1 }}>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(170px, 1fr))", gap: 10 }}>
            <Tile label="Revenue" value={short(rev.total)} onClick={() => drill("revenue", "", "Revenue: every order this month")}
              sub={rev.change === null ? (rev.prevTotal === 0 ? "No orders last month" : "") : `${rev.change >= 0 ? "▲" : "▼"} ${Math.abs(rev.change)}% vs last month (${short(rev.prevTotal)})`}
              subColor={rev.change === null ? undefined : rev.change >= 0 ? "#27500A" : "#791F1F"} />
            <Tile label="Orders" value={rev.orders} sub={rev.orders ? `${short(rev.average)} average` : ""} onClick={() => drill("revenue", "", "Orders this month")} />
            <Tile label="Enquiries" value={data.enquiries.total} sub={`${data.enquiries.walkIns} walk-in, ${data.enquiries.direct} other`} onClick={() => drill("enquiries", "", "Enquiries this month")} />
            <Tile label="Commission unpaid" value={short(data.commission.unpaid)} sub={`${short(data.commission.earned)} earned, ${short(data.commission.paid)} paid`} onClick={() => drill("commission", "", "Commission earned and paid")} />
          </div>

          {(a.goingCold.count > 0 || data.commission.prevUnpaid > 0 || data.unmatched.length > 0) && (
            <div style={{ ...CARD, display: "flex", flexDirection: "column", gap: 8, fontSize: 13 }}>
              <div style={{ ...H, marginBottom: 2 }}>Needs attention</div>
              {a.goingCold.count > 0 && (
                <div><i className="ti ti-clock-exclamation" style={{ fontSize: 15, verticalAlign: -3, marginRight: 6, color: "#633806" }} aria-hidden="true" />
                  {a.goingCold.count} open {plural(a.goingCold.count, "deal", "deals")} ({short(a.goingCold.value)}) with no contact in {a.goingCold.days}+ days.
                  <button onClick={() => leads({ view: "table", fQuick: "cold" })} style={{ marginLeft: 8, background: "none", border: "none", color: "var(--color-text-info)", cursor: "pointer", fontSize: 13, fontFamily: "inherit", padding: 0 }}>Show them in Leads</button></div>
              )}
              {data.commission.prevUnpaid > 0 && (
                <div><i className="ti ti-cash" style={{ fontSize: 15, verticalAlign: -3, marginRight: 6, color: "#633806" }} aria-hidden="true" />
                  <Drill onClick={() => drill("commission", "", `Commission earned and paid, ${monthLabel(data.prev)}`, data.prev)} label={`Show ${monthLabel(data.prev)} commission by person`}>{short(data.commission.prevUnpaid)} of {monthLabel(data.prev)} commission</Drill> is earned but not paid.
                  {onOpenPayouts && <button onClick={onOpenPayouts} style={{ marginLeft: 8, background: "none", border: "none", color: "var(--color-text-info)", cursor: "pointer", fontSize: 13, fontFamily: "inherit", padding: 0 }}>Open payouts</button>}</div>
              )}
              {data.unmatched.length > 0 && (
                <div><i className="ti ti-alert-triangle" style={{ fontSize: 15, verticalAlign: -3, marginRight: 6, color: "#633806" }} aria-hidden="true" />
                  {data.unmatched.map((u, i) => <span key={u.name}>{i > 0 ? ", " : ""}<Drill onClick={() => drill("unmatched", u.name, `Orders under "${u.name}"`)} label={`Show orders under ${u.name}`}>"{u.name}" ({u.orders} {plural(u.orders, "order", "orders")})</Drill></span>)} {plural(data.unmatched.length, "isn't", "aren't")} a user, so no one earns commission on {plural(data.unmatched.reduce((s, u) => s + u.orders, 0), "it", "them")}.</div>
              )}
            </div>
          )}

          <Revenue r={rev} drill={drill} />
          <Team c={data.commission} onOpenPerson={setReviewing} />
          <Funnel e={data.enquiries} drill={drill} />
          <SourcesAndPeople e={data.enquiries} drill={drill} />
          <Showroom e={data.enquiries} drill={drill} />

          <div style={{ fontSize: 11, ...MUTED }}>
            Open pipeline: <Drill onClick={() => leads({ view: "table" })} label="Show open deals in Leads">{a.openDeals} {plural(a.openDeals, "deal", "deals")}, {short(a.openValue)} estimated</Drill>, of which{" "}
            <Drill onClick={() => leads({ view: "table", fStage: "Negotiation" })} label="Show deals in negotiation in Leads">{short(a.negotiationValue)} in negotiation</Drill>.
          </div>
        </div>
      )}
      {panel && kind && (
        <DetailPanel key={JSON.stringify(drillSpec)} title={panel.title} subtitle={monthLabel(panel.m)}
          columns={COLUMNS[kind]} unit={UNITS[kind]} load={panel.load} onRowClick={onRow} rowHref={rowHref} onClose={closeDrill}
          note={NOTES[panel.metric]} empty="Nothing behind this figure." />
      )}
      {reviewing && data && <PersonOrders month={reviewing.month || data.month} person={reviewing} onClose={() => setReviewing(null)} onChanged={() => load()} />}
    </div>
  );
}
