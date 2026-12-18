import { useState, useEffect, useRef, useCallback } from "react";
import { createPortal } from "react-dom";
import * as api from "./api";
import QuotePrint from "./QuotePrint";
import { lineAmount, quoteTotals, convertQuote, orderPrefillFromQuote, inr } from "./quoteMath";

// Quotations live inside a lead (Pipeline deal window) and on their own Quotes page (Quotes.jsx):
//   QuotesSection     — the lead's quotes: new / edit / print / duplicate / convert / delete
//   QuoteEditor       — full-screen, spreadsheet-style editor (type into cells, add / delete rows).
//                       `deal` is null for a quote made on the Quotes page without a lead.
//   ConvertQuoteModal — pick items, change quantities, add an extra discount, then open New Order

const CHANNELS = ["Bangalore", "Pune", "Jodhpur", "Website", "Wholesale"];
const STATUSES = ["Draft", "Sent", "Accepted", "Lost"];
const STATUS_COLORS = {
  Draft: { bg: "#F1EFE8", fg: "#444441", border: "#D8D5CB" },
  Sent: { bg: "#E6F1FB", fg: "#0C447C", border: "#A8CBE8" },
  Accepted: { bg: "#EAF3DE", fg: "#27500A", border: "#97C459" },
  Lost: { bg: "#FCEBEB", fg: "#791F1F", border: "#F09595" },
};
const BTN = { fontSize: 12, padding: "5px 12px", borderRadius: 8, border: "0.5px solid var(--color-border-secondary)", background: "transparent", color: "var(--color-text-primary)", cursor: "pointer", fontFamily: "inherit" };
const BTN_PRIMARY = { ...BTN, border: "none", background: "#C0392B", color: "white", fontWeight: 500 };
const INPUT = { width: "100%", fontSize: 13, padding: "7px 10px", borderRadius: 8, border: "0.5px solid var(--color-border-secondary)", background: "var(--color-background-secondary)", color: "var(--color-text-primary)", fontFamily: "inherit", boxSizing: "border-box" };
const LABEL = { fontSize: 11, color: "var(--color-text-secondary)", marginBottom: 4 };

let keySeq = 0;
const newKey = () => `r${Date.now()}_${keySeq++}`;
const blankRow = () => ({ _k: newKey(), name: "", wood: "", size: "", notes: "", qty: 1, rate: "", discountPct: "", photo: null });

export function StatusPill({ status }) {
  const c = STATUS_COLORS[status] || STATUS_COLORS.Draft;
  return <span style={{ fontSize: 11, padding: "2px 9px", borderRadius: 20, background: c.bg, color: c.fg, border: `0.5px solid ${c.border}`, fontWeight: 500, whiteSpace: "nowrap" }}>{status}</span>;
}

/** Loads a lead's quotes. */
export function useDealQuotes(dealId) {
  const [quotes, setQuotes] = useState(null);
  const [error, setError] = useState("");
  const reload = useCallback(async () => {
    if (!dealId) return;
    try { setQuotes(await api.fetchQuotes(dealId)); setError(""); }
    catch (e) { setError((e && e.message) || "Couldn't load quotes"); setQuotes(q => q || []); }
  }, [dealId]);
  useEffect(() => { reload(); }, [reload]);
  return { quotes, error, reload };
}

// ── QUOTES LIST INSIDE A LEAD ─────────────────────────────
export function QuotesSection({ deal, role, quotes, error, reload, onDealChanged, onConvert }) {
  const [editing, setEditing] = useState(null); // null | "new" | quote
  const [printing, setPrinting] = useState(null);
  const [busy, setBusy] = useState("");
  const [confirmDel, setConfirmDel] = useState(null);
  const [msg, setMsg] = useState("");

  async function afterChange() { await reload(); if (onDealChanged) onDealChanged(); }

  async function duplicate(q) {
    setBusy(q._id); setMsg("");
    try { await api.duplicateQuote(q._id); await afterChange(); }
    catch (e) { setMsg((e && e.message) || "Couldn't copy the quote"); }
    finally { setBusy(""); }
  }
  async function remove(q) {
    setBusy(q._id); setMsg("");
    try { await api.deleteQuote(q._id); setConfirmDel(null); await afterChange(); }
    catch (e) { setMsg((e && e.message) || "Couldn't delete the quote"); }
    finally { setBusy(""); }
  }

  return (
    <div style={{ marginBottom: 16 }}>
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 8 }}>
        <div style={{ fontSize: 11, color: "var(--color-text-secondary)", fontWeight: 500, textTransform: "uppercase", letterSpacing: "0.4px" }}>Quotes</div>
        <button onClick={() => setEditing("new")} style={{ ...BTN, fontSize: 11, padding: "3px 10px" }}><i className="ti ti-plus" style={{ fontSize: 12, marginRight: 4 }} />New quote</button>
      </div>
      {error && <div style={{ fontSize: 12, color: "#C0392B", marginBottom: 6 }}>{error}</div>}
      {msg && <div style={{ fontSize: 12, color: "#C0392B", marginBottom: 6 }}>{msg}</div>}
      {quotes === null ? (
        <div style={{ fontSize: 12, color: "var(--color-text-secondary)" }}>Loading…</div>
      ) : quotes.length === 0 ? (
        <div style={{ fontSize: 12, color: "var(--color-text-secondary)" }}>No quotes yet. Build one with "New quote".</div>
      ) : (
        <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
          {quotes.map(q => (
            <div key={q._id} style={{ padding: "8px 12px", background: "var(--color-background-secondary)", borderRadius: 8, fontSize: 12 }}>
              <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                <span style={{ fontWeight: 600 }}>{q.number}</span>
                <StatusPill status={q.status} />
                <span style={{ color: "var(--color-text-secondary)" }}>{q.date}</span>
                <span style={{ marginLeft: "auto", fontWeight: 600 }}>{inr(q.total)}</span>
              </div>
              {q.orderId && <div style={{ marginTop: 4, color: "#27500A" }}><i className="ti ti-link" style={{ fontSize: 12, marginRight: 4 }} />Order {q.orderId}</div>}
              {confirmDel === q._id ? (
                <div style={{ marginTop: 6, display: "flex", gap: 6, alignItems: "center", flexWrap: "wrap" }}>
                  <span style={{ color: "#791F1F" }}>Delete {q.number}?</span>
                  <button onClick={() => setConfirmDel(null)} style={{ ...BTN, fontSize: 11, padding: "3px 10px" }}>Cancel</button>
                  <button onClick={() => remove(q)} disabled={busy === q._id} style={{ ...BTN_PRIMARY, fontSize: 11, padding: "3px 10px" }}>Delete</button>
                </div>
              ) : (
                <div style={{ marginTop: 6, display: "flex", gap: 6, flexWrap: "wrap" }}>
                  <button onClick={() => setEditing(q)} style={{ ...BTN, fontSize: 11, padding: "3px 10px" }}>Edit</button>
                  <button onClick={() => setPrinting(q)} style={{ ...BTN, fontSize: 11, padding: "3px 10px" }}><i className="ti ti-printer" style={{ fontSize: 12, marginRight: 3 }} />Print</button>
                  <button onClick={() => duplicate(q)} disabled={busy === q._id} style={{ ...BTN, fontSize: 11, padding: "3px 10px" }}>Duplicate</button>
                  {!q.orderId && (q.items || []).length > 0 && (
                    <button onClick={() => onConvert(q)} style={{ ...BTN, fontSize: 11, padding: "3px 10px", border: "0.5px solid #97C459", background: "#EAF3DE", color: "#27500A", fontWeight: 600 }}>Convert to order</button>
                  )}
                  {(role === "admin" || q.status !== "Accepted") && (
                    <button onClick={() => setConfirmDel(q._id)} style={{ ...BTN, fontSize: 11, padding: "3px 10px", border: "0.5px solid #F09595", color: "#791F1F" }}>Delete</button>
                  )}
                </div>
              )}
            </div>
          ))}
        </div>
      )}

      {editing && (
        <QuoteEditor deal={deal} quote={editing === "new" ? null : editing}
          onClose={() => setEditing(null)}
          onSaved={async saved => { setEditing(saved); await afterChange(); }} />
      )}
      {printing && <QuotePrint quote={printing} onClose={() => setPrinting(null)} />}
    </div>
  );
}

// ── EDITOR ────────────────────────────────────────────────
function fromQuote(q, deal, defaultChannel) {
  if (q) {
    return {
      customer: { name: "", phone: "", email: "", address: "", ...(q.customer || {}) },
      channel: q.channel || (deal && deal.channel) || "Jodhpur",
      date: q.date || "",
      validDays: q.validDays ?? 15,
      items: (q.items && q.items.length ? q.items : [blankRow()]).map(it => ({ ...blankRow(), ...it, _k: newKey() })),
      discountType: q.discountType || "amount",
      discountValue: q.discountValue || "",
      taxIncluded: q.taxIncluded !== false,
      shippingIncluded: q.shippingIncluded !== false,
      terms: q.terms || "",
      notes: q.notes || "",
      status: q.status || "Draft",
    };
  }
  return {
    customer: deal
      ? { name: deal.customerName || "", phone: deal.customerPhone || "", email: deal.customerEmail || "", address: "" }
      : { name: "", phone: "", email: "", address: "" },
    channel: deal && CHANNELS.includes(deal.channel) ? deal.channel : CHANNELS.includes(defaultChannel) ? defaultChannel : "Jodhpur",
    date: new Date(Date.now() + 5.5 * 3600000).toISOString().slice(0, 10),
    validDays: null, // filled from Company details
    items: [blankRow(), blankRow(), blankRow()],
    discountType: "amount",
    discountValue: "",
    taxIncluded: true,
    shippingIncluded: true,
    terms: null,     // filled from Company details
    notes: "",
    status: "Draft",
  };
}

// Rows with nothing typed are not saved.
const isEmptyRow = r => !String(r.name || "").trim() && !String(r.wood || "").trim() && !String(r.size || "").trim()
  && !String(r.notes || "").trim() && !Number(r.rate) && !(r.photo && r.photo.url);

function toPayload(f) {
  return {
    customer: f.customer,
    channel: f.channel,
    date: f.date,
    validDays: f.validDays === "" || f.validDays === null ? 15 : Number(f.validDays),
    items: f.items.filter(r => !isEmptyRow(r)).map(r => ({
      name: r.name, wood: r.wood, size: r.size, notes: r.notes,
      qty: r.qty === "" ? 0 : Number(r.qty), rate: r.rate === "" ? 0 : Number(r.rate),
      discountPct: r.discountPct === "" ? 0 : Number(r.discountPct),
      photo: r.photo && r.photo.url ? { url: r.photo.url, name: r.photo.name || "", type: r.photo.type || "", publicId: r.photo.publicId || "" } : null,
    })),
    discountType: f.discountType,
    discountValue: f.discountValue === "" ? 0 : Number(f.discountValue),
    taxIncluded: f.taxIncluded,
    shippingIncluded: f.shippingIncluded,
    terms: f.terms || "",
    notes: f.notes,
    // "Accepted" is set only by converting to an order; keep whatever the server has.
    ...(f.status !== "Accepted" ? { status: f.status } : {}),
  };
}

const COLS = ["name", "wood", "size", "notes", "qty", "rate", "discountPct"];

// salespeople: names an admin can pick from for a new quote without a lead (omit for others).
export function QuoteEditor({ deal, quote, onClose, onSaved, defaultChannel, salespeople }) {
  const [form, setForm] = useState(() => fromQuote(quote, deal, defaultChannel));
  const [salesperson, setSalesperson] = useState("");
  const [saved, setSaved] = useState(quote); // last saved version (null for a new quote)
  const [dirty, setDirty] = useState(!quote);
  const [saving, setSaving] = useState(false);
  const [err, setErr] = useState("");
  const [uploading, setUploading] = useState({}); // row key -> true / error text
  const [printing, setPrinting] = useState(false);
  const [confirmClose, setConfirmClose] = useState(false);
  const tableRef = useRef(null);
  const companiesRef = useRef(null); // each store's company details (default terms / validity)

  const storeDefaults = ch => {
    const c = (companiesRef.current && companiesRef.current[ch]) || {};
    return { terms: c.terms || "", validDays: c.validDays ?? 15 };
  };

  // New quote: default terms and validity from Settings → Company details for the quote's store.
  // (Loaded for an existing quote too, so changing its store can swap the defaults.)
  useEffect(() => {
    let alive = true;
    api.fetchCompany()
      .then(r => {
        if (!alive) return;
        companiesRef.current = (r && r.companies) || {};
        if (quote) return;
        setForm(f => { const d = storeDefaults(f.channel); return { ...f, terms: f.terms ?? d.terms, validDays: f.validDays ?? d.validDays }; });
      })
      .catch(() => { if (alive) setForm(f => ({ ...f, terms: f.terms ?? "", validDays: f.validDays ?? 15 })); });
    return () => { alive = false; };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  // Changing the store on a quote swaps in that store's default terms and validity, unless
  // they were edited by hand.
  function changeStore(ch) {
    setForm(f => {
      const was = storeDefaults(f.channel), now = storeDefaults(ch);
      const next = { ...f, channel: ch };
      if (companiesRef.current) {
        if ((f.terms || "") === was.terms) next.terms = now.terms;
        if (String(f.validDays ?? "") === String(was.validDays)) next.validDays = now.validDays;
      }
      return next;
    });
    setDirty(true);
  }

  const set = patch => { setForm(f => ({ ...f, ...patch })); setDirty(true); };
  const setCust = (k, v) => { setForm(f => ({ ...f, customer: { ...f.customer, [k]: v } })); setDirty(true); };
  const setCell = (key, field, value) => { setForm(f => ({ ...f, items: f.items.map(r => r._k === key ? { ...r, [field]: value } : r) })); setDirty(true); };
  const addRow = (afterKey) => {
    const row = blankRow();
    setForm(f => {
      const items = [...f.items];
      const at = afterKey ? items.findIndex(r => r._k === afterKey) + 1 : items.length;
      items.splice(at || items.length, 0, row);
      return { ...f, items };
    });
    setDirty(true);
    return row._k;
  };
  const deleteRow = key => { setForm(f => ({ ...f, items: f.items.length > 1 ? f.items.filter(r => r._k !== key) : [blankRow()] })); setDirty(true); };

  // Spreadsheet keys: Enter / ↓ moves down a row in the same column (Enter on the last row adds one), ↑ moves up.
  function focusCell(rowKey, col) {
    requestAnimationFrame(() => {
      const el = tableRef.current && tableRef.current.querySelector(`[data-row="${rowKey}"][data-col="${col}"]`);
      if (el) { el.focus(); if (el.select) el.select(); }
    });
  }
  function onCellKey(e, rowKey, col) {
    if (col === "notes" && e.key === "Enter" && e.shiftKey) return;
    const idx = form.items.findIndex(r => r._k === rowKey);
    if (e.key === "Enter" || e.key === "ArrowDown") {
      if (e.key === "ArrowDown" && col === "notes") return;
      e.preventDefault();
      const next = form.items[idx + 1];
      if (next) focusCell(next._k, col);
      else if (e.key === "Enter") focusCell(addRow(rowKey), "name");
    } else if (e.key === "ArrowUp" && col !== "notes") {
      e.preventDefault();
      const prev = form.items[idx - 1];
      if (prev) focusCell(prev._k, col);
    }
  }

  async function uploadPhoto(rowKey, file) {
    if (!file) return;
    setUploading(u => ({ ...u, [rowKey]: true }));
    try {
      const r = await api.uploadFile(file, "quotes");
      setCell(rowKey, "photo", { url: r.url, publicId: r.publicId, name: r.name || file.name, type: r.type || file.type });
      setUploading(u => { const n = { ...u }; delete n[rowKey]; return n; });
    } catch (e) {
      setUploading(u => ({ ...u, [rowKey]: (e && e.message) || "Upload failed" }));
    }
  }

  const anyUploading = Object.values(uploading).some(v => v === true);

  async function save() {
    if (anyUploading) { setErr("Wait for photos to finish uploading."); return null; }
    const payload = toPayload(form);
    if (!payload.customer.name.trim()) { setErr("Customer name is required."); return null; }
    if (!payload.items.length) { setErr("Add at least one item."); return null; }
    setSaving(true); setErr("");
    try {
      const result = saved ? await api.updateQuote(saved._id, payload)
        : await api.createQuote({ ...payload, ...(deal ? { dealId: deal._id } : {}), ...(salesperson ? { salesperson } : {}) });
      setSaved(result);
      setForm(f => ({ ...f, status: result.status }));
      setDirty(false);
      if (onSaved) await onSaved(result);
      return result;
    } catch (e) {
      setErr("Not saved: " + ((e && e.message) || "unknown error"));
      return null;
    } finally { setSaving(false); }
  }

  async function print() {
    const q = dirty || !saved ? await save() : saved;
    if (q) setPrinting(q);
  }

  function close() {
    if (dirty && !confirmClose) { setConfirmClose(true); return; }
    onClose();
  }

  const totals = quoteTotals(form);
  const accepted = saved && saved.status === "Accepted";
  const cell = { width: "100%", border: "none", background: "transparent", color: "var(--color-text-primary)", fontFamily: "inherit", fontSize: 13, padding: "8px 6px", boxSizing: "border-box", outline: "none" };
  const th = { fontSize: 10, fontWeight: 600, textTransform: "uppercase", letterSpacing: "0.4px", color: "var(--color-text-secondary)", padding: "8px 6px", textAlign: "left", borderBottom: "0.5px solid var(--color-border-secondary)", background: "var(--color-background-secondary)", whiteSpace: "nowrap" };
  const td = { borderBottom: "0.5px solid var(--color-border-tertiary)", borderRight: "0.5px solid var(--color-border-tertiary)", padding: 0, verticalAlign: "top" };

  // Rendered into <body> so it always sits above the lead window it was opened from.
  return createPortal(
    <div style={{ position: "fixed", inset: 0, background: "var(--color-background-primary)", zIndex: 2500, display: "flex", flexDirection: "column" }}>
      {/* Top bar */}
      <div style={{ padding: "12px 20px", borderBottom: "0.5px solid var(--color-border-tertiary)", display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
        <div style={{ fontSize: 16, fontWeight: 600 }}>{saved ? `Quotation ${saved.number}` : "New quotation"}</div>
        {(deal ? deal.customerName : form.customer.name) && <span style={{ fontSize: 12, color: "var(--color-text-secondary)" }}>for {deal ? deal.customerName : form.customer.name}</span>}
        {!saved && !deal && salespeople && salespeople.length > 0 && (
          <select value={salesperson} onChange={e => setSalesperson(e.target.value)} aria-label="Salesperson"
            style={{ ...INPUT, width: "auto", padding: "5px 8px", fontSize: 12 }}>
            <option value="">Salesperson: me</option>
            {salespeople.map(n => <option key={n} value={n}>{n}</option>)}
          </select>
        )}
        {accepted ? <StatusPill status="Accepted" /> : (
          <select value={form.status} onChange={e => set({ status: e.target.value })} style={{ ...INPUT, width: "auto", padding: "5px 8px", fontSize: 12 }}>
            {STATUSES.filter(s => s !== "Accepted").map(s => <option key={s}>{s}</option>)}
          </select>
        )}
        <div style={{ flex: 1 }} />
        {err && <span style={{ fontSize: 12, color: "#C0392B" }}>{err}</span>}
        {!dirty && saved && !err && <span style={{ fontSize: 12, color: "#27500A" }}>Saved</span>}
        <button onClick={print} disabled={saving} style={BTN}><i className="ti ti-printer" style={{ fontSize: 13, marginRight: 4 }} />{dirty || !saved ? "Save & print" : "Print"}</button>
        <button onClick={save} disabled={saving || anyUploading} style={{ ...BTN_PRIMARY, opacity: saving || anyUploading ? 0.7 : 1 }}>{saving ? "Saving…" : "Save"}</button>
        <button onClick={close} style={BTN}>Close</button>
      </div>
      {confirmClose && (
        <div style={{ padding: "10px 20px", background: "#FAEEDA", fontSize: 13, color: "#633806", display: "flex", gap: 10, alignItems: "center", flexWrap: "wrap" }}>
          You have unsaved changes.
          <button onClick={() => setConfirmClose(false)} style={BTN}>Keep editing</button>
          <button onClick={onClose} style={{ ...BTN, border: "0.5px solid #F09595", color: "#791F1F" }}>Discard and close</button>
        </div>
      )}

      <div style={{ flex: 1, overflowY: "auto", padding: 20 }}>
        <div style={{ maxWidth: 1200, margin: "0 auto" }}>
          {/* Customer + quote details */}
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(170px, 1fr))", gap: 10, marginBottom: 18 }}>
            <div><div style={LABEL}>Customer name</div><input value={form.customer.name} onChange={e => setCust("name", e.target.value)} style={INPUT} /></div>
            <div><div style={LABEL}>Phone</div><input value={form.customer.phone} onChange={e => setCust("phone", e.target.value)} style={INPUT} /></div>
            <div><div style={LABEL}>Email</div><input value={form.customer.email} onChange={e => setCust("email", e.target.value)} style={INPUT} /></div>
            <div><div style={LABEL}>Store</div>
              <select value={form.channel} onChange={e => changeStore(e.target.value)} style={INPUT}>
                {CHANNELS.map(c => <option key={c} value={c}>{c === "Wholesale" ? "B2B" : c}</option>)}
              </select>
            </div>
            <div><div style={LABEL}>Date</div><input type="date" value={form.date} onChange={e => set({ date: e.target.value })} style={INPUT} /></div>
            <div><div style={LABEL}>Valid for (days)</div><input type="number" min="0" value={form.validDays ?? ""} onChange={e => set({ validDays: e.target.value })} style={INPUT} /></div>
            <div style={{ gridColumn: "1 / -1" }}><div style={LABEL}>Address</div><textarea value={form.customer.address} onChange={e => setCust("address", e.target.value)} rows={2} style={{ ...INPUT, resize: "vertical" }} /></div>
          </div>

          {/* Line items — spreadsheet */}
          <div style={{ fontSize: 11, color: "var(--color-text-secondary)", marginBottom: 6 }}>Type straight into the cells. Enter moves down a row (and adds one at the end). Rows left empty aren't saved.</div>
          <div style={{ overflowX: "auto", border: "0.5px solid var(--color-border-secondary)", borderRadius: 10 }}>
            <table ref={tableRef} style={{ width: "100%", minWidth: 980, borderCollapse: "collapse" }}>
              <thead>
                <tr>
                  <th style={{ ...th, width: 28 }}>#</th>
                  <th style={{ ...th, width: 74 }}>Photo</th>
                  <th style={{ ...th, minWidth: 170 }}>Item</th>
                  <th style={{ ...th, minWidth: 130 }}>Wood / finish</th>
                  <th style={{ ...th, minWidth: 110 }}>Size</th>
                  <th style={{ ...th, minWidth: 170 }}>Notes</th>
                  <th style={{ ...th, width: 60, textAlign: "right" }}>Qty</th>
                  <th style={{ ...th, width: 100, textAlign: "right" }}>Rate (₹)</th>
                  <th style={{ ...th, width: 64, textAlign: "right" }}>Disc %</th>
                  <th style={{ ...th, width: 110, textAlign: "right" }}>Amount</th>
                  <th style={{ ...th, width: 34 }} />
                </tr>
              </thead>
              <tbody>
                {form.items.map((r, i) => (
                  <tr key={r._k}>
                    <td style={{ ...td, padding: "8px 6px", fontSize: 12, color: "var(--color-text-secondary)" }}>{i + 1}</td>
                    <td style={{ ...td, padding: 4, textAlign: "center" }}>
                      {r.photo && r.photo.url ? (
                        <div style={{ position: "relative", width: 56, height: 56, margin: "0 auto" }}>
                          <img src={r.photo.url} alt="" style={{ width: 56, height: 56, objectFit: "cover", borderRadius: 6, border: "0.5px solid var(--color-border-secondary)" }} />
                          <button onClick={() => setCell(r._k, "photo", null)} title="Remove photo" style={{ position: "absolute", top: -6, right: -6, width: 18, height: 18, borderRadius: 9, border: "none", background: "#C0392B", color: "white", fontSize: 11, cursor: "pointer", lineHeight: "18px", padding: 0 }}>×</button>
                        </div>
                      ) : uploading[r._k] === true ? (
                        <div style={{ fontSize: 11, color: "var(--color-text-secondary)", padding: "16px 0" }}>Uploading…</div>
                      ) : (
                        <label style={{ display: "block", cursor: "pointer", fontSize: 11, color: typeof uploading[r._k] === "string" ? "#C0392B" : "var(--color-text-secondary)", padding: "14px 0" }} title={typeof uploading[r._k] === "string" ? uploading[r._k] : "Add a photo"}>
                          <i className="ti ti-photo-plus" style={{ fontSize: 18, display: "block" }} />{typeof uploading[r._k] === "string" ? "Retry" : ""}
                          <input type="file" accept="image/*" style={{ display: "none" }} onChange={e => { uploadPhoto(r._k, e.target.files && e.target.files[0]); e.target.value = ""; }} />
                        </label>
                      )}
                    </td>
                    {COLS.slice(0, 4).map(col => (
                      <td key={col} style={td}>
                        {col === "notes" ? (
                          <textarea data-row={r._k} data-col={col} value={r[col] || ""} rows={2} onChange={e => setCell(r._k, col, e.target.value)} onKeyDown={e => onCellKey(e, r._k, col)}
                            placeholder="Measurement, variant…" style={{ ...cell, resize: "vertical", minHeight: 38 }} />
                        ) : (
                          <input data-row={r._k} data-col={col} value={r[col] || ""} onChange={e => setCell(r._k, col, e.target.value)} onKeyDown={e => onCellKey(e, r._k, col)}
                            placeholder={col === "name" ? "Item" : col === "wood" ? "e.g. Sheesham, Honey" : col === "size" ? "e.g. 84×36×30 in" : ""} style={{ ...cell, fontWeight: col === "name" ? 500 : 400 }} />
                        )}
                      </td>
                    ))}
                    {["qty", "rate", "discountPct"].map(col => (
                      <td key={col} style={td}>
                        <input data-row={r._k} data-col={col} type="number" min="0" step={col === "qty" ? 1 : "any"} value={r[col] ?? ""} onChange={e => setCell(r._k, col, e.target.value)} onKeyDown={e => onCellKey(e, r._k, col)}
                          style={{ ...cell, textAlign: "right" }} />
                      </td>
                    ))}
                    <td style={{ ...td, padding: "8px 6px", textAlign: "right", fontSize: 13, fontWeight: 600, whiteSpace: "nowrap" }}>{inr(lineAmount(r), lineAmount(r) % 1 ? 2 : 0)}</td>
                    <td style={{ ...td, borderRight: "none", textAlign: "center" }}>
                      <button onClick={() => deleteRow(r._k)} title="Delete row" style={{ background: "none", border: "none", color: "var(--color-text-secondary)", cursor: "pointer", padding: "8px 4px", fontSize: 15 }}><i className="ti ti-trash" /></button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <button onClick={() => focusCell(addRow(), "name")} style={{ ...BTN, marginTop: 8 }}><i className="ti ti-plus" style={{ fontSize: 13, marginRight: 4 }} />Add row</button>

          {/* Totals + options */}
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(300px, 1fr))", gap: 20, marginTop: 20 }}>
            <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
              <div style={{ display: "flex", gap: 18, flexWrap: "wrap" }}>
                <label style={{ fontSize: 13, display: "flex", alignItems: "center", gap: 6, cursor: "pointer" }}>
                  <input type="checkbox" checked={form.taxIncluded} onChange={e => set({ taxIncluded: e.target.checked })} /> Tax included
                </label>
                <label style={{ fontSize: 13, display: "flex", alignItems: "center", gap: 6, cursor: "pointer" }}>
                  <input type="checkbox" checked={form.shippingIncluded} onChange={e => set({ shippingIncluded: e.target.checked })} /> Shipping included
                </label>
              </div>
              <div style={{ fontSize: 11, color: "var(--color-text-secondary)", marginTop: -6 }}>
                The quote will say: "{form.taxIncluded ? "Prices inclusive of GST" : "GST extra as applicable"}" and "{form.shippingIncluded ? "Prices inclusive of shipping" : "Shipping charges extra"}".
              </div>
              <div><div style={LABEL}>Notes on the quote</div><textarea value={form.notes} onChange={e => set({ notes: e.target.value })} rows={2} style={{ ...INPUT, resize: "vertical" }} /></div>
              <div><div style={LABEL}>Terms &amp; conditions</div><textarea value={form.terms ?? ""} onChange={e => set({ terms: e.target.value })} rows={4} placeholder="Default terms can be set in Settings → Company details" style={{ ...INPUT, resize: "vertical" }} /></div>
            </div>
            <div style={{ background: "var(--color-background-secondary)", borderRadius: 12, padding: 16, alignSelf: "start" }}>
              <div style={{ display: "flex", justifyContent: "space-between", fontSize: 13, marginBottom: 10 }}><span>Subtotal</span><span>{inr(totals.subtotal, totals.subtotal % 1 ? 2 : 0)}</span></div>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8, fontSize: 13, marginBottom: 10 }}>
                <span>Discount</span>
                <span style={{ display: "flex", gap: 6, alignItems: "center" }}>
                  <select value={form.discountType} onChange={e => set({ discountType: e.target.value })} style={{ ...INPUT, width: "auto", padding: "4px 6px", fontSize: 12 }}>
                    <option value="amount">₹</option><option value="percent">%</option>
                  </select>
                  <input type="number" min="0" value={form.discountValue} onChange={e => set({ discountValue: e.target.value })} style={{ ...INPUT, width: 100, padding: "4px 8px", textAlign: "right" }} />
                  <span style={{ minWidth: 80, textAlign: "right" }}>− {inr(totals.discount, totals.discount % 1 ? 2 : 0)}</span>
                </span>
              </div>
              <div style={{ display: "flex", justifyContent: "space-between", fontSize: 17, fontWeight: 700, borderTop: "0.5px solid var(--color-border-secondary)", paddingTop: 10 }}><span>Total</span><span>{inr(totals.total, totals.total % 1 ? 2 : 0)}</span></div>
            </div>
          </div>
        </div>
      </div>
      {printing && <QuotePrint quote={printing} onClose={() => setPrinting(false)} />}
    </div>,
    document.body
  );
}

// ── CONVERT TO ORDER ──────────────────────────────────────
export function ConvertQuoteModal({ quote, deal, onCancel, onContinue }) {
  const [picks, setPicks] = useState(() => (quote.items || []).map(it => ({ include: true, qty: it.qty })));
  const [extra, setExtra] = useState({ type: "amount", value: "" });
  const [busy, setBusy] = useState(false);
  const conv = convertQuote(quote, picks, { type: extra.type, value: extra.value === "" ? 0 : Number(extra.value) });
  const quoted = quoteTotals(quote).total;
  const setPick = (i, patch) => setPicks(p => p.map((x, j) => j === i ? { ...x, ...patch } : x));

  async function go() {
    setBusy(true);
    try { await onContinue(orderPrefillFromQuote(quote, deal, conv)); }
    finally { setBusy(false); }
  }

  return createPortal(
    <div style={{ position: "fixed", inset: 0, background: "rgba(0,0,0,0.5)", zIndex: 2600, display: "flex", alignItems: "center", justifyContent: "center", padding: 24 }}>
      <div style={{ background: "var(--color-background-primary)", borderRadius: 16, width: "100%", maxWidth: 620, maxHeight: "92vh", display: "flex", flexDirection: "column", boxShadow: "0 20px 60px rgba(0,0,0,0.3)" }}>
        <div style={{ padding: "16px 22px", borderBottom: "0.5px solid var(--color-border-tertiary)" }}>
          <div style={{ fontSize: 15, fontWeight: 600 }}>Convert {quote.number} to an order</div>
          <div style={{ fontSize: 12, color: "var(--color-text-secondary)", marginTop: 3 }}>Pick the items, adjust quantities and add any extra discount. You can still change everything in the order form next.</div>
        </div>
        <div style={{ flex: 1, overflowY: "auto", padding: "14px 22px" }}>
          {(quote.items || []).map((it, i) => (
            <div key={i} style={{ display: "flex", alignItems: "center", gap: 10, padding: "8px 0", borderBottom: "0.5px solid var(--color-border-tertiary)", opacity: picks[i].include ? 1 : 0.5 }}>
              <input type="checkbox" checked={picks[i].include} onChange={e => setPick(i, { include: e.target.checked })} />
              <div style={{ flex: 1, minWidth: 0 }}>
                <div style={{ fontSize: 13, fontWeight: 500 }}>{it.name || "(no name)"}</div>
                <div style={{ fontSize: 11, color: "var(--color-text-secondary)" }}>{[it.wood, it.size].filter(Boolean).join(" · ")}{Number(it.discountPct) > 0 ? ` · ${it.discountPct}% off` : ""} · {inr(it.rate)} each</div>
              </div>
              <span style={{ fontSize: 11, color: "var(--color-text-secondary)" }}>Qty</span>
              <input type="number" min="1" step="1" value={picks[i].qty} disabled={!picks[i].include} onChange={e => setPick(i, { qty: e.target.value })} style={{ ...INPUT, width: 64, padding: "4px 8px", textAlign: "right" }} />
            </div>
          ))}
          <div style={{ display: "flex", alignItems: "center", gap: 8, marginTop: 14 }}>
            <span style={{ fontSize: 13, flex: 1 }}>Extra discount</span>
            <select value={extra.type} onChange={e => setExtra(x => ({ ...x, type: e.target.value }))} style={{ ...INPUT, width: "auto", padding: "4px 6px", fontSize: 12 }}>
              <option value="amount">₹</option><option value="percent">%</option>
            </select>
            <input type="number" min="0" value={extra.value} onChange={e => setExtra(x => ({ ...x, value: e.target.value }))} style={{ ...INPUT, width: 110, padding: "4px 8px", textAlign: "right" }} />
          </div>
          <div style={{ marginTop: 14, background: "var(--color-background-secondary)", borderRadius: 10, padding: 12, fontSize: 13 }}>
            <div style={{ display: "flex", justifyContent: "space-between" }}><span>Quoted total</span><span>{inr(quoted)}</span></div>
            {conv.quoteDiscount > 0 && <div style={{ display: "flex", justifyContent: "space-between", color: "var(--color-text-secondary)", fontSize: 12, marginTop: 4 }}><span>Quote discount on the items kept</span><span>− {inr(conv.quoteDiscount, 2)}</span></div>}
            {conv.extraDiscount > 0 && <div style={{ display: "flex", justifyContent: "space-between", color: "var(--color-text-secondary)", fontSize: 12, marginTop: 4 }}><span>Extra discount</span><span>− {inr(conv.extraDiscount, 2)}</span></div>}
            <div style={{ display: "flex", justifyContent: "space-between", fontWeight: 700, fontSize: 15, marginTop: 8, paddingTop: 8, borderTop: "0.5px solid var(--color-border-secondary)" }}><span>Order total</span><span>{inr(conv.total, conv.total % 1 ? 2 : 0)}</span></div>
            <div style={{ fontSize: 11, color: "var(--color-text-secondary)", marginTop: 6 }}>Discounts are folded into each item's price on the order. {quote.taxIncluded === false ? "This quote was without GST, so the order prices are too." : ""}</div>
          </div>
        </div>
        <div style={{ padding: "12px 22px", borderTop: "0.5px solid var(--color-border-tertiary)", display: "flex", justifyContent: "flex-end", gap: 8 }}>
          <button onClick={onCancel} style={BTN}>Cancel</button>
          <button onClick={go} disabled={busy || conv.items.length === 0} style={{ ...BTN, border: "none", background: "#27500A", color: "white", fontWeight: 500, opacity: busy || conv.items.length === 0 ? 0.6 : 1 }}>
            {busy ? "Opening…" : (deal || quote.dealId) ? "Mark Won & open order form" : "Open order form"}
          </button>
        </div>
      </div>
    </div>,
    document.body
  );
}

