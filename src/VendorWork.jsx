// Vendors > Work: every item that is waiting on a vendor step, sorted into what needs doing.
import { useMemo, useState } from "react";
import { channelLabel } from "./ui";
import { inr } from "./DetailPanel";
import { STAGES } from "./data";
import { useSticky } from "./sticky";
import { suggestVendorForItem } from "./vendorSuggest";
import { changeItem, itemKey, openVendorItems, withProblem, withPromisedDate, withRawReady, withVendor } from "./vendorLogic";
import { AskOnWhatsApp, ProblemForm, StatusPill, StoreSelect, Thumb } from "./VendorParts";

const LISTS = [
  { id: "needs", label: "Needs a vendor", empty: "Every item has a vendor." },
  { id: "nodate", label: "No promised date", empty: "Every vendor has given a date." },
  { id: "late", label: "Late", empty: "Nothing is late." },
  { id: "week", label: "Due this week", empty: "Nothing is due in the next 7 days." },
  { id: "ontrack", label: "On track", empty: "Nothing else is being made." },
];

function Row({ row, vendors, orders, role, by, onUpdateOrder, onOrderClick, onVendorClick, onProblem }) {
  const { order, item, status } = row;
  const vendor = vendors.find(v => String(v.id) === String(item.vendorId));
  const suggestion = status.key === "needs" ? suggestVendorForItem(item, order.id, orders, vendors) : null;
  const save = (change, label) => onUpdateOrder(changeItem(itemKey(item), change, label), order._id);
  const last = (item.dateMoves || []).length;
  return (
    <div className="vn-row" data-testid="work-row">
      <Thumb item={item} size={56} />
      <div className="vn-main">
        <div className="vn-name">{item.name || "Item"}{(Number(item.qty) || 1) > 1 && ` × ${item.qty}`}</div>
        <div className="vn-sub">
          <button className="vn-link" onClick={() => onOrderClick(order._id)}>{order.id}</button> · {channelLabel(order.channel)}
          {item.vendorId && <> · {vendor ? <button className="vn-link" onClick={() => onVendorClick(vendor.id)}>{vendor.name}</button> : "Vendor no longer in the list"}</>}
          {role === "admin" && item.vendorId && <> · {Number(item.vendorCost) ? inr(item.vendorCost) : "no cost entered"}</>}
        </div>
        <div className="vn-tags">
          <StatusPill status={status} />
          {last > 0 && <span className="vn-sub">Date moved {last === 1 ? "once" : `${last} times`}</span>}
          {(item.flags || []).length > 0 && <span className="vn-sub">{item.flags.length} problem{item.flags.length === 1 ? "" : "s"}</span>}
        </div>
      </div>
      <div className="vn-actions">
        {status.key === "needs" ? (
          <>
            {suggestion && (
              <button className="vn-btn good" onClick={() => save(i => withVendor(i, suggestion.vendorId, suggestion.cost ? { vendorCost: suggestion.cost } : {}), "Vendor assignment")}>
                Use {suggestion.vendor.name}{suggestion.cost ? ` at ${inr(suggestion.cost)}` : ""}
              </button>
            )}
            <select className="vn-input" aria-label={`Vendor for ${item.name}`} value="" onChange={e => { const id = e.target.value; if (id) save(i => withVendor(i, id), "Vendor assignment"); }}>
              <option value="">Choose vendor…</option>
              {vendors.map(v => <option key={v.id} value={v.id}>{v.name}</option>)}
            </select>
          </>
        ) : (
          <>
            <label className="vn-date">Promised
              <input className="vn-input" type="date" key={item.committedDate || ""} defaultValue={item.committedDate || ""}
                onBlur={e => { const d = e.target.value; if (d && d !== (item.committedDate || "")) save(i => withPromisedDate(i, d, by), "Committed delivery date"); }} />
            </label>
            <button className="vn-btn good" onClick={() => save(withRawReady, "Stage advanced")}>Raw ready</button>
            <button className="vn-btn" onClick={() => onProblem(row)}>Problem</button>
            <AskOnWhatsApp vendor={vendor} rows={[row]} />
          </>
        )}
      </div>
    </div>
  );
}

export default function VendorWork({ orders, vendors, role, currentUser, onUpdateOrder, onOrderClick, onVendorClick }) {
  const [list, setList] = useSticky("vendorwork", "list", null);
  const [store, setStore] = useSticky("vendorwork", "store", "all");
  const [vendorId, setVendorId] = useSticky("vendorwork", "vendor", "all");
  const [problem, setProblem] = useState(null);
  const rows = useMemo(() => openVendorItems(orders).filter(r =>
    (store === "all" || r.order.channel === store) && (vendorId === "all" || String(r.item.vendorId) === vendorId)), [orders, store, vendorId]);
  const count = id => rows.filter(r => r.status.key === id).length;
  // Opens on the first list that has something in it, until a list is picked.
  const active = LISTS.find(l => l.id === list) || LISTS.find(l => count(l.id) > 0) || LISTS[0];
  const shown = rows.filter(r => r.status.key === active.id).sort((a, b) =>
    active.id === "late" ? b.status.days - a.status.days : active.id === "week" || active.id === "ontrack" ? a.status.days - b.status.days : String(a.order.date || "").localeCompare(String(b.order.date || "")));
  const by = currentUser?.name || "";

  return (
    <div>
      <div className="vn-head"><h1>Vendor work</h1>
        <div className="vn-filters">
          <StoreSelect value={store} onChange={setStore} />
          <select className="vn-input" aria-label="Vendor" value={vendorId} onChange={e => setVendorId(e.target.value)}>
            <option value="all">All vendors</option>
            {vendors.map(v => <option key={v.id} value={String(v.id)}>{v.name}</option>)}
          </select>
        </div>
      </div>
      <div className="vn-chips" role="group" aria-label="Lists">
        {LISTS.map(l => <button key={l.id} aria-pressed={active.id === l.id} onClick={() => setList(l.id)}>{l.label} <b>{count(l.id)}</b></button>)}
      </div>
      <div className="vn-list">
        {shown.map(r => <Row key={`${r.order._id}-${itemKey(r.item)}`} row={r} vendors={vendors} orders={orders} role={role} by={by}
          onUpdateOrder={onUpdateOrder} onOrderClick={onOrderClick} onVendorClick={onVendorClick} onProblem={setProblem} />)}
        {shown.length === 0 && <div className="vn-empty">{active.empty}</div>}
      </div>
      {problem && <ProblemForm item={problem.item} onClose={() => setProblem(null)} onSave={p => {
        const { order, item } = problem;
        onUpdateOrder(changeItem(itemKey(item), i => withProblem(i, { ...p, by, stage: STAGES[i.stageIndex || 0] }), "Problem logged"), order._id);
        setProblem(null);
      }} />}
    </div>
  );
}
