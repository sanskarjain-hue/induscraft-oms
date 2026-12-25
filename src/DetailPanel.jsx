// "Click a number to see what's behind it."
//
// <Drill> makes any figure clickable (mouse, Enter or Space) and marks it with a hover line.
// <DetailPanel> is the panel that opens: a slide-in from the right on desktop, a bottom sheet
// on phones. It lists the rows behind the figure and adds them up in the footer, so the
// footer total is always the same number that was clicked.
//
// A drill spec (what a screen keeps in state and spreads into <DetailPanel>):
//   { title, subtitle?, note?, columns, rows, empty?, unit?: ["order", "orders"], onRowClick?, rowHref? }
//   or { title, subtitle?, columns, load: () => Promise<{ rows, note? }> } to fetch rows.
// columns: [{ key, label, align?: "right", money?: true, sum?: true, render?: row => node, wide?: true }]
//   wide: hidden on phones, so the amount column stays on screen.
// rowHref: row => the address the row opens (links.jsx), or null. Makes the row a link that can open in a new tab.
// A row needs a unique `key` (or `id`).
// Reports can reuse this the same way: build a spec, put it in state, render the panel.
import { useEffect, useState } from "react";
import { Go, rowLink } from "./links";

const MUTED = { color: "var(--color-text-secondary)" };
export const inr = n => "₹" + Math.round(Number(n) || 0).toLocaleString("en-IN");
const keyOf = (r, i) => r.key ?? r.id ?? r._id ?? i;

export function Drill({ onClick, label, children, style, block = false, chevron = false }) {
  if (!onClick) return children;
  const Tag = block ? "div" : "span";
  return (
    <Tag role="button" tabIndex={0} aria-label={label} title={label} className={block ? "drill drill-block" : "drill"}
      onClick={e => { e.stopPropagation(); onClick(); }}
      onKeyDown={e => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); e.stopPropagation(); onClick(); } }}
      style={style}>
      {children}
      {chevron && <i className="ti ti-chevron-right drill-chev" aria-hidden="true" />}
    </Tag>
  );
}

function cell(col, row) {
  if (col.render) return col.render(row);
  const v = row[col.key];
  if (col.money) return v === null || v === undefined || v === "" ? "—" : inr(v);
  return v === null || v === undefined || v === "" ? "—" : v;
}

export function DetailPanel({ title, subtitle, note, columns, rows: givenRows, load, empty, unit, onRowClick, rowHref, onClose }) {
  const [loaded, setLoaded] = useState(null);
  const [err, setErr] = useState("");

  useEffect(() => {
    if (!load) return undefined;
    let live = true;
    setLoaded(null); setErr("");
    load().then(d => { if (live) setLoaded(d); }).catch(e => { if (live) setErr((e && e.message) || "Couldn't load the details."); });
    return () => { live = false; };
  }, [load]);

  useEffect(() => {
    const onKey = e => { if (e.key === "Escape") onClose(); };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  const rows = load ? (loaded ? loaded.rows : null) : givenRows || [];
  const shownNote = (loaded && loaded.note) || note;
  const sums = rows ? columns.filter(c => c.sum).map(c => ({ c, total: rows.reduce((s, r) => s + (Number(r[c.key]) || 0), 0) })) : [];
  const plural = n => (n === 1 ? "row" : "rows");

  return (
    <div className="detail-backdrop" onClick={onClose}>
      <div className="detail-panel" role="dialog" aria-modal="true" aria-label={title} onClick={e => e.stopPropagation()}>
        <div style={{ padding: "14px 18px", borderBottom: "0.5px solid var(--color-border-tertiary)", display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: 10 }}>
          <div style={{ minWidth: 0 }}>
            <div style={{ fontSize: 16, fontWeight: 600 }}>{title}</div>
            {subtitle && <div style={{ fontSize: 12, ...MUTED, marginTop: 2 }}>{subtitle}</div>}
          </div>
          <button onClick={onClose} aria-label="Close" style={{ background: "none", border: "none", cursor: "pointer", color: "var(--color-text-secondary)", fontSize: 20, padding: 2 }}><i className="ti ti-x" /></button>
        </div>

        <div style={{ overflow: "auto", flex: 1, padding: "4px 18px 8px" }}>
          {err && <div role="alert" style={{ fontSize: 13, color: "#C0392B", background: "#FCEBEB", padding: "8px 12px", borderRadius: 8, border: "0.5px solid #f09595", margin: "10px 0" }}>{err}</div>}
          {!rows && !err && <div style={{ fontSize: 13, ...MUTED, padding: "24px 0", textAlign: "center" }}>Loading…</div>}
          {shownNote && rows && <div style={{ fontSize: 12, ...MUTED, padding: "10px 0 2px" }}>{shownNote}</div>}
          {rows && rows.length === 0 && <div style={{ fontSize: 13, ...MUTED, padding: "24px 0", textAlign: "center" }}>{empty || "Nothing to show."}</div>}
          {rows && rows.length > 0 && (
            <table className="detail-table" style={{ width: "100%", borderCollapse: "collapse", fontSize: 13 }}>
              <thead>
                <tr>
                  {columns.map(c => (
                    <th key={c.key} className={c.wide ? "detail-wide" : undefined} style={{ textAlign: c.align || (c.money ? "right" : "left"), fontSize: 11, fontWeight: 500, ...MUTED, padding: "10px 6px 6px", borderBottom: "0.5px solid var(--color-border-tertiary)", whiteSpace: "nowrap" }}>{c.label}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {rows.map((r, i) => {
                  const click = onRowClick && !r.noClick ? () => onRowClick(r) : null;
                  const href = click && rowHref ? rowHref(r) : null;
                  return (
                    <tr key={keyOf(r, i)} className={click ? "detail-row-click" : undefined} {...(href ? rowLink(href, click) : { onClick: click || undefined })}
                      tabIndex={click && !href ? 0 : undefined} onKeyDown={click && !href ? e => { if (e.key === "Enter") click(); } : undefined}>
                      {columns.map((c, n) => (
                        <td key={c.key} className={c.wide ? "detail-wide" : undefined} style={{ textAlign: c.align || (c.money ? "right" : "left"), padding: "8px 6px", borderBottom: "0.5px solid var(--color-border-tertiary)", verticalAlign: "top", whiteSpace: c.money ? "nowrap" : undefined }}>{href && n === 0 ? <Go to={href} onGo={click}>{cell(c, r)}</Go> : cell(c, r)}</td>
                      ))}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}
        </div>

        {rows && rows.length > 0 && (
          <div data-testid="detail-footer" style={{ padding: "10px 18px", borderTop: "0.5px solid var(--color-border-tertiary)", display: "flex", justifyContent: "space-between", gap: 10, flexWrap: "wrap", fontSize: 13, background: "var(--color-background-secondary)" }}>
            <span>{rows.length} {unit ? (rows.length === 1 ? unit[0] : unit[1]) : plural(rows.length)}</span>
            <span style={{ display: "flex", gap: 14, flexWrap: "wrap" }}>
              {sums.map(({ c, total }) => <span key={c.key}><span style={MUTED}>{c.sumLabel || c.label}:</span> <b data-sum={c.key}>{inr(total)}</b></span>)}
            </span>
          </div>
        )}
      </div>
    </div>
  );
}
