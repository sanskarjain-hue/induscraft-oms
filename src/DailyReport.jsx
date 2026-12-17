import { useState, useEffect, useCallback } from "react";
import * as api from "./api";

// Daily report: today's (IST) enquiries, payments and booked orders for one store channel, as
// WhatsApp-ready text. The server decides which channels this person may pick (a sales user only
// gets their own stores) and sends that list back as allowedChannels.

const inr = n => "₹" + Math.round(Number(n) || 0).toLocaleString("en-IN");
const CARD = { background: "var(--color-background-primary)", border: "0.5px solid var(--color-border-tertiary)", borderRadius: 12 };
const MUTED = { color: "var(--color-text-secondary)" };
const BTN = { fontSize: 13, padding: "8px 16px", borderRadius: 8, border: "0.5px solid var(--color-border-secondary)", background: "var(--color-background-primary)", color: "var(--color-text-primary)", cursor: "pointer", fontFamily: "inherit", display: "inline-flex", alignItems: "center", gap: 6 };
const CHIP = active => ({ fontSize: 12, padding: "5px 12px", borderRadius: 16, cursor: "pointer", fontFamily: "inherit",
  border: active ? "0.5px solid #185FA5" : "0.5px solid var(--color-border-secondary)",
  background: active ? "#E6F1FB" : "var(--color-background-primary)", color: active ? "#0C447C" : "var(--color-text-primary)", fontWeight: active ? 500 : 400 });

// "2026-12-08" -> "Tue, 8 Dec 2026" (the server's IST date, read as a calendar day)
function dayLabel(ymd) {
  const [y, m, d] = String(ymd).split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d)).toLocaleDateString("en-IN", { weekday: "short", day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
}
const istTime = t => new Date(t).toLocaleTimeString("en-IN", { hour: "numeric", minute: "2-digit", hour12: true, timeZone: "Asia/Kolkata" });

function storeLabel(r) {
  if (r.channel !== "all") return r.channel;
  if (r.channels.length === 1) return r.channels[0];
  return r.channels.length === r.allowedChannels.length && r.channels.length > 2 ? "All stores" : r.channels.join(" + ");
}

// One enquiry as a plain line: "BL-E-0012 · Anita Sharma – 3-seater sofa (Walk-in)". No salesperson:
// the report is per store, not per person.
// Leads saved before enquiry numbers existed have none and start with the name.
// What they asked about is cut to 40 characters; the store is added only when the report covers several.
const clip = (t, n) => (t.length > n ? t.slice(0, n - 1).trimEnd() + "…" : t);
export function enquiryLine(d, multi) {
  const what = String(d.enquiry || "").replace(/\s+/g, " ").trim();
  const extra = [multi && !d.number ? d.channel : "", d.source].filter(Boolean).join(", "); // the number already says the store
  return `${d.number ? d.number + " · " : ""}${d.customerName}${what ? ` – ${clip(what, 40)}` : ""}${extra ? ` (${extra})` : ""}`;
}

/** The WhatsApp text. *bold* is WhatsApp's own markup. */
export function buildReportText(r) {
  const multi = r.channels.length > 1;
  const lines = [];
  lines.push(`*Daily Report – ${storeLabel(r)}*`);
  lines.push(`${dayLabel(r.date)} (as of ${istTime(r.generatedAt)})`);

  lines.push("", `*Enquiries: ${r.enquiries.count}*`);
  if (r.enquiries.count === 0) lines.push("None today");
  r.enquiries.list.forEach((d, i) => lines.push(`${i + 1}. ${enquiryLine(d, multi)}`));

  if (r.walkIns) lines.push("", ...walkInLines(r));

  lines.push("", `*Payments received: ${inr(r.payments.total)}*`);
  if (r.payments.count === 0) lines.push("None today");
  r.payments.list.forEach((p, i) => lines.push(`${i + 1}. ${p.orderId} · ${p.customerName} · ${inr(p.amount)}${p.mode ? ` (${p.mode})` : ""}`));

  lines.push("", `*Orders booked: ${r.orders.count} · ${inr(r.orders.total)}*`);
  if (r.orders.count === 0) lines.push("None today");
  r.orders.list.forEach((o, i) => lines.push(`${i + 1}. ${o.id} · ${o.customerName} · ${inr(o.value)}`));

  return lines.join("\n");
}

// "*Walk-ins: 6*" then "4 gave a phone number · 2 added to leads", and one line per store when the
// report covers several. Only showroom walk-ins (Walk-ins page) count.
const walkInSummary = w => `${w.withPhone} gave a phone number · ${w.toLeads} added to leads`;
export function walkInLines(r) {
  const w = r.walkIns;
  const lines = [`*Walk-ins: ${w.count}*`];
  if (w.count === 0) { lines.push("None today"); return lines; }
  lines.push(walkInSummary(w));
  if (r.channels.length > 1) for (const c of w.byChannel || []) lines.push(`${c.channel}: ${c.count} · ${walkInSummary(c)}`);
  return lines;
}

export async function copyText(text) {
  try {
    if (navigator.clipboard && window.isSecureContext) { await navigator.clipboard.writeText(text); return true; }
  } catch (e) { /* fall through to the old way */ }
  const ta = document.createElement("textarea");
  ta.value = text; ta.setAttribute("readonly", ""); ta.style.position = "fixed"; ta.style.opacity = "0";
  document.body.appendChild(ta); ta.select();
  let ok = false;
  try { ok = document.execCommand("copy"); } catch (e) { ok = false; }
  document.body.removeChild(ta);
  return ok;
}

function Section({ title, figure, children }) {
  return (
    <div style={{ ...CARD, padding: "12px 14px" }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", marginBottom: 8, gap: 8 }}>
        <div style={{ fontSize: 13, fontWeight: 500 }}>{title}</div>
        <div style={{ fontSize: 16, fontWeight: 500 }}>{figure}</div>
      </div>
      {children}
    </div>
  );
}
const Row = ({ left, right }) => (
  <div style={{ display: "flex", justifyContent: "space-between", gap: 8, fontSize: 12, padding: "5px 0", borderTop: "0.5px solid var(--color-border-tertiary)" }}>
    <span style={{ minWidth: 0 }}>{left}</span><span style={{ whiteSpace: "nowrap", fontWeight: 500 }}>{right}</span>
  </div>
);
const Empty = () => <div style={{ fontSize: 12, ...MUTED }}>None today</div>;

export default function DailyReport({ onOrderClick, initialChannel = "all" }) {
  const [channel, setChannel] = useState(initialChannel || "all");
  const [report, setReport] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [copied, setCopied] = useState("");

  const load = useCallback(async ch => {
    setLoading(true); setError("");
    try { setReport(await api.fetchDailyReport(ch)); }
    catch (e) { setError((e && e.message) || "Couldn't load the report."); }
    finally { setLoading(false); }
  }, []);

  useEffect(() => { load(channel); }, [channel, load]);

  const allowed = report ? report.allowedChannels : [];
  const text = report ? buildReportText(report) : "";
  const multi = report && report.channels.length > 1;

  async function onCopy() {
    const ok = await copyText(text);
    setCopied(ok ? "Copied. Paste it into WhatsApp." : "Couldn't copy. Select the text below and copy it.");
    setTimeout(() => setCopied(""), 3000);
  }

  return (
    <div style={{ maxWidth: 760, margin: "0 auto", padding: "20px 16px 40px" }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 10, marginBottom: 14 }}>
        <div>
          <div style={{ fontSize: 18, fontWeight: 500 }}>Daily report</div>
          <div style={{ fontSize: 12, ...MUTED }}>Today so far (IST): new enquiries, walk-ins, payments logged and orders booked.</div>
        </div>
        <button style={BTN} onClick={() => load(channel)} disabled={loading}>
          <i className="ti ti-refresh" style={{ fontSize: 14 }} /> {loading ? "Loading…" : "Refresh"}
        </button>
      </div>

      {allowed.length > 1 && (
        <div style={{ display: "flex", gap: 6, flexWrap: "wrap", marginBottom: 14 }} role="group" aria-label="Store">
          <button style={CHIP(channel === "all")} onClick={() => setChannel("all")}>All</button>
          {allowed.map(c => <button key={c} style={CHIP(channel === c)} onClick={() => setChannel(c)}>{c}</button>)}
        </div>
      )}

      {error && <div style={{ ...CARD, padding: 14, color: "#A32D2D", fontSize: 13, marginBottom: 14 }}>{error}</div>}

      {report && (
        <>
          <div style={{ fontSize: 13, fontWeight: 500, marginBottom: 10 }}>
            {storeLabel(report)} · {dayLabel(report.date)} <span style={{ fontWeight: 400, ...MUTED }}>as of {istTime(report.generatedAt)}</span>
          </div>

          <div style={{ display: "grid", gap: 10, marginBottom: 16, opacity: loading ? 0.5 : 1 }}>
            <Section title="Enquiries" figure={report.enquiries.count}>
              {report.enquiries.count === 0 ? <Empty /> : report.enquiries.list.map(d => (
                <Row key={d._id} left={<>{d.number ? <span style={MUTED}>{d.number} · </span> : null}{d.customerName}{d.enquiry ? <span style={MUTED}> – {clip(String(d.enquiry).replace(/\s+/g, " ").trim(), 40)}</span> : null}</>}
                  right={<span style={{ fontWeight: 400, ...MUTED }}>{[multi && !d.number ? d.channel : "", d.source].filter(Boolean).join(" · ")}</span>} />
              ))}
            </Section>
            {report.walkIns && (
              <Section title="Walk-ins" figure={report.walkIns.count}>
                {report.walkIns.count === 0 ? <Empty /> : (
                  <>
                    <Row left="Gave a phone number" right={`${report.walkIns.withPhone} of ${report.walkIns.count}`} />
                    <Row left="Added to leads" right={`${report.walkIns.toLeads} of ${report.walkIns.count}`} />
                    {multi && (report.walkIns.byChannel || []).map(c => (
                      <Row key={c.channel} left={<span style={MUTED}>{c.channel}</span>} right={<span style={{ fontWeight: 400, ...MUTED }}>{c.count} · {c.withPhone} phone · {c.toLeads} leads</span>} />
                    ))}
                  </>
                )}
              </Section>
            )}
            <Section title={`Payments received (${report.payments.count})`} figure={inr(report.payments.total)}>
              {report.payments.count === 0 ? <Empty /> : report.payments.list.map((p, i) => (
                <Row key={p.orderId + i} right={inr(p.amount)} left={<>
                  <OrderLink id={p.orderId} onOrderClick={onOrderClick} /> · {p.customerName}{p.mode ? <span style={MUTED}> · {p.mode}</span> : null}
                </>} />
              ))}
            </Section>
            <Section title={`Orders booked (${report.orders.count})`} figure={inr(report.orders.total)}>
              {report.orders.count === 0 ? <Empty /> : report.orders.list.map(o => (
                <Row key={o.id} right={inr(o.value)} left={<><OrderLink id={o.id} onOrderClick={onOrderClick} /> · {o.customerName}</>} />
              ))}
            </Section>
          </div>

          <div style={{ fontSize: 13, fontWeight: 500, marginBottom: 6 }}>WhatsApp message</div>
          <pre aria-label="WhatsApp message preview" style={{ ...CARD, padding: 14, margin: "0 0 12px", fontSize: 12.5, lineHeight: 1.5, whiteSpace: "pre-wrap", wordBreak: "break-word", fontFamily: "inherit", background: "#F3FBF0" }}>{text}</pre>
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center" }}>
            <button style={BTN} onClick={onCopy}><i className="ti ti-copy" style={{ fontSize: 14 }} /> Copy</button>
            <a style={{ ...BTN, background: "#25D366", borderColor: "#25D366", color: "white", textDecoration: "none" }}
              href={`https://wa.me/?text=${encodeURIComponent(text)}`} target="_blank" rel="noopener noreferrer">
              <i className="ti ti-brand-whatsapp" style={{ fontSize: 15 }} /> Share on WhatsApp
            </a>
            {copied && <span role="status" style={{ fontSize: 12, ...MUTED }}>{copied}</span>}
          </div>
        </>
      )}
      {!report && loading && <div style={{ fontSize: 13, ...MUTED }}>Loading…</div>}
    </div>
  );
}

function OrderLink({ id, onOrderClick }) {
  if (!onOrderClick) return <span>{id}</span>;
  return (
    <button onClick={() => onOrderClick(id)} style={{ border: "none", background: "none", padding: 0, color: "#185FA5", cursor: "pointer", fontFamily: "inherit", fontSize: "inherit" }}>{id}</button>
  );
}
