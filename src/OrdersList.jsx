import { useState, useEffect } from "react";
import { useSticky } from "./sticky";
import { Badge, channelVariant, stageVariant, delayStatus, DelayDot, formatCurrency, isNewOrder, isPastOrder, PastTag, firstItemImageSrc, daysOverdue, startOfToday, channelLabel, collectB2BTags } from "./ui";
import { STAGES, channelsFor } from "./data";
import NewOrderForm from "./NewOrderForm";
import { OrderCard, OrderCardGrid, ViewToggle, useViewMode } from "./OrderCards";
import { Go, orderHref, rowLink } from "./links";

export default function OrdersList({ orders, vendors, role, onOrderClick, onNewOrder, prefill, onPrefillUsed, currentUser }) {
  const [channelFilter, setChannelFilter] = useSticky("orders", "channelFilter", "All");
  // "All" | "__untagged__" | a tag name. Only meaningful for B2B orders, so the
  // control is hidden (and reset) whenever a non-B2B channel is selected.
  const [tagFilter, setTagFilter] = useSticky("orders", "tagFilter", "All");
  const [search, setSearch] = useSticky("orders", "search", "");
  const [showForm, setShowForm] = useState(false);
  const [view, setView] = useViewMode("orders");

  // Auto-open form when a prefill arrives from Pipeline won deal
  useEffect(() => {
    if (prefill) setShowForm(true);
  }, [prefill]);

  // Searching also looks through the Archive; those orders come last, tagged. Without a search the
  // list is active orders only.
  const past = new Set(orders.filter(isPastOrder));
  const activeOrders = orders.filter(o => !past.has(o));
  const searchable = search.trim() ? [...activeOrders, ...past] : activeOrders;

  const today = startOfToday();

  // The tag control only applies to B2B orders, so it's shown for "All" and B2B only.
  const showTagFilter = channelFilter === "All" || channelFilter === "Wholesale";
  const tagOptions = collectB2BTags(orders);

  const filtered = searchable.filter(o => {
    if (channelFilter !== "All" && o.channel !== channelFilter) return false;
    if (showTagFilter && tagFilter !== "All") {
      // Filtering by tag implicitly narrows to B2B — no other channel carries one.
      if (o.channel !== "Wholesale") return false;
      const t = (o.tag || "").trim();
      if (tagFilter === "__untagged__") {
        if (t) return false;
      } else if (t.toLowerCase() !== tagFilter.toLowerCase()) {
        // Case-insensitive so an order saved as "homecentre" still matches "Homecentre".
        return false;
      }
    }
    if (search.trim()) {
      const q = search.trim().toLowerCase();
      const hit = (o.customer.name || "").toLowerCase().includes(q)
        || o.id.toLowerCase().includes(q)
        || (o.tag || "").toLowerCase().includes(q);
      if (!hit) return false;
    }
    return true;
  });

  return (
    <div>
      {showForm && (
        <NewOrderForm
          vendors={vendors}
          existingOrders={orders}
          currentUser={currentUser}
          prefill={prefill}
          onPrefillUsed={onPrefillUsed}
          // The form closes only once the server has confirmed the order; if onNewOrder
          // throws, the form stays open with everything the user typed.
          // It returns the saved order, whose ID the server gave (the form links it to the quote/lead).
          onSave={async (newOrder) => { const saved = await onNewOrder(newOrder); setShowForm(false); return saved; }}
          onCancel={() => setShowForm(false)}
        />
      )}

      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 16 }}>
        <div style={{ fontSize: 20, fontWeight: 500 }}>Orders</div>
        {(role === "admin" || role === "sales") && (
          <button onClick={() => setShowForm(true)} style={{
            fontSize: 12, padding: "7px 14px", borderRadius: 8,
            border: "0.5px solid var(--color-border-secondary)",
            background: "#C0392B", color: "white",
            cursor: "pointer", display: "flex", alignItems: "center", gap: 5, fontFamily: "inherit",
          }}>
            <i className="ti ti-plus" style={{ fontSize: 14 }} /> New order
          </button>
        )}
      </div>

      <div style={{ display: "flex", gap: 8, marginBottom: 14, flexWrap: "wrap" }}>
        <input value={search} onChange={e => setSearch(e.target.value)} placeholder="Search by customer, order ID or tag..."
          style={{ fontSize: 12, padding: "6px 10px", borderRadius: 8, border: "0.5px solid var(--color-border-secondary)", background: "var(--color-background-primary)", color: "var(--color-text-primary)", width: 240, fontFamily: "inherit" }} />
        {["All", ...channelsFor(currentUser)].map(c => (
          <button key={c} onClick={() => {
            setChannelFilter(c);
            // A tag filter makes no sense outside B2B — clear it so the list can't
            // be left silently filtered by a control that is no longer visible.
            if (c !== "All" && c !== "Wholesale") setTagFilter("All");
          }} style={{
            fontSize: 12, padding: "5px 11px", borderRadius: 7,
            border: "0.5px solid var(--color-border-secondary)",
            background: channelFilter === c ? "var(--color-background-secondary)" : "transparent",
            color: channelFilter === c ? "var(--color-text-primary)" : "var(--color-text-secondary)",
            fontWeight: channelFilter === c ? 500 : 400, cursor: "pointer", fontFamily: "inherit"
          }}>{channelLabel(c)}</button>
        ))}
        {showTagFilter && (
          <select value={tagFilter} onChange={e => setTagFilter(e.target.value)} aria-label="Filter by B2B tag"
            style={{
              fontSize: 12, padding: "5px 10px", borderRadius: 7,
              border: "0.5px solid var(--color-border-secondary)",
              background: tagFilter === "All" ? "transparent" : "var(--color-background-secondary)",
              color: tagFilter === "All" ? "var(--color-text-secondary)" : "var(--color-text-primary)",
              fontWeight: tagFilter === "All" ? 400 : 500, cursor: "pointer", fontFamily: "inherit",
            }}>
            <option value="All">All tags</option>
            {tagOptions.map(t => <option key={t} value={t}>{t}</option>)}
            <option value="__untagged__">Untagged (B2B)</option>
          </select>
        )}
        <div style={{ marginLeft: "auto" }}><ViewToggle mode={view} onChange={setView} /></div>
      </div>

      {view === "cards" && (
        filtered.length === 0 ? (
          <div style={{ background: "var(--color-background-primary)", border: "0.5px solid var(--color-border-tertiary)", borderRadius: 12, padding: 32, textAlign: "center", color: "var(--color-text-secondary)", fontSize: 13 }}>No orders found</div>
        ) : (
          <OrderCardGrid>
            {filtered.map(o => {
              // Same stage / overdue / status rules as the table rows below.
              const isPast = past.has(o);
              const late = isPast ? 0 : daysOverdue(o, today);
              const ds = delayStatus(o);
              return (
                <OrderCard key={o.id} order={o} onOpen={() => onOrderClick(o._id)}
                  stageIdx={Math.min(...o.items.map(i => i.stageIndex))}
                  statusKey={late > 0 ? "overdue" : ds === "delayed" ? "delayed" : "on-track"}
                  late={late} isNew={!isPast && isNewOrder(o)} past={isPast} />
              );
            })}
          </OrderCardGrid>
        )
      )}

      {view === "table" && (
      <div style={{ background: "var(--color-background-primary)", border: "0.5px solid var(--color-border-tertiary)", borderRadius: 12, overflow: "hidden" }}>
        <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 13 }}>
          <thead>
            <tr style={{ background: "var(--color-background-secondary)" }}>
              {["", "Order ID", "Date", "Customer", "Items", "Channel", "Value", "Salesperson", "Stage", "Status"].map(h => (
                <th key={h} style={{ textAlign: "left", fontSize: 11, color: "var(--color-text-secondary)", padding: "9px 12px", borderBottom: "0.5px solid var(--color-border-tertiary)", fontWeight: 500 }}>{h}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {filtered.length === 0 && (
              <tr><td colSpan={10} style={{ padding: 32, textAlign: "center", color: "var(--color-text-secondary)", fontSize: 13 }}>No orders found</td></tr>
            )}
            {filtered.map(o => {
              const displayStageIdx = Math.min(...o.items.map(i => i.stageIndex));
              const ds = delayStatus(o);
              // Same overdue rule as the Dashboard (ui.jsx daysOverdue): judged on the current
              // delivery date even if it was rescheduled, so both pages always agree.
              const isPast = past.has(o);
              const late = isPast ? 0 : daysOverdue(o, today);
              const isOverdue = late > 0;
              const statusKey = isOverdue ? "overdue" : ds === "delayed" ? "delayed" : "on-track";
              const orderIsNew = !isPast && isNewOrder(o);
              return (
                <tr key={o.id} {...rowLink(orderHref(o._id), () => onOrderClick(o._id))}
                  style={{ cursor: "pointer", background: isOverdue ? "#FCEBEB" : orderIsNew ? "#F0FAF0" : "transparent" }}
                  onMouseEnter={e => e.currentTarget.style.background = isOverdue ? "#f8d7d7" : orderIsNew ? "#e4f5e4" : "var(--color-background-secondary)"}
                  onMouseLeave={e => e.currentTarget.style.background = isOverdue ? "#FCEBEB" : orderIsNew ? "#F0FAF0" : "transparent"}>
                  <td style={{ padding: "10px 12px", borderBottom: "0.5px solid var(--color-border-tertiary)", width: 48 }}>
                    {orderIsNew && <span style={{ fontSize: 10, padding: "2px 6px", borderRadius: 5, background: "#27500A", color: "white", fontWeight: 600, letterSpacing: "0.3px" }}>NEW</span>}
                  </td>
                  <td style={{ padding: "10px 12px", borderBottom: "0.5px solid var(--color-border-tertiary)", fontWeight: 500, color: "var(--color-text-info)" }}><Go to={orderHref(o._id)} onGo={() => onOrderClick(o._id)}>{o.id}</Go></td>
                  <td style={{ padding: "10px 12px", borderBottom: "0.5px solid var(--color-border-tertiary)", color: "var(--color-text-secondary)" }}>{o.date}</td>
                  <td style={{ padding: "10px 12px", borderBottom: "0.5px solid var(--color-border-tertiary)" }}>{o.customer.name}</td>
                  <td style={{ padding: "8px 12px", borderBottom: "0.5px solid var(--color-border-tertiary)" }}>
                    <div style={{ display: "flex", gap: 4 }}>
                      {o.items.slice(0, 3).map((item, idx) => {
                        const imgSrc = firstItemImageSrc(item);
                        return (
                          <div key={idx} title={item.name} style={{ width: 32, height: 32, borderRadius: 6, overflow: "hidden", border: "0.5px solid var(--color-border-secondary)", background: "var(--color-background-secondary)", flexShrink: 0, display: "flex", alignItems: "center", justifyContent: "center" }}>
                            {imgSrc ? (
                              <img src={imgSrc} alt={item.name} style={{ width: "100%", height: "100%", objectFit: "cover" }} />
                            ) : (
                              <i className="ti ti-armchair" style={{ fontSize: 14, color: "var(--color-text-secondary)" }} />
                            )}
                          </div>
                        );
                      })}
                      {o.items.length > 3 && (
                        <div style={{ width: 32, height: 32, borderRadius: 6, background: "var(--color-background-secondary)", border: "0.5px solid var(--color-border-secondary)", display: "flex", alignItems: "center", justifyContent: "center", fontSize: 10, color: "var(--color-text-secondary)", fontWeight: 500 }}>
                          +{o.items.length - 3}
                        </div>
                      )}
                    </div>
                  </td>
                  <td style={{ padding: "10px 12px", borderBottom: "0.5px solid var(--color-border-tertiary)" }}>
                    <Badge variant={channelVariant(o.channel)}>{channelLabel(o.channel)}</Badge>
                    {o.tag && <span style={{ marginLeft: 6, fontSize: 11, color: "var(--color-text-secondary)" }}>{o.tag}</span>}
                  </td>
                  <td style={{ padding: "10px 12px", borderBottom: "0.5px solid var(--color-border-tertiary)", fontWeight: 500 }}>{formatCurrency(o.value)}</td>
                  <td style={{ padding: "10px 12px", borderBottom: "0.5px solid var(--color-border-tertiary)", color: "var(--color-text-secondary)" }}>{o.salesperson}</td>
                  <td style={{ padding: "10px 12px", borderBottom: "0.5px solid var(--color-border-tertiary)" }}><Badge variant={stageVariant(displayStageIdx)}>{STAGES[displayStageIdx]}</Badge></td>
                  <td style={{ padding: "10px 12px", borderBottom: "0.5px solid var(--color-border-tertiary)", fontSize: 12 }}>
                    {isPast ? <PastTag order={o} /> : <><DelayDot status={statusKey} />{isOverdue ? `Overdue \u00b7 ${late}d late` : ds === "delayed" ? "Delayed" : "On track"}</>}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      )}
    </div>
  );
}
