import { useState } from "react";
import * as api from "./api";
import { TEMPLATES, messageFor, waLink } from "./waTemplates";

// Pick a ready-made message, edit it if needed, and open it in the person's own WhatsApp.
// When the message is for a lead (dealId), the lead's log notes "WhatsApp sent: <message>" and it
// counts as contact today (so the 7-day stale close won't fire on a lead that was messaged).
//
// props:
//   phone       customer's phone (no phone -> a note instead of the button)
//   ctx         { name, channel, enquiry, rep, quote } for the message text (see waTemplates.js)
//   dealId      lead to note it on, or null
//   only        template ids to offer (default: all; quote ones only when there is a quote)
//   initial     template id selected first
//   onSent(deal) called after the lead was updated (deal = updated lead, or null)
//   onClose     hides the panel
export default function WhatsAppPanel({ phone, ctx, dealId, only, initial, onSent, onClose }) {
  const list = TEMPLATES.filter(t => (!only || only.includes(t.id)) && (!t.needsQuote || ctx.quote || (only && only.includes(t.id))));
  const first = (initial && list.find(t => t.id === initial)) || list[0];
  const [tpl, setTpl] = useState(first ? first.id : "checkin");
  const [text, setText] = useState(() => messageFor(first ? first.id : "checkin", ctx));
  const [edited, setEdited] = useState(false);
  const [note, setNote] = useState("");
  const link = waLink(phone, text);

  function pick(id) {
    setTpl(id);
    setText(messageFor(id, ctx));
    setEdited(false);
  }

  async function sent() {
    // The link opens WhatsApp in a new tab on its own (a plain link, so pop-up blockers allow it);
    // this only notes it on the lead.
    if (!dealId) { setNote("Opened in WhatsApp."); if (onSent) onSent(null); return; }
    try {
      const deal = await api.logDealWhatsApp(dealId, edited ? "custom" : tpl);
      setNote("Opened in WhatsApp. Noted on the lead.");
      api.nudgesChanged();
      if (onSent) onSent(deal);
    } catch (e) {
      setNote(`Opened in WhatsApp, but couldn't note it on the lead: ${(e && e.message) || "unknown error"}`);
    }
  }

  return (
    <div className="wa-panel" style={{ marginTop: 10, padding: "10px 12px", borderRadius: 10, background: "#F3FBF0", border: "0.5px solid #B6DDA0" }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 8, gap: 8 }}>
        <div style={{ fontSize: 12, fontWeight: 500, color: "#1E4D0F", display: "flex", alignItems: "center", gap: 5 }}>
          <i className="ti ti-brand-whatsapp" style={{ fontSize: 15 }} aria-hidden="true" /> WhatsApp message
        </div>
        {onClose && <button type="button" onClick={onClose} aria-label="Close WhatsApp message" style={{ background: "none", border: "none", cursor: "pointer", color: "var(--color-text-secondary)", fontSize: 16, padding: 0 }}><i className="ti ti-x" /></button>}
      </div>
      {list.length > 1 && (
        <div role="group" aria-label="Message" style={{ display: "flex", gap: 6, flexWrap: "wrap", marginBottom: 8 }}>
          {list.map(t => (
            <button key={t.id} type="button" onClick={() => pick(t.id)} aria-pressed={tpl === t.id}
              style={{ fontSize: 11.5, padding: "4px 10px", borderRadius: 14, cursor: "pointer", fontFamily: "inherit",
                border: tpl === t.id ? "0.5px solid #3B7D23" : "0.5px solid var(--color-border-secondary)",
                background: tpl === t.id ? "#DDF0D2" : "var(--color-background-primary)", color: tpl === t.id ? "#1E4D0F" : "var(--color-text-primary)", fontWeight: tpl === t.id ? 500 : 400 }}>
              {t.label}
            </button>
          ))}
        </div>
      )}
      <textarea value={text} onChange={e => { setText(e.target.value); setEdited(true); }} aria-label="Message text" rows={6}
        style={{ width: "100%", boxSizing: "border-box", fontSize: 12.5, lineHeight: 1.45, padding: "8px 10px", borderRadius: 8, border: "0.5px solid var(--color-border-secondary)", background: "var(--color-background-primary)", color: "var(--color-text-primary)", fontFamily: "inherit", resize: "vertical" }} />
      <div style={{ display: "flex", gap: 8, alignItems: "center", marginTop: 8, flexWrap: "wrap" }}>
        {link ? (
          <a href={link} target="_blank" rel="noopener noreferrer" onClick={sent}
            style={{ fontSize: 12, padding: "6px 14px", borderRadius: 8, background: "#25D366", color: "white", textDecoration: "none", fontWeight: 500, display: "inline-flex", alignItems: "center", gap: 5 }}>
            <i className="ti ti-brand-whatsapp" style={{ fontSize: 14 }} aria-hidden="true" /> Open in WhatsApp
          </a>
        ) : (
          <span style={{ fontSize: 12, color: "#791F1F" }}>No phone number saved, so WhatsApp can't open. Add the number first.</span>
        )}
        {note && <span role="status" style={{ fontSize: 11.5, color: "var(--color-text-secondary)" }}>{note}</span>}
      </div>
    </div>
  );
}
