// Order cards — the photo-first view of a list of orders, used by the Orders list and Home.
// Each card shows the first item photo large, small photos of the other items, and the
// order's key facts. Purely a different way of showing the same orders: nothing is saved.
import { useCallback, useState } from "react";
import { Badge, channelVariant, stageVariant, DelayDot, formatCurrency, formatDeliveryDate, PastTag, firstItemImageSrc, channelLabel } from "./ui";
import { STAGES } from "./data";
import { Go, orderHref } from "./links";

// "cards" | "table", remembered per page on this device (survives closing the tab).
export function useViewMode(page) {
  const storageKey = `oms:view:${page}`;
  const [mode, setMode] = useState(() => {
    try { return localStorage.getItem(storageKey) === "table" ? "table" : "cards"; } catch { return "cards"; }
  });
  const set = useCallback(m => {
    setMode(m);
    try { localStorage.setItem(storageKey, m); } catch { /* storage blocked: choice just isn't remembered */ }
  }, [storageKey]);
  return [mode, set];
}

export function ViewToggle({ mode, onChange }) {
  return (
    <div className="oc-toggle" role="group" aria-label="View">
      {[["cards", "ti-layout-grid", "Cards"], ["table", "ti-list", "Table"]].map(([m, icon, label]) => (
        <button key={m} onClick={() => onChange(m)} aria-pressed={mode === m} className={mode === m ? "on" : ""}>
          <i className={`ti ${icon}`} style={{ fontSize: 13 }} /> {label}
        </button>
      ))}
    </div>
  );
}

// "2026-12-10" -> "10 Dec"; anything else is shown as it was saved.
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
function shortDate(s) {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(s || "");
  return m ? `${Number(m[3])} ${MONTHS[Number(m[2]) - 1]}` : (s || "");
}

function ItemThumb({ item }) {
  const src = firstItemImageSrc(item);
  return (
    <div className="oc-thumb" title={item.name || ""}>
      {src ? <img src={src} alt={item.name || ""} loading="lazy" /> : <i className="ti ti-armchair" />}
    </div>
  );
}

/**
 * One order card.
 *  stageIdx   least-advanced item stage (what the page already shows as the order's stage)
 *  statusKey  "on-track" | "delayed" | "overdue";  late = days overdue
 *  delivery   optional Date: expected delivery (Home shows it)
 *  attention  optional [{ type, label, count, who, itemNames }] (Home shows it)
 *  past       optional: true when a search found the order in the Archive; its tag replaces the status
 *  aheadCount optional: items further along than stageIdx (Home shows it)
 */
export function OrderCard({ order: o, onOpen, stageIdx, statusKey, late, isNew, delivery, attention, aheadCount, rescheduled, past }) {
  const items = o.items || [];
  // Cover photo: the first item that has a photo; the other items go in the small strip.
  let coverIdx = items.findIndex(i => firstItemImageSrc(i));
  const coverSrc = coverIdx >= 0 ? firstItemImageSrc(items[coverIdx]) : null;
  if (coverIdx < 0) coverIdx = 0;
  const others = items.filter((_, i) => i !== coverIdx);
  const coverItem = items[coverIdx];
  const overdue = statusKey === "overdue";
  const itemsLine = coverItem
    ? `${coverItem.name || "Item"}${items.length > 1 ? ` + ${items.length - 1} more` : ""}`
    : "No items";
  const statusText = overdue ? `Overdue \u00b7 ${late}d late` : statusKey === "delayed" ? "Delayed" : "On track";

  return (
    <Go className={`oc-card${overdue ? " is-overdue" : isNew ? " is-new" : ""}`} to={orderHref(o._id)} onGo={onOpen}>
      <div className="oc-photo">
        {coverSrc ? (
          <img src={coverSrc} alt={coverItem.name || ""} loading="lazy" />
        ) : (
          <div className="oc-nophoto"><i className="ti ti-armchair" /><span>{coverItem ? coverItem.name : ""}</span></div>
        )}
        {items.length > 0 && <span className="oc-count">{items.length} item{items.length !== 1 ? "s" : ""}</span>}
        {others.length > 0 && (
          <div className="oc-strip">
            {others.slice(0, 3).map((it, i) => <ItemThumb key={i} item={it} />)}
            {others.length > 3 && <div className="oc-thumb oc-more">+{others.length - 3}</div>}
          </div>
        )}
      </div>
      <div className="oc-body">
        <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
          <span className="oc-id">{o.id}</span>
          {isNew && <span style={{ fontSize: 9, padding: "1px 5px", borderRadius: 4, background: "#27500A", color: "white", fontWeight: 600, letterSpacing: "0.3px" }}>NEW</span>}
          <span style={{ marginLeft: "auto", fontWeight: 600, fontSize: 14 }}>{formatCurrency(o.value)}</span>
        </div>
        <div style={{ fontSize: 13, marginTop: 3, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{(o.customer && o.customer.name) || "\u2014"}</div>
        <div title={items.map(i => `${i.name || "Item"}: ${STAGES[i.stageIndex] || ""}`).join("\n")}
          style={{ fontSize: 11, color: "var(--color-text-secondary)", marginTop: 1, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{itemsLine}</div>
        <div style={{ display: "flex", gap: 5, marginTop: 8, flexWrap: "wrap", alignItems: "center" }}>
          <Badge variant={channelVariant(o.channel)}>{channelLabel(o.channel)}</Badge>
          {o.tag && <Badge variant="gray">{o.tag}</Badge>}
          <Badge variant={stageVariant(stageIdx)}>{STAGES[stageIdx]}</Badge>
          {aheadCount > 0 && <span style={{ fontSize: 10, color: "var(--color-text-secondary)" }}>{aheadCount} of {items.length} further along</span>}
        </div>
        {attention && attention.length > 0 && (
          <div style={{ display: "flex", gap: 4, marginTop: 6, flexWrap: "wrap" }}>
            {attention.map(a => (
              <span key={a.type} title={`Waiting on: ${a.who}\n${(a.itemNames || []).join(", ")}`}
                style={{ fontSize: 10, padding: "2px 7px", borderRadius: 6, background: "#FAEEDA", color: "#633806", fontWeight: 500, whiteSpace: "nowrap" }}>
                {a.label}{a.count > 1 ? ` \u00d7${a.count}` : ""}
              </span>
            ))}
          </div>
        )}
        <div className="oc-foot">
          <span style={{ display: "inline-flex", alignItems: "center", whiteSpace: "nowrap" }} title={rescheduled ? "Delivery date was rescheduled" : undefined}>
            {past ? <PastTag order={o} /> : <><DelayDot status={statusKey} />{statusText}</>}
          </span>
          <span style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", textAlign: "right" }}>
            {delivery !== undefined
              ? <>Delivery {delivery ? formatDeliveryDate(delivery) : "\u2014"}</>
              : <>{o.salesperson ? `${o.salesperson} \u00b7 ` : ""}{shortDate(o.date)}</>}
          </span>
        </div>
      </div>
    </Go>
  );
}

export function OrderCardGrid({ children }) {
  return <div className="oc-grid">{children}</div>;
}
