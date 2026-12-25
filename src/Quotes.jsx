// Quotes page (Sales → Quotes): every quote in one list, with or without a lead.
// A quote can be started here without a lead, and converted straight into an order.
// Quotes made from a lead keep their lead (shown as "Lead" here, and still listed in the lead window);
// converting such a quote still marks its lead Won and links the order (done by the server on accept).
import { useEffect, useState, useCallback } from "react";
import * as api from "./api";
import QuotePrint from "./QuotePrint";
import { QuoteEditor, ConvertQuoteModal, StatusPill } from "./QuoteEditor";
import { inr } from "./quoteMath";
import { channelsFor } from "./data";
import { channelLabel } from "./ui";
import { useSticky } from "./sticky";
import { Go, orderHref } from "./links";

const STATUSES = ["All", "Draft", "Sent", "Accepted", "Lost"];
const BTN = { fontSize: 11, padding: "4px 10px", borderRadius: 7, border: "0.5px solid var(--color-border-secondary)", background: "transparent", color: "var(--color-text-primary)", cursor: "pointer", fontFamily: "inherit", whiteSpace: "nowrap" };

const firstPhoto = q => ((q.items || []).find(it => it.photo && it.photo.url) || {}).photo;

export default function Quotes({ currentUser, role, onCreateOrder, onOpenOrder }) {
  const [quotes, setQuotes] = useState(null);
  const [error, setError] = useState("");
  const [msg, setMsg] = useState("");
  const [search, setSearch] = useSticky("quotes", "search", "");
  const [status, setStatus] = useSticky("quotes", "status", "All");
  const [editing, setEditing] = useState(null); // null | "new" | quote
  const [printing, setPrinting] = useState(null);
  const [converting, setConverting] = useState(null);
  const [confirmDel, setConfirmDel] = useState(null);
  const [busy, setBusy] = useState("");
  const [salespeople, setSalespeople] = useState([]);

  const reload = useCallback(async () => {
    try { setQuotes(await api.fetchAllQuotes()); setError(""); }
    catch (e) { setError((e && e.message) || "Couldn't load quotes"); setQuotes(q => q || []); }
  }, []);
  useEffect(() => { reload(); }, [reload]);
  useEffect(() => {
    if (role !== "admin") return;
    api.fetchUsers().then(users => setSalespeople(users.filter(u => u.role === "sales" || u.role === "admin").map(u => u.name).filter(n => n !== (currentUser && currentUser.name)).sort())).catch(() => {});
  }, [role, currentUser]);

  const myStores = channelsFor(currentUser);

  async function duplicate(q) {
    setBusy(q._id); setMsg("");
    try { await api.duplicateQuote(q._id); await reload(); }
    catch (e) { setMsg((e && e.message) || "Couldn't copy the quote"); }
    finally { setBusy(""); }
  }
  async function remove(q) {
    setBusy(q._id); setMsg("");
    try { await api.deleteQuote(q._id); setConfirmDel(null); await reload(); }
    catch (e) { setMsg((e && e.message) || "Couldn't delete the quote"); }
    finally { setBusy(""); }
  }

  const q = search.trim().toLowerCase();
  const qDigits = q.replace(/\D/g, "");
  const shown = (quotes || []).filter(x => {
    if (status !== "All" && x.status !== status) return false;
    if (!q) return true;
    const c = x.customer || {};
    return (x.number || "").toLowerCase().includes(q)
      || (c.name || "").toLowerCase().includes(q)
      || (x.salesperson || "").toLowerCase().includes(q)
      || (x.orderId || "").toLowerCase().includes(q)
      || (qDigits.length > 0 && (c.phone || "").replace(/\D/g, "").includes(qDigits))
      || (x.items || []).some(it => (it.name || "").toLowerCase().includes(q));
  });
  const counts = Object.fromEntries(STATUSES.map(s => [s, s === "All" ? (quotes || []).length : (quotes || []).filter(x => x.status === s).length]));

  return (
    <div>
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 16, gap: 10 }}>
        <div style={{ fontSize: 20, fontWeight: 500 }}>Quotes</div>
        <button onClick={() => setEditing("new")} style={{ fontSize: 12, padding: "7px 14px", borderRadius: 8, border: "none", background: "#C0392B", color: "white", cursor: "pointer", display: "flex", alignItems: "center", gap: 5, fontFamily: "inherit" }}>
          <i className="ti ti-plus" style={{ fontSize: 14 }} /> New quote
        </button>
      </div>

      <div style={{ display: "flex", gap: 8, marginBottom: 14, flexWrap: "wrap", alignItems: "center" }}>
        <input value={search} onChange={e => setSearch(e.target.value)} placeholder="Search quote no., customer, phone, item…"
          style={{ fontSize: 12, padding: "6px 10px", borderRadius: 8, border: "0.5px solid var(--color-border-secondary)", background: "var(--color-background-primary)", color: "var(--color-text-primary)", width: 260, maxWidth: "100%", fontFamily: "inherit" }} />
        {STATUSES.map(s => (
          <button key={s} onClick={() => setStatus(s)} style={{
            fontSize: 12, padding: "5px 11px", borderRadius: 7, border: "0.5px solid var(--color-border-secondary)",
            background: status === s ? "var(--color-background-secondary)" : "transparent",
            color: status === s ? "var(--color-text-primary)" : "var(--color-text-secondary)",
            fontWeight: status === s ? 500 : 400, cursor: "pointer", fontFamily: "inherit",
          }}>{s} <span style={{ opacity: 0.7 }}>{counts[s]}</span></button>
        ))}
      </div>

      {error && <div style={{ fontSize: 12, color: "#C0392B", marginBottom: 8 }}>{error}</div>}
      {msg && <div style={{ fontSize: 12, color: "#C0392B", marginBottom: 8 }}>{msg}</div>}

      {quotes === null ? (
        <div style={{ fontSize: 13, color: "var(--color-text-secondary)", padding: 20 }}>Loading…</div>
      ) : shown.length === 0 ? (
        <div style={{ background: "var(--color-background-primary)", border: "0.5px solid var(--color-border-tertiary)", borderRadius: 12, padding: 32, textAlign: "center", color: "var(--color-text-secondary)", fontSize: 13 }}>
          {(quotes || []).length === 0 ? 'No quotes yet. Start one with "New quote".' : "No quotes match."}
        </div>
      ) : (
        <div className="qt-list">
          {shown.map(x => {
            const photo = firstPhoto(x);
            const items = x.items || [];
            return (
              <div key={x._id} className="qt-row">
                <div className="qt-photo" onClick={() => setEditing(x)} title="Open quote">
                  {photo ? <img src={photo.url} alt="" loading="lazy" /> : <i className="ti ti-file-invoice" />}
                </div>
                <div style={{ minWidth: 0, flex: 1 }}>
                  <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                    <span onClick={() => setEditing(x)} style={{ fontWeight: 600, fontSize: 14, color: "var(--color-text-info)", cursor: "pointer" }}>{x.number}</span>
                    <StatusPill status={x.status} />
                    {x.dealId && <span title="Made from a lead" style={{ fontSize: 10, padding: "1px 7px", borderRadius: 10, background: "var(--color-background-info)", color: "var(--color-text-info)" }}><i className="ti ti-chart-dots" style={{ fontSize: 11, marginRight: 3 }} />Lead</span>}
                    <span style={{ marginLeft: "auto", fontWeight: 600, fontSize: 14 }}>{inr(x.total)}</span>
                  </div>
                  <div style={{ fontSize: 13, marginTop: 2, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                    {(x.customer && x.customer.name) || "\u2014"}
                    {x.customer && x.customer.phone && <span style={{ fontSize: 11, color: "var(--color-text-secondary)", marginLeft: 6 }}>{x.customer.phone}</span>}
                  </div>
                  <div style={{ fontSize: 11, color: "var(--color-text-secondary)", marginTop: 1, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                    {items.length ? `${items[0].name || "Item"}${items.length > 1 ? ` + ${items.length - 1} more` : ""}` : "No items yet"}
                    {" \u00b7 "}{channelLabel(x.channel)}{x.salesperson ? ` \u00b7 ${x.salesperson}` : ""}{x.date ? ` \u00b7 ${x.date}` : ""}
                  </div>
                  {confirmDel === x._id ? (
                    <div style={{ marginTop: 8, display: "flex", gap: 6, alignItems: "center", flexWrap: "wrap", fontSize: 12 }}>
                      <span style={{ color: "#791F1F" }}>Delete {x.number}?</span>
                      <button onClick={() => setConfirmDel(null)} style={BTN}>Cancel</button>
                      <button onClick={() => remove(x)} disabled={busy === x._id} style={{ ...BTN, border: "none", background: "#C0392B", color: "white" }}>Delete</button>
                    </div>
                  ) : (
                    <div style={{ marginTop: 8, display: "flex", gap: 6, flexWrap: "wrap" }}>
                      <button onClick={() => setEditing(x)} style={BTN}>Edit</button>
                      <button onClick={() => setPrinting(x)} style={BTN}><i className="ti ti-printer" style={{ fontSize: 12, marginRight: 3 }} />Print</button>
                      <button onClick={() => duplicate(x)} disabled={busy === x._id} style={BTN}>Duplicate</button>
                      {x.orderId ? (
                        <Go to={orderHref(x.orderId)} onGo={() => onOpenOrder(x.orderId)} style={{ ...BTN, color: "#27500A" }}><i className="ti ti-link" style={{ fontSize: 12, marginRight: 3 }} />Order {x.orderId}</Go>
                      ) : items.length > 0 && (
                        <button onClick={() => setConverting(x)} style={{ ...BTN, border: "0.5px solid #97C459", background: "#EAF3DE", color: "#27500A", fontWeight: 600 }}>Convert to order</button>
                      )}
                      {(role === "admin" || x.status !== "Accepted") && (
                        <button onClick={() => setConfirmDel(x._id)} style={{ ...BTN, border: "0.5px solid #F09595", color: "#791F1F" }}>Delete</button>
                      )}
                    </div>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {editing && (
        <QuoteEditor deal={null} quote={editing === "new" ? null : editing}
          defaultChannel={myStores[0]} salespeople={role === "admin" ? salespeople : undefined}
          onClose={() => { setEditing(null); reload(); }}
          onSaved={async saved => { setEditing(saved); await reload(); }} />
      )}
      {printing && <QuotePrint quote={printing} onClose={() => setPrinting(null)} />}
      {converting && (
        <ConvertQuoteModal quote={converting} deal={null} onCancel={() => setConverting(null)}
          onContinue={prefill => { setConverting(null); onCreateOrder(prefill); }} />
      )}
    </div>
  );
}
