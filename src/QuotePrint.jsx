import { useState, useEffect } from "react";
import { createPortal } from "react-dom";
import * as api from "./api";
import { INDUSCRAFT_LOGO } from "./PrintView";
import { lineAmount, quoteTotals, inr, addDays } from "./quoteMath";

// Printable quotation. Opened from a lead's Quotes list or from the quote editor.
// Save as PDF from the browser's print dialog (same approach as the Customer Copy).

const PRINT_STYLE = `
  @page { size: A4; margin: 0; }
  @media print {
    html, body { height: auto !important; min-height: 0 !important; overflow: visible !important; display: block !important; margin: 0 !important; padding: 0 !important; background: #fff !important; }
    body > *:not(.print-portal) { display: none !important; }
    .print-portal .print-overlay { position: static !important; inset: auto !important; display: block !important; background: none !important; z-index: auto !important; }
    .print-portal .print-scroll { overflow: visible !important; padding: 0 !important; background: none !important; }
    .print-portal .print-area { position: static !important; width: auto !important; max-width: none !important; margin: 0 !important; padding: 0 !important; box-shadow: none !important; border-radius: 0 !important; background: none !important; }
    .no-print { display: none !important; }
    .quote-sheet { padding: 12mm; box-decoration-break: clone; -webkit-box-decoration-break: clone; }
    .q-items tr, .q-totals, .q-block { break-inside: avoid; page-break-inside: avoid; }
    .q-items thead { display: table-header-group; }
  }
  .quote-sheet { font-family: Arial, sans-serif; color: #1a1a1a; font-size: 12px; }
  .q-head { display: flex; justify-content: space-between; align-items: flex-start; gap: 20px; border-bottom: 2px solid #C0392B; padding-bottom: 12px; margin-bottom: 14px; }
  .q-title { font-size: 22px; font-weight: 700; letter-spacing: 2px; text-align: right; }
  .q-meta td { padding: 2px 0 2px 12px; font-size: 12px; text-align: right; }
  .q-meta td:first-child { color: #666; }
  .q-parties { display: grid; grid-template-columns: 1fr 1fr; gap: 16px; margin-bottom: 14px; }
  .q-label { font-size: 10px; font-weight: 700; text-transform: uppercase; letter-spacing: 0.6px; color: #888; margin-bottom: 4px; }
  .q-items { width: 100%; border-collapse: collapse; margin-bottom: 12px; }
  .q-items th { background: #1a1a1a; color: #fff; font-size: 10px; text-transform: uppercase; letter-spacing: 0.4px; padding: 6px; text-align: left; }
  .q-items td { border-bottom: 0.5px solid #ccc; padding: 7px 6px; vertical-align: top; }
  .q-items .num { text-align: right; white-space: nowrap; }
  .q-items img { width: 140px; height: 140px; object-fit: contain; background: #fafafa; border: 0.5px solid #ccc; border-radius: 3px; display: block; }
  .q-sub { color: #555; font-size: 11px; margin-top: 2px; white-space: pre-wrap; }
  .q-totals { margin-left: auto; width: 300px; border-collapse: collapse; margin-bottom: 6px; }
  .q-totals td { padding: 5px 6px; font-size: 12px; }
  .q-totals td:last-child { text-align: right; }
  .q-totals tr.grand td { font-size: 15px; font-weight: 700; border-top: 2px solid #1a1a1a; }
  .q-incl { text-align: right; font-size: 11px; color: #444; margin-bottom: 14px; }
  .q-block { margin-bottom: 12px; }
  .q-pre { white-space: pre-wrap; font-size: 11px; color: #333; line-height: 1.5; }
  .q-foot { margin-top: 18px; padding-top: 8px; border-top: 0.5px solid #ccc; font-size: 10px; color: #888; text-align: center; }
`;

const PAY_ROWS = [["accountName", "Account name"], ["bankName", "Bank"], ["accountNumber", "Account no."], ["ifsc", "IFSC"], ["upi", "UPI"]];

const fmtDate = ymd => {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(ymd || ""))) return ymd || "—";
  return new Date(ymd + "T00:00:00Z").toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "numeric", timeZone: "UTC" });
};

function fileSafe(s) {
  return String(s || "").trim().replace(/[^\p{L}\p{M}\p{N}\-]+/gu, "_").replace(/_+/g, "_").replace(/^_|_$/g, "");
}

export function QuoteSheet({ quote, company, pay }) {
  const c = company || {};
  const t = quoteTotals(quote);
  const items = (quote.items || []).filter(it => it.name || Number(it.rate) || Number(it.qty));
  const hasPhotos = items.some(it => it.photo && it.photo.url);
  const anyLineDisc = items.some(it => Number(it.discountPct) > 0);
  const validTill = quote.validDays ? addDays(quote.date, quote.validDays) : "";
  const payRows = PAY_ROWS.filter(([k]) => pay && pay[k]);
  const cust = quote.customer || {};

  return (
    <div className="quote-sheet">
      <div className="q-head">
        <div>
          <img src={INDUSCRAFT_LOGO} alt="Induscraft" style={{ height: 40, objectFit: "contain", display: "block", marginBottom: 8 }} />
          {c.legalName && <div style={{ fontWeight: 700, fontSize: 13 }}>{c.legalName}</div>}
          {c.address && <div className="q-pre" style={{ fontSize: 11 }}>{c.address}</div>}
          <div style={{ fontSize: 11, color: "#444", marginTop: 2 }}>
            {[c.phone, c.email, c.website || "www.induscraft.com"].filter(Boolean).join("  |  ")}
          </div>
          {c.gstin && <div style={{ fontSize: 11, marginTop: 2 }}><b>GSTIN:</b> {c.gstin}</div>}
        </div>
        <div>
          <div className="q-title">QUOTATION</div>
          <table className="q-meta" style={{ marginLeft: "auto", marginTop: 6 }}>
            <tbody>
              <tr><td>Quote no.</td><td style={{ fontWeight: 700 }}>{quote.number || "Draft"}</td></tr>
              <tr><td>Date</td><td>{fmtDate(quote.date)}</td></tr>
              {validTill && <tr><td>Valid till</td><td>{fmtDate(validTill)}</td></tr>}
              {quote.salesperson && <tr><td>Contact</td><td>{quote.salesperson}</td></tr>}
            </tbody>
          </table>
        </div>
      </div>

      <div className="q-parties">
        <div>
          <div className="q-label">Quotation for</div>
          <div style={{ fontWeight: 700, fontSize: 13 }}>{cust.name || "—"}</div>
          {cust.phone && <div>{cust.phone}</div>}
          {cust.email && <div>{cust.email}</div>}
          {cust.address && <div className="q-pre">{cust.address}</div>}
        </div>
      </div>

      <table className="q-items">
        <thead>
          <tr>
            <th style={{ width: 22 }}>#</th>
            {hasPhotos && <th style={{ width: 150 }}>Photo</th>}
            <th>Item</th>
            <th className="num">Qty</th>
            <th className="num">Rate</th>
            {anyLineDisc && <th className="num">Disc.</th>}
            <th className="num">Amount</th>
          </tr>
        </thead>
        <tbody>
          {items.map((it, i) => (
            <tr key={i}>
              <td>{i + 1}</td>
              {hasPhotos && <td>{it.photo && it.photo.url ? <img src={it.photo.url} alt="" /> : null}</td>}
              <td>
                <div style={{ fontWeight: 700 }}>{it.name || "—"}</div>
                {it.wood && <div className="q-sub">Wood / finish: {it.wood}</div>}
                {it.size && <div className="q-sub">Size: {it.size}</div>}
                {it.notes && <div className="q-sub">{it.notes}</div>}
              </td>
              <td className="num">{Number(it.qty) || 0}</td>
              <td className="num">{inr(it.rate, Number(it.rate) % 1 ? 2 : 0)}</td>
              {anyLineDisc && <td className="num">{Number(it.discountPct) > 0 ? `${Number(it.discountPct)}%` : "—"}</td>}
              <td className="num" style={{ fontWeight: 600 }}>{inr(lineAmount(it), lineAmount(it) % 1 ? 2 : 0)}</td>
            </tr>
          ))}
        </tbody>
      </table>

      <table className="q-totals">
        <tbody>
          {t.discount > 0 && <tr><td>Subtotal</td><td>{inr(t.subtotal, t.subtotal % 1 ? 2 : 0)}</td></tr>}
          {t.discount > 0 && <tr><td>Discount{quote.discountType === "percent" ? ` (${Number(quote.discountValue)}%)` : ""}</td><td>− {inr(t.discount, t.discount % 1 ? 2 : 0)}</td></tr>}
          <tr className="grand"><td>Total</td><td>{inr(t.total, t.total % 1 ? 2 : 0)}</td></tr>
        </tbody>
      </table>
      <div className="q-incl">
        <div>{quote.taxIncluded === false ? "GST extra as applicable" : "Prices inclusive of GST"}</div>
        <div>{quote.shippingIncluded === false ? "Shipping charges extra" : "Prices inclusive of shipping"}</div>
      </div>

      {quote.notes && (
        <div className="q-block">
          <div className="q-label">Notes</div>
          <div className="q-pre">{quote.notes}</div>
        </div>
      )}

      {payRows.length > 0 && (
        <div className="q-block">
          <div className="q-label">Bank details</div>
          <table style={{ borderCollapse: "collapse", fontSize: 11 }}>
            <tbody>
              {payRows.map(([k, l]) => <tr key={k}><td style={{ color: "#666", paddingRight: 12 }}>{l}</td><td style={{ fontWeight: 600 }}>{pay[k]}</td></tr>)}
            </tbody>
          </table>
        </div>
      )}

      {quote.terms && (
        <div className="q-block">
          <div className="q-label">Terms &amp; conditions</div>
          <div className="q-pre">{quote.terms}</div>
        </div>
      )}

      <div className="q-foot">This is a quotation, not a tax invoice.</div>
    </div>
  );
}

export default function QuotePrint({ quote, onClose }) {
  const [company, setCompany] = useState(null);
  const [pay, setPay] = useState(null);
  const [err, setErr] = useState("");

  useEffect(() => {
    let alive = true;
    // This quote's store's details (each store can have its own name, GSTIN, address, contact).
    api.fetchCompany().then(r => alive && setCompany((r && r.companies && r.companies[quote.channel]) || {}))
      .catch(e => { if (alive) { setCompany({}); setErr((e && e.message) || "couldn't load company details"); } });
    api.fetchPaymentAccounts().then(r => alive && setPay((r && r.accounts && r.accounts[quote.channel]) || {}))
      .catch(() => alive && setPay({}));
    return () => { alive = false; };
  }, [quote.channel]);

  useEffect(() => {
    const prev = document.title;
    document.title = [fileSafe(quote.number || "Quote"), fileSafe(quote.customer && quote.customer.name), "Quotation"].filter(Boolean).join("_");
    return () => { document.title = prev; };
  }, [quote.number, quote.customer]);

  const missing = company && !company.gstin && !company.legalName;

  return createPortal(
    <div className="print-portal">
      <div className="print-overlay" style={{ position: "fixed", inset: 0, background: "rgba(0,0,0,0.5)", zIndex: 3200, display: "flex", flexDirection: "column" }}>
        <style>{PRINT_STYLE}</style>
        <div className="no-print" style={{ background: "#1a1a1a", padding: "12px 24px", display: "flex", alignItems: "center", gap: 12, flexShrink: 0, flexWrap: "wrap" }}>
          <div style={{ fontSize: 14, fontWeight: 500, color: "white" }}>Quotation {quote.number || ""}</div>
          {err && <span style={{ fontSize: 12, color: "#F09595" }}>{err}</span>}
          {missing && <span style={{ fontSize: 12, color: "#EF9F27" }}>Company name and GSTIN aren't set for {quote.channel === "Wholesale" ? "B2B" : quote.channel} yet (Settings → Company details).</span>}
          <div style={{ flex: 1 }} />
          <button onClick={() => window.print()} disabled={!company || !pay} style={{ fontSize: 13, padding: "7px 18px", borderRadius: 8, border: "none", background: "#27500A", color: "white", cursor: "pointer", fontFamily: "inherit", fontWeight: 500, display: "flex", alignItems: "center", gap: 6, opacity: company && pay ? 1 : 0.6 }}>
            <i className="ti ti-printer" style={{ fontSize: 15 }} /> Print / Save PDF
          </button>
          <button onClick={onClose} style={{ fontSize: 13, padding: "7px 14px", borderRadius: 8, border: "0.5px solid #555", background: "transparent", color: "white", cursor: "pointer", fontFamily: "inherit" }}>Close</button>
        </div>
        <div className="print-scroll" style={{ flex: 1, overflowY: "auto", background: "#e0e0e0", padding: 24 }}>
          <div className="print-area" style={{ background: "white", borderRadius: 8, padding: 32, maxWidth: 800, margin: "0 auto", boxShadow: "0 4px 20px rgba(0,0,0,0.15)" }}>
            {company && pay ? <QuoteSheet quote={quote} company={company} pay={pay} /> : <div style={{ fontSize: 13, color: "#666" }}>Loading…</div>}
          </div>
        </div>
      </div>
    </div>,
    document.body
  );
}
