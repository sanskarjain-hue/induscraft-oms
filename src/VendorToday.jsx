// Vendors > Today: which vendors to ring, what to collect and check, and what still needs a vendor.
import { useMemo, useState } from "react";
import { channelLabel, SectionTitle } from "./ui";
import { inr } from "./DetailPanel";
import { Go, orderHref, vendorHref } from "./links";
import { STAGES } from "./data";
import { useSticky } from "./sticky";
import { suggestVendorForItem } from "./vendorSuggest";
import { changeItem, itemKey, missedCalls, todayLists, withCall, withCheckedOk, withProblem, withStillWrong, withVendor, vendorFixes } from "./vendorLogic";
import { CallVendor, MessageVendor, ProblemForm, RiskPill, StoreSelect, Thumb, showDate } from "./VendorParts";

const SAID = { ontrack: "On track", newdate: "New date", ready: "Ready" };
const rowKey = r => `${r.order._id}-${itemKey(r.item)}`;
const plural = (n, w) => `${n} ${w}${n === 1 ? "" : "s"}`;

function byVendor(rows, vendors) {
  const groups = new Map();
  for (const r of rows) {
    const id = String(r.item.vendorId);
    if (!groups.has(id)) groups.set(id, { id, vendor: vendors.find(v => String(v.id) === id) || null, rows: [] });
    groups.get(id).rows.push(r);
  }
  const list = [...groups.values()];
  for (const g of list) { g.rows.sort((a, b) => b.daysLate - a.daysLate); g.worst = g.rows[0].daysLate; }
  // Longest late first; vendors already tried today go to the end.
  return list.sort((a, b) => tried(a) - tried(b) || b.worst - a.worst);
}
const triedToday = r => { const c = (r.item.vendorCalls || []).at(-1); return !!c && c.result === "noanswer" && new Date(c.at).toDateString() === new Date().toDateString(); };
const tried = g => (g.rows.every(triedToday) ? 1 : 0);

function messageKind(rows) {
  if (rows.every(r => r.problems.length)) return "problem";
  if (rows.every(r => r.daysLate > 0)) return "late";
  if (rows.every(r => !r.due && !(r.item.vendorCalls || []).length)) return "new";
  return "status";
}

function ItemInfo({ row, onOrderClick, children }) {
  const { order, item } = row;
  return (
    <>
      <Thumb item={item} size={56} />
      <div className="vn-main">
        <div className="vn-name">{item.name || "Item"}{(Number(item.qty) || 1) > 1 && ` × ${item.qty}`}</div>
        <div className="vn-sub"><Go className="vn-link" to={orderHref(order._id)} onGo={() => onOrderClick(order._id)}>{order.id}</Go> · {channelLabel(order.channel)}{row.due && ` · promised ${showDate(row.due)}`}</div>
        {children && <div className="vn-tags">{children}</div>}
      </div>
    </>
  );
}

function CallRow({ row, onCall, onProblem, onOrderClick }) {
  const [date, setDate] = useState(null); // null = closed
  const missed = missedCalls(row.item);
  // "On track" only makes sense for a date that hasn't passed.
  const canBeOnTrack = !!row.due && row.daysLate === 0;
  return (
    <div className="vn-item" data-testid="call-row">
      <ItemInfo row={row} onOrderClick={onOrderClick}>
        <span className={`vn-pill ${row.reason.tone}`}>{row.reason.text}</span>
        {missed > 0 && <span className="vn-sub">No answer {missed === 1 ? "once" : `${missed} times`}</span>}
        {(row.item.dateMoves || []).length > 0 && <span className="vn-sub">Date moved {row.item.dateMoves.length === 1 ? "once" : `${row.item.dateMoves.length} times`}</span>}
        <RiskPill item={row.item} />
      </ItemInfo>
      <div className="vn-actions">
        {date === null ? <>
          {canBeOnTrack && <button className="vn-btn" onClick={() => onCall([row], "ontrack")}>On track</button>}
          <button className="vn-btn" onClick={() => setDate("")}>{row.due ? "New date" : "Set date"}</button>
          <button className="vn-btn good" onClick={() => onCall([row], "ready")}>Ready</button>
          {!row.problems.length && <button className="vn-btn" onClick={() => onProblem(row)}>Problem</button>}
        </> : <>
          <input className="vn-input" type="date" aria-label="Date the vendor promised" autoFocus value={date} onChange={e => setDate(e.target.value)} />
          <button className="vn-btn primary" disabled={!date || date === row.due} onClick={() => { onCall([row], "newdate", date); setDate(null); }}>Save date</button>
          <button className="vn-btn" onClick={() => setDate(null)}>Cancel</button>
        </>}
      </div>
    </div>
  );
}

export default function VendorToday({ orders, vendors, role, currentUser, undecided, onUpdateOrder, onOrderClick, onVendorClick, onOpenProblems, onUpdateVendor }) {
  const [store, setStore] = useSticky("vendortoday", "store", "all");
  const [problem, setProblem] = useState(null);
  const by = currentUser?.name || "";
  const lists = useMemo(() => todayLists(store === "all" ? orders : orders.filter(o => o.channel === store)), [orders, store]);
  const calls = byVendor(lists.call, vendors), collect = byVendor(lists.collect, vendors);
  const save = (row, change, label) => onUpdateOrder(changeItem(itemKey(row.item), change, label), row.order._id);

  // One save per order, also when the call was about several items on it.
  function onCall(rows, result, date) {
    const perOrder = new Map();
    for (const r of rows) perOrder.set(r.order._id, [...(perOrder.get(r.order._id) || []), itemKey(r.item)]);
    const label = result === "noanswer" ? "Vendor call: no answer" : `Vendor call: ${SAID[result].toLowerCase()}`;
    for (const [id, keys] of perOrder) onUpdateOrder(changeItem(keys, i => withCall(i, result, { by, date }), label), id);
  }
  const vendorName = g => (g.vendor ? <Go className="vn-toggle" to={vendorHref(g.vendor.id)} onGo={() => onVendorClick(g.vendor.id)}>{g.vendor.name}</Go> : <span className="vn-toggle">Vendor no longer in the list</span>);

  return (
    <div>
      <div className="vn-head"><h1>Today</h1><div className="vn-filters"><StoreSelect value={store} onChange={setStore} /></div></div>
      {undecided > 0 && (
        <button className="vn-banner" onClick={onOpenProblems}><i className="ti ti-alert-triangle" aria-hidden="true" /> {plural(undecided, "problem")} to decide. Who puts {undecided === 1 ? "it" : "them"} right?</button>
      )}

      <SectionTitle>Vendors to call ({calls.length})</SectionTitle>
      {calls.map(g => (
        <section key={g.id} className="vn-group" data-testid="call-group">
          <header>
            {vendorName(g)}
            <span className="vn-sub">{[g.vendor && g.vendor.contact, plural(g.rows.length, "item")].filter(Boolean).join(" · ")}{tried(g) ? " · tried today" : ""}</span>
            <span className="vn-spacer" />
            <CallVendor vendor={g.vendor} />
            <MessageVendor vendor={g.vendor} rows={g.rows} kind={messageKind(g.rows)} onSaveLang={onUpdateVendor} />
            <button className="vn-btn" onClick={() => onCall(g.rows, "noanswer")}>No answer</button>
          </header>
          {g.rows.map(r => <CallRow key={rowKey(r)} row={r} onCall={onCall} onProblem={setProblem} onOrderClick={onOrderClick} />)}
        </section>
      ))}
      {calls.length === 0 && <div className="vn-empty">No vendor needs a call today.</div>}

      <div className="vn-gap" /><SectionTitle>To collect and check ({lists.collect.length})</SectionTitle>
      {collect.map(g => (
        <section key={g.id} className="vn-group" data-testid="collect-group">
          <header>
            {vendorName(g)}<span className="vn-sub">{[g.vendor && g.vendor.location, plural(g.rows.length, "item")].filter(Boolean).join(" · ")}</span><span className="vn-spacer" />
            <CallVendor vendor={g.vendor} /><MessageVendor vendor={g.vendor} rows={g.rows} kind="pickup" onSaveLang={onUpdateVendor} />
          </header>
          {g.rows.map(r => {
            const fixes = vendorFixes(r.item);
            return (
              <div key={rowKey(r)} className="vn-item" data-testid="collect-row">
                <ItemInfo row={r} onOrderClick={onOrderClick}>
                  {fixes.length ? <span className="vn-sub">Check the fix: {fixes.map(f => f.desc || f.type).join("; ")}</span> : <span className="vn-sub">Check size, wood, joints and count</span>}
                </ItemInfo>
                <div className="vn-actions">
                  <button className="vn-btn good" onClick={() => save(r, i => withCheckedOk(i, by), fixes.length ? "Problem: checked and fixed" : "Checked, Raw ready")}>Checked, it's fine</button>
                  {fixes.length
                    ? <button className="vn-btn" onClick={() => save(r, i => vendorFixes(i).reduce((x, f) => withStillWrong(x, f, { by }), i), "Problem: still wrong")}>Still wrong</button>
                    : <button className="vn-btn" onClick={() => setProblem(r)}>Problem</button>}
                </div>
              </div>
            );
          })}
        </section>
      ))}
      {collect.length === 0 && <div className="vn-empty">Nothing is waiting to be checked.</div>}

      <div className="vn-gap" /><SectionTitle>Needs a vendor ({lists.assign.length})</SectionTitle>
      <div className="vn-list">
        {lists.assign.map(r => {
          const s = suggestVendorForItem(r.item, r.order.id, orders, vendors);
          return (
            <div key={rowKey(r)} className="vn-row" data-testid="assign-row">
              <ItemInfo row={r} onOrderClick={onOrderClick}><RiskPill item={r.item} /></ItemInfo>
              <div className="vn-actions">
                {s && <button className="vn-btn good" onClick={() => save(r, i => withVendor(i, s.vendorId, s.cost ? { vendorCost: s.cost } : {}), "Vendor assignment")}>Use {s.vendor.name}{role === "admin" && s.cost ? ` at ${inr(s.cost)}` : ""}</button>}
                <select className="vn-input" aria-label={`Vendor for ${r.item.name}`} value="" onChange={e => { const id = e.target.value; if (id) save(r, i => withVendor(i, id), "Vendor assignment"); }}>
                  <option value="">Choose vendor…</option>
                  {vendors.map(v => <option key={v.id} value={v.id}>{v.name}</option>)}
                </select>
              </div>
            </div>
          );
        })}
      </div>
      {lists.assign.length === 0 && <div className="vn-empty">Every item has a vendor.</div>}

      {lists.called.length > 0 && (
        <details className="vn-log"><summary>Spoken to today ({lists.called.length})</summary>
          {lists.called.map(r => <div key={rowKey(r)} className="vn-sub"><Go className="vn-link" to={orderHref(r.order._id)} onGo={() => onOrderClick(r.order._id)}>{r.order.id}</Go> · {r.item.name} · {SAID[r.call.result]}{r.due && `, ${showDate(r.due)}`}{r.call.by && ` · ${r.call.by}`}</div>)}
        </details>
      )}
      {problem && <ProblemForm item={problem.item} onClose={() => setProblem(null)} onSave={p => {
        save(problem, i => withProblem(i, { ...p, by, stage: STAGES[i.stageIndex || 0] }), "Problem logged");
        setProblem(null);
      }} />}
    </div>
  );
}
