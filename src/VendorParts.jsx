// Small pieces shared by the Vendors pages.
import { useState } from "react";
import { firstItemImageSrc, formatDeliveryDate, parseDeliveryDate } from "./ui";
import { CHANNELS } from "./data";
import { channelLabel } from "./ui";
import { waLink } from "./waTemplates";
import { PROBLEM_TYPES, statusLabel, vendorMessage } from "./vendorLogic";

export const showDate = v => { const d = parseDeliveryDate(v); return d ? formatDeliveryDate(d) : "—"; };
const TONES = { red: ["#FCEBEB", "#791F1F"], amber: ["#FAEEDA", "#633806"], green: ["#EAF3DE", "#27500A"], gray: ["#F1EFE8", "#444441"] };

export function StatusPill({ status }) {
  const { text, tone } = statusLabel(status);
  return <span className="vn-pill" style={{ background: TONES[tone][0], color: TONES[tone][1] }}>{text}</span>;
}

export function Thumb({ item, size = 48 }) {
  const src = firstItemImageSrc(item);
  return (
    <div className="vn-thumb" style={{ width: size, height: size }}>
      {src ? <img src={src} alt="" loading="lazy" /> : <i className="ti ti-photo" aria-hidden="true" />}
    </div>
  );
}

export function StoreSelect({ value, onChange }) {
  return (
    <select className="vn-input" aria-label="Store" value={value} onChange={e => onChange(e.target.value)}>
      <option value="all">All stores</option>
      {CHANNELS.map(c => <option key={c} value={c}>{channelLabel(c)}</option>)}
    </select>
  );
}

/** Opens WhatsApp with a message listing the rows. Shows nothing without a usable phone number. */
export function AskOnWhatsApp({ vendor, rows, label = "WhatsApp" }) {
  const url = vendor && rows.length ? waLink(vendor.phone, vendorMessage(vendor, rows, showDate)) : null;
  if (!url) return null;
  return <a className="vn-btn" href={url} target="_blank" rel="noreferrer"><i className="ti ti-brand-whatsapp" aria-hidden="true" /> {label}</a>;
}

export function ProblemForm({ item, onSave, onClose }) {
  const [type, setType] = useState(PROBLEM_TYPES[0]);
  const [desc, setDesc] = useState("");
  return (
    <div className="cm-backdrop" onMouseDown={e => { if (e.target === e.currentTarget) onClose(); }} onKeyDown={e => { if (e.key === "Escape") onClose(); }}>
      <div className="cm-card" role="dialog" aria-modal="true" aria-label="Log a problem">
        <div className="cm-title">Log a problem</div>
        <div className="cm-msg">{item.name}</div>
        <div className="vn-form">
          <select className="vn-input" aria-label="Type of problem" autoFocus value={type} onChange={e => setType(e.target.value)}>
            {PROBLEM_TYPES.map(t => <option key={t}>{t}</option>)}
          </select>
          <textarea className="vn-input" aria-label="What happened" rows={3} maxLength={500} value={desc} onChange={e => setDesc(e.target.value)} placeholder="What happened?" />
        </div>
        <div className="cm-actions">
          <button className="cm-btn" onClick={onClose}>Cancel</button>
          <button className="cm-btn primary" disabled={!desc.trim()} onClick={() => onSave({ type, desc: desc.trim() })}>Save problem</button>
        </div>
      </div>
    </div>
  );
}
