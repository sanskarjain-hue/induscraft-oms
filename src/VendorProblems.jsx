// Vendors > Problems: every problem with an item, from finding it to checking the fix.
import { useMemo } from "react";
import { useSticky } from "./sticky";
import { trackedProblems, itemKey } from "./vendorLogic";
import { StoreSelect } from "./VendorParts";
import ProblemCard from "./ProblemCard";

const isOpen = f => f.status === "open";
const LISTS = [
  { id: "decide", label: "To decide", match: f => isOpen(f) && !f.action, empty: "Nothing is waiting for a decision." },
  { id: "vendor", label: "With the vendor", match: f => isOpen(f) && (f.action === "repair" || f.action === "remake"), empty: "No vendor is fixing anything." },
  { id: "own", label: "We are repairing", match: f => isOpen(f) && f.action === "own", empty: "Nothing is being repaired by us." },
  { id: "closed", label: "Closed", match: f => !isOpen(f), empty: "No closed problems on current orders." },
];
export const undecidedProblems = orders => trackedProblems(orders).filter(r => LISTS[0].match(r.flag)).length;

export default function VendorProblems({ orders, vendors, role, currentUser, onUpdateOrder, onOrderClick, onUpdateVendor }) {
  const [list, setList] = useSticky("vendorproblems", "list", null);
  const [store, setStore] = useSticky("vendorproblems", "store", "all");
  const rows = useMemo(() => trackedProblems(orders).filter(r => store === "all" || r.order.channel === store), [orders, store]);
  const count = l => rows.filter(r => l.match(r.flag)).length;
  // Opens on the first list that has something in it, until a list is picked.
  const active = LISTS.find(l => l.id === list) || LISTS.find(count) || LISTS[0];
  const shown = rows.filter(r => active.match(r.flag));
  if (active.id === "closed") shown.reverse();
  return (
    <div>
      <div className="vn-head"><h1>Problems</h1><div className="vn-filters"><StoreSelect value={store} onChange={setStore} /></div></div>
      <div className="vn-chips" role="group" aria-label="Lists">
        {LISTS.map(l => <button key={l.id} aria-pressed={active === l} onClick={() => setList(l.id)}>{l.label} <b>{count(l)}</b></button>)}
      </div>
      {shown.map(({ order, item, flag }) => (
        <ProblemCard key={`${order._id}-${itemKey(item)}-${flag.id || flag._id}`} order={order} item={item} flag={flag} showItem role={role} by={currentUser?.name || ""}
          vendor={vendors.find(v => String(v.id) === String(item.vendorId))}
          onChange={change => onUpdateOrder(change, order._id)} onOrderClick={onOrderClick} onSaveLang={onUpdateVendor} />
      ))}
      {shown.length === 0 && <div className="vn-empty">{active.empty}</div>}
    </div>
  );
}
