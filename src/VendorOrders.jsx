// Vendors > Orders by vendor: everything placed with every vendor, on one screen.
import { useMemo } from "react";
import { channelLabel } from "./ui";
import { inr } from "./DetailPanel";
import { Go, orderHref, rowLink, vendorHref } from "./links";
import { useSticky } from "./sticky";
import { finishDate, firstPromise, isOpenRow, itemKey, placedItems, vendorDone } from "./vendorLogic";
import { MessageVendor, StatusPill, StoreSelect, Thumb, showDate } from "./VendorParts";

const SHOW = { all: { label: "All", match: () => true }, open: { label: "Being made", match: isOpenRow }, late: { label: "Late now", match: r => isOpenRow(r) && r.status.key === "late" }, done: { label: "Finished", match: r => vendorDone(r.item) } };
const plural = (n, w) => `${n} ${w}${n === 1 ? "" : "s"}`;

/** The table of items, also used in a vendor's profile. */
export function PlacedTable({ rows, showCost, onOrderClick }) {
  return (
    <div className="vn-scroll">
      <table className="vn-table">
        <colgroup><col className="c-order" /><col /><col className="c-store" /><col className="c-date" /><col className="c-date" /><col className="c-date" /><col className="c-status" />{showCost && <col className="c-cost" />}</colgroup>
        <thead><tr><th>Order</th><th>Item</th><th>Store</th><th>Order date</th><th>Promised</th><th>Finished</th><th>Status</th>{showCost && <th className="num">Cost</th>}</tr></thead>
        <tbody>
          {rows.map(r => (
            <tr key={`${r.order._id}-${itemKey(r.item)}`} {...rowLink(orderHref(r.order._id), () => onOrderClick(r.order._id))} data-testid="placed-row">
              <td><Go className="vn-link" to={orderHref(r.order._id)} onGo={() => onOrderClick(r.order._id)}>{r.order.id}</Go></td>
              <td><div className="vn-cell"><Thumb item={r.item} size={36} /><span>{r.item.name || "Item"}{(Number(r.item.qty) || 1) > 1 && ` × ${r.item.qty}`}</span></div></td>
              <td>{channelLabel(r.order.channel)}</td>
              <td>{showDate(r.order.date)}</td>
              <td>{showDate(r.item.committedDate)}{(r.item.dateMoves || []).length > 0 && <div className="vn-sub">first {showDate(firstPromise(r.item))}</div>}</td>
              <td>{showDate(finishDate(r.item))}</td>
              <td><StatusPill status={r.status} />{r.order.status === "archived" && <span className="vn-sub"> Archived</span>}</td>
              {showCost && <td className="num">{Number(r.item.vendorCost) ? inr(r.item.vendorCost) : "—"}</td>}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export default function VendorOrders({ orders, vendors, role, onOrderClick, onVendorClick, onUpdateVendor }) {
  const [show, setShow] = useSticky("vendororders", "show", "open");
  const [store, setStore] = useSticky("vendororders", "store", "all");
  const [search, setSearch] = useSticky("vendororders", "search", "");
  const [closed, setClosed] = useSticky("vendororders", "closed", []);
  const showCost = role === "admin";
  const rows = useMemo(() => placedItems(orders).filter(r => store === "all" || r.order.channel === store), [orders, store]);
  const filter = SHOW[show] || SHOW.open;
  const q = search.trim().toLowerCase();

  const groups = useMemo(() => {
    const byId = new Map();
    for (const r of rows) {
      if (!filter.match(r)) continue;
      const id = String(r.item.vendorId);
      if (!byId.has(id)) byId.set(id, []);
      byId.get(id).push(r);
    }
    return [...byId].map(([id, list]) => {
      const vendor = vendors.find(v => String(v.id) === id) || null;
      const name = vendor ? vendor.name : "Vendor no longer in the list";
      // Search matches the vendor (whole list stays) or single orders and items.
      const hits = !q || name.toLowerCase().includes(q) ? list : list.filter(r => `${r.order.id} ${r.item.name || ""}`.toLowerCase().includes(q));
      return { id, vendor, name, rows: hits };
    }).filter(g => g.rows.length).sort((a, b) => a.name.localeCompare(b.name));
  }, [rows, filter, vendors, q]);

  const all = groups.flatMap(g => g.rows);
  const cost = list => list.reduce((s, r) => s + (Number(r.item.vendorCost) || 0), 0);
  const orderCount = list => new Set(list.map(r => r.order._id)).size;
  const allClosed = groups.length > 0 && groups.every(g => closed.includes(g.id));
  const toggle = id => setClosed(c => (c.includes(id) ? c.filter(x => x !== id) : [...c, id]));

  return (
    <div>
      <div className="vn-head"><h1>Orders by vendor</h1>
        <div className="vn-filters">
          <input className="vn-input" type="search" aria-label="Search" placeholder="Vendor, order or item" value={search} onChange={e => setSearch(e.target.value)} />
          <StoreSelect value={store} onChange={setStore} />
        </div>
      </div>
      <div className="vn-chips" role="group" aria-label="Show">
        {Object.entries(SHOW).map(([id, f]) => <button key={id} aria-pressed={show === id} onClick={() => setShow(id)}>{f.label} <b>{rows.filter(f.match).length}</b></button>)}
        {groups.length > 1 && <button className="vn-fold" onClick={() => setClosed(allClosed ? [] : groups.map(g => g.id))}>{allClosed ? "Open all" : "Close all"}</button>}
      </div>
      <div className="vn-total" data-testid="placed-total">{plural(groups.length, "vendor")} · {plural(all.length, "item")} on {plural(orderCount(all), "order")}{showCost && ` · ${inr(cost(all))}`}</div>
      {groups.map(g => {
        const isOpen = !closed.includes(g.id);
        const waiting = g.rows.filter(isOpenRow);
        const late = waiting.filter(r => r.status.key === "late").length;
        return (
          <section key={g.id} className="vn-group" data-testid="vendor-group">
            <header>
              <button className="vn-toggle" aria-expanded={isOpen} onClick={() => toggle(g.id)}>
                <i className={`ti ti-chevron-${isOpen ? "down" : "right"}`} aria-hidden="true" /> {g.name}
              </button>
              <span className="vn-sub">{plural(g.rows.length, "item")} on {plural(orderCount(g.rows), "order")}{showCost && ` · ${inr(cost(g.rows))}`}</span>
              {late > 0 && <span className="vn-late">{late} late</span>}
              <span className="vn-spacer" />
              <MessageVendor vendor={g.vendor} rows={waiting} label="Ask for status" onSaveLang={onUpdateVendor} />
              {g.vendor && <Go className="vn-btn" to={vendorHref(g.vendor.id)} onGo={() => onVendorClick(g.vendor.id)}>Profile</Go>}
            </header>
            {isOpen && <PlacedTable rows={g.rows} showCost={showCost} onOrderClick={onOrderClick} />}
          </section>
        );
      })}
      {groups.length === 0 && <div className="vn-empty">{q || store !== "all" ? "Nothing matches these filters." : "No items here yet."}</div>}
    </div>
  );
}
