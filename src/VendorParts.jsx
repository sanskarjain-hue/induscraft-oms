// Small pieces shared by the Vendors pages.
import { useEffect, useMemo, useState } from "react";
import { channelLabel, firstItemImageSrc, formatDeliveryDate, parseDeliveryDate } from "./ui";
import { CHANNELS } from "./data";
import { waLink } from "./waTemplates";
import { useUploads, PendingTiles } from "./useUploads";
import { LANGS, MESSAGES, langOf, vendorMessage } from "./vendorMessages";
import { PROBLEM_TYPES, deliveryRisk, openProblems, statusLabel } from "./vendorLogic";

export const showDate = v => { const d = parseDeliveryDate(v); return d ? formatDeliveryDate(d) : "—"; };
const TONES = { red: ["#FCEBEB", "#791F1F"], amber: ["#FAEEDA", "#633806"], green: ["#EAF3DE", "#27500A"], gray: ["#F1EFE8", "#444441"] };

export function StatusPill({ status }) {
  const { text, tone } = statusLabel(status);
  return <span className="vn-pill" style={{ background: TONES[tone][0], color: TONES[tone][1] }}>{text}</span>;
}

/** Says when the customer's date is at risk, and whether the customer knows. */
export function RiskPill({ item }) {
  const risk = deliveryRisk(item);
  if (!risk) return null;
  return <span className="vn-pill amber">Customer's date {showDate(item.currentDelivery)} at risk{risk.told ? ` · customer told${risk.told.by ? ` by ${risk.told.by}` : ""}` : ""}</span>;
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

export function Dialog({ title, onClose, children }) {
  return (
    <div className="cm-backdrop" onMouseDown={e => { if (e.target === e.currentTarget) onClose(); }} onKeyDown={e => { if (e.key === "Escape") onClose(); }}>
      <div className="cm-card vn-dialog" role="dialog" aria-modal="true" aria-label={title}>
        <div className="cm-title">{title}</div>
        {children}
      </div>
    </div>
  );
}

// ── WhatsApp ──
// Photos can't go in a WhatsApp link. On a phone the share sheet can send them, so they are fetched when
// the message opens: the share sheet only opens straight from a tap, with the files already at hand.
function useShareablePhotos(urls) {
  const [files, setFiles] = useState([]);
  const key = urls.join("|");
  useEffect(() => {
    let stopped = false;
    setFiles([]);
    if (!key || !navigator.canShare) return undefined;
    Promise.all(key.split("|").map(async (url, n) => {
      try {
        const blob = await (await fetch(url)).blob();
        return blob.type.startsWith("image/") ? new File([blob], `photo-${n + 1}.${blob.type.split("/")[1]}`, { type: blob.type }) : null;
      } catch { return null; }
    })).then(list => {
      const ok = list.filter(Boolean);
      if (!stopped && ok.length && navigator.canShare({ files: ok })) setFiles(ok);
    });
    return () => { stopped = true; };
  }, [key]);
  return files;
}
const webUrl = p => (p && /^https?:/.test(p.url || "") && !/pdf/i.test(p.type || "") ? p.url : null);

function MessageDialog({ vendor, rows, kind, onSaveLang, onClose }) {
  const [lang, setLang] = useState(langOf(vendor));
  const [type, setType] = useState(kind);
  const full = useMemo(() => rows.map(r => ({ due: r.item.committedDate || "", daysLate: r.status && r.status.key === "late" ? r.status.days : 0, problems: openProblems(r.item), ...r })), [rows]);
  const [text, setText] = useState(() => vendorMessage(kind, lang, vendor, full));
  const change = (nextType, nextLang) => { setType(nextType); setLang(nextLang); setText(vendorMessage(nextType, nextLang, vendor, full)); };
  const urls = full.flatMap(r => (type === "problem" ? r.problems.flatMap(p => (p.photoFiles || []).map(webUrl)) : [webUrl((r.item.images || [])[0])])).filter(Boolean).slice(0, 10);
  const files = useShareablePhotos(urls);
  const hasNote = type === "problem" && lang !== "en" && full.some(r => r.problems.some(p => p.desc));
  return (
    <Dialog title={`Message ${vendor.name}`} onClose={onClose}>
      <div className="vn-form">
        <select className="vn-input" aria-label="Message" value={type} onChange={e => change(e.target.value, lang)}>
          {MESSAGES.filter(m => m.id !== "problem" || full.some(r => r.problems.length)).map(m => <option key={m.id} value={m.id}>{m.label}</option>)}
        </select>
        <div className="vn-chips" role="group" aria-label="Language">
          {LANGS.map(l => <button key={l.id} aria-pressed={lang === l.id} onClick={() => change(type, l.id)}>{l.label}</button>)}
        </div>
        {onSaveLang && lang !== langOf(vendor) && <button className="vn-link vn-small" onClick={() => onSaveLang(vendor.id, { lang })}>Always use this for {vendor.name}</button>}
        <textarea className="vn-input" aria-label="Message text" rows={10} value={text} onChange={e => setText(e.target.value)} />
        {hasNote && <div className="vn-sub">The note is sent as it was typed. Change it to Hindi here if needed.</div>}
      </div>
      <div className="cm-actions">
        <button className="cm-btn" onClick={onClose}>Close</button>
        {files.length > 0 && <button className="cm-btn" onClick={() => navigator.share({ files, text }).catch(() => {})}>Share with {files.length} photo{files.length === 1 ? "" : "s"}</button>}
        <a className="cm-btn primary" href={waLink(vendor.phone, text)} target="_blank" rel="noreferrer">Open WhatsApp</a>
      </div>
    </Dialog>
  );
}

/** Opens a ready message to the vendor about these rows. Shows nothing without a usable phone number. */
export function MessageVendor({ vendor, rows, kind = "status", label = "WhatsApp", onSaveLang }) {
  const [open, setOpen] = useState(false);
  if (!vendor || !rows.length || !waLink(vendor.phone, "")) return null;
  return (
    <>
      <button className="vn-btn" onClick={() => setOpen(true)}><i className="ti ti-brand-whatsapp" aria-hidden="true" /> {label}</button>
      {open && <MessageDialog vendor={vendor} rows={rows} kind={kind} onSaveLang={onSaveLang} onClose={() => setOpen(false)} />}
    </>
  );
}

export function CallVendor({ vendor }) {
  const number = String((vendor && vendor.phone) || "").replace(/[^\d+]/g, "");
  return number ? <a className="vn-btn" href={`tel:${number}`}><i className="ti ti-phone" aria-hidden="true" /> Call</a> : null;
}

// ── Problems ──
export function AddPhotos({ onPhoto, label = "Add photos" }) {
  const uploads = useUploads((_scope, photo) => onPhoto(photo));
  return (
    <>
      <PendingTiles items={uploads.pending} onRetry={uploads.retry} onDismiss={uploads.dismiss} size={56} />
      <label className="vn-btn vn-upload"><i className="ti ti-camera" aria-hidden="true" /> {label}
        <input type="file" accept="image/*" multiple onChange={e => { uploads.addFiles("problem", e.target.files); e.target.value = ""; }} />
      </label>
    </>
  );
}
export function PhotoRow({ photos }) {
  return photos.filter(p => p.url).map((p, n) => <a key={n} href={p.url} target="_blank" rel="noreferrer"><img className="vn-photo" src={p.url} alt={`Photo ${n + 1} of the problem`} loading="lazy" /></a>);
}

export function ProblemForm({ item, onSave, onClose }) {
  const [type, setType] = useState(PROBLEM_TYPES[0]);
  const [desc, setDesc] = useState("");
  const [photos, setPhotos] = useState([]);
  return (
    <Dialog title="Log a problem" onClose={onClose}>
      <div className="cm-msg">{item.name}</div>
      <div className="vn-form">
        <select className="vn-input" aria-label="Type of problem" autoFocus value={type} onChange={e => setType(e.target.value)}>
          {PROBLEM_TYPES.map(t => <option key={t}>{t}</option>)}
        </select>
        <textarea className="vn-input" aria-label="What is wrong" rows={3} maxLength={500} value={desc} onChange={e => setDesc(e.target.value)} placeholder="What is wrong? This note goes to the vendor, so Hindi is fine." />
        <div className="vn-photos"><PhotoRow photos={photos} /><AddPhotos onPhoto={p => setPhotos(list => [...list, p])} /></div>
        <div className="vn-sub">The item can't move on until this is fixed.</div>
      </div>
      <div className="cm-actions">
        <button className="cm-btn" onClick={onClose}>Cancel</button>
        <button className="cm-btn primary" disabled={!desc.trim()} onClick={() => onSave({ type, desc: desc.trim(), photoFiles: photos })}>Save problem</button>
      </div>
    </Dialog>
  );
}
