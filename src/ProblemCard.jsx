// One problem and its next step. Used on Vendors > Problems and on the order tracker.
import { useState } from "react";
import { inr } from "./DetailPanel";
import { formatDeliveryDate, parseDeliveryDate, startOfToday } from "./ui";
import { ACTIONS, changeItem, customerDateAtRisk, itemKey, withClosed, withDecision, withProblemAmount, withProblemPhoto, withStillWrong } from "./vendorLogic";
import { AddPhotos, CallVendor, MessageVendor, PhotoRow, showDate } from "./VendorParts";

const CLOSED = { fixed: "Fixed", accepted: "Kept, with a deduction", allowed: "Let through by admin" };
const daysOpen = flag => {
  const from = parseDeliveryDate(flag.date);
  const n = from ? Math.max(0, Math.round((startOfToday() - from) / 86400000)) : 0;
  return n === 0 ? "since today" : `for ${n} day${n === 1 ? "" : "s"}`;
};

// The small form under the buttons. Each one says which fields it needs.
const FORMS = {
  repair: { title: ACTIONS.repair.label, date: "Ready by", save: "Save" },
  remake: { title: ACTIONS.remake.label, hint: "The item goes back to being made. Finishing and QC are done again.", date: "Ready by", save: "Save" },
  own: { title: ACTIONS.own.label, date: "Ready by", amount: "Repair cost (₹)", save: "Save" },
  still: { title: "Still wrong", note: "What is still wrong?", date: "New date", save: "Save" },
  accepted: { title: "Keep it, with a deduction", amount: "Deduct from vendor (₹)", needAmount: true, note: "Note", save: "Keep and release" },
  allowed: { title: "Let it through", note: "Reason", needNote: true, save: "Let it through" },
};

export default function ProblemCard({ order, item, flag, vendor, role, by, onChange, onSaveLang, showItem, onOrderClick }) {
  const [form, setForm] = useState(null);
  const [data, setData] = useState({ date: "", note: "", amount: "" });
  const open = flag.status === "open";
  const admin = role === "admin", canDecide = admin || role === "operations", canCheck = canDecide || role === "qc";
  const withVendorNow = flag.action === "repair" || flag.action === "remake";
  const save = (change, label) => onChange(changeItem(itemKey(item), change, label));
  const show = f => { setForm(f === form ? null : f); setData({ date: f === "still" ? "" : flag.fixBy || "", note: "", amount: flag.amount || "" }); };
  const set = (k, v) => setData(d => ({ ...d, [k]: v }));
  const F = FORMS[form];
  const amount = Number(data.amount) || 0;
  const ready = F && (!F.needAmount || amount > 0) && (!F.needNote || data.note.trim());

  function submit(e) {
    e.preventDefault();
    if (!ready) return;
    const note = data.note.trim();
    if (form === "still") save(i => withStillWrong(i, flag, { note, fixBy: data.date, by }), "Problem: still wrong");
    else if (form === "accepted" || form === "allowed") save(i => withClosed(i, flag, { status: form, note, amount: form === "accepted" ? amount : 0, by }), `Problem: ${CLOSED[form].toLowerCase()}`);
    else save(i => {
      const next = withDecision(i, flag, { action: form, fixBy: data.date, by });
      return form === "own" && admin && amount ? withProblemAmount(next, flag, amount) : next;
    }, `Problem: ${ACTIONS[form].label.toLowerCase()}`);
    setForm(null);
  }

  const button = (id, label, cls = "") => <button className={`vn-btn ${cls}`} aria-expanded={form === id} onClick={() => show(id)}>{label}</button>;
  return (
    <div className="vn-card vn-pcard" data-testid="problem-card">
      <div className="vn-tags">
        <span className={`vn-pill ${open ? "red" : "gray"}`}>{flag.type || "Problem"}</span>
        <span className="vn-sub">{open ? `Open ${daysOpen(flag)}` : `${CLOSED[flag.status] || "Noted"}${flag.closedBy ? ` by ${flag.closedBy}` : ""}`}</span>
        {customerDateAtRisk(item, flag) && <span className="vn-pill amber">Customer's date {showDate(item.currentDelivery)} is at risk</span>}
      </div>
      {showItem && <div className="vn-sub"><b>{item.name}</b> · <button className="vn-link" onClick={() => onOrderClick(order._id)}>{order.id}</button>{vendor && ` · ${vendor.name}`} · found at {flag.stage || "—"}</div>}
      <div className="vn-pdesc">{flag.desc}</div>
      {(open || (flag.photoFiles || []).length > 0) && (
        <div className="vn-photos"><PhotoRow photos={flag.photoFiles || []} />{open && canCheck && <AddPhotos onPhoto={p => onChange(changeItem(itemKey(item), i => withProblemPhoto(i, flag, p), "Problem photo"))} />}</div>
      )}
      {open && <div className="vn-next">{
        !flag.action ? (canDecide ? "Decide who puts it right:" : "Waiting for operations to decide who puts it right.")
          : `${ACTIONS[flag.action] ? ACTIONS[flag.action].doing : ""}${flag.fixBy ? `, by ${showDate(flag.fixBy)}` : ", no date yet"}${flag.readyAt ? ". They say it is ready: check it." : "."}`}
      </div>}
      {flag.closeNote && <div className="vn-sub">{flag.closeNote}</div>}
      {admin && Number(flag.amount) > 0 && <div className="vn-sub">{flag.action === "own" ? "Repair cost" : "Deduction"}: {inr(flag.amount)}</div>}
      {open && canCheck && (
        <div className="vn-actions vn-left">
          {!flag.action && canDecide && <>
            {item.vendorId && button("repair", ACTIONS.repair.label)}
            {item.vendorId && button("remake", ACTIONS.remake.label)}
            {button("own", ACTIONS.own.label)}
          </>}
          {flag.action && <>
            <button className="vn-btn good" onClick={() => save(i => withClosed(i, flag, { status: "fixed", by }), "Problem: checked and fixed")}>Checked, it's fixed</button>
            {button("still", "Still wrong")}
            {canDecide && button(flag.action, "Change date")}
            {canDecide && <button className="vn-btn" onClick={() => show(flag.action === "own" ? "repair" : "own")} hidden={flag.action === "own" && !item.vendorId}>{flag.action === "own" ? ACTIONS.repair.label : ACTIONS.own.label} instead</button>}
          </>}
          {withVendorNow && <><CallVendor vendor={vendor} /><MessageVendor vendor={vendor} rows={[{ order, item }]} kind="problem" onSaveLang={onSaveLang} /></>}
          {admin && item.vendorId && button("accepted", "Keep with deduction")}
          {admin && button("allowed", "Let it through")}
        </div>
      )}
      {F && open && (
        <form className="vn-inline" onSubmit={submit}>
          <b>{F.title}</b>
          {F.hint && <span className="vn-sub">{F.hint}</span>}
          {F.date && <label>{F.date}<input className="vn-input" type="date" value={data.date} onChange={e => set("date", e.target.value)} /></label>}
          {F.amount && admin && <label>{F.amount}<input className="vn-input" type="number" min="0" value={data.amount} onChange={e => set("amount", e.target.value)} /></label>}
          {F.note && <label className="wide">{F.note}<input className="vn-input" maxLength={300} value={data.note} onChange={e => set("note", e.target.value)} /></label>}
          <button className="vn-btn primary" type="submit" disabled={!ready}>{F.save}</button>
        </form>
      )}
      {(flag.log || []).length > 1 && (
        <details className="vn-log"><summary>History</summary>
          {flag.log.map((l, n) => <div key={n} className="vn-sub">{formatDeliveryDate(new Date(l.at))} · {l.text}{l.by && ` · ${l.by}`}</div>)}
        </details>
      )}
    </div>
  );
}
