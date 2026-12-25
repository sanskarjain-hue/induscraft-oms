import { useState } from "react";
import PrintView from "./PrintView";
import CostApproval from "./CostApproval";
import { orderCosting, useGstRate } from "./costing";
import LocalExpensesPanel, { localExpenseTotal } from "./LocalExpenses";
import { Badge, channelVariant, stageVariant, Btn, Card, SectionTitle, StatCard, formatCurrency, TimerPill, confirmAsync, channelLabel, TagSelect, canonicalTag, orderStage, latestDeliveryDate, formatDeliveryDate, daysOverdue, delayStatus, getOrderAttention, orderBalance, PastTag } from "./ui";
import { STAGES, IN_STOCK_START_STAGE } from "./data";
import { useUploads, PendingTiles } from "./useUploads";
import { suggestVendorForItem } from "./vendorSuggest";
import { changeItem, finishDate, heldFrom, isHeld, noVendorFields, openProblems, vendorStatus, withFailedQC, withProblem, withPromisedDate, withVendor } from "./vendorLogic";
import { ProblemForm, StatusPill, showDate } from "./VendorParts";
import ProblemCard from "./ProblemCard";
import { editPayment, deletePayment } from "./api";
import { Go, vendorHref } from "./links";

// Only this login may edit or delete a logged payment (the server enforces the same rule).
const PAYMENT_EDITOR_USERNAME = "sanskar";

// Money received on an order = the sum of its logged payments. Orders with no payment rows fall
// back to the stored advance (older orders), so nothing that was entered before is lost.
function amountReceived(order) {
  const list = order.payments || [];
  if (list.length) return list.reduce((s, p) => s + (Number(p.amount) || 0), 0);
  return Number(order.advance) || 0;
}

// FIX: orders saved before the item.id schema fix have items with no `id` field
// (it was silently stripped by Mongoose strict mode). This helper falls back to
// Mongoose's own `_id` so all item matching works for both old and new orders.
function itemKey(item) {
  return item.id || item._id;
}

// In-stock items skip the vendor/production steps, so those steps are left out of their trackers.
function visibleStage(item, stageIdx) {
  return !item.inStock || stageIdx >= IN_STOCK_START_STAGE;
}
function firstVisibleStage(item) {
  return item.inStock ? IN_STOCK_START_STAGE : 0;
}

function TabBar({ tabs, active, onSelect }) {
  return (
    <div className="tabbar" role="tablist" style={{ display: "flex", borderBottom: "0.5px solid var(--color-border-tertiary)", background: "var(--color-background-primary)", borderRadius: "12px 12px 0 0" }}>
      {tabs.map(t => (
        <button key={t} role="tab" aria-selected={active === t} onClick={() => onSelect(t)} style={{
          fontSize: 13, padding: "10px 16px", cursor: "pointer",
          color: active === t ? "var(--color-text-primary)" : "var(--color-text-secondary)",
          fontWeight: active === t ? 500 : 400,
          borderBottom: active === t ? "2px solid var(--color-text-primary)" : "2px solid transparent",
          border: "none", background: "transparent", marginBottom: -0.5, fontFamily: "inherit"
        }}>{t}</button>
      ))}
    </div>
  );
}

// ── EDIT LOG ──────────────────────────────────────────────
// Whole-order log (not per-field): each entry says who changed something and when,
// with a short label of what kind of change it was. Newest first.
function formatLogTime(d) {
  const date = new Date(d);
  return date.toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "numeric" }) +
    " at " + date.toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" });
}

function EditLogPanel({ order }) {
  const log = order.editLog || [];
  const [expanded, setExpanded] = useState(false);
  if (log.length === 0) return null;

  const sorted = [...log].sort((a, b) => new Date(b.changedAt) - new Date(a.changedAt));
  const latest = sorted[0];
  const rest = sorted.slice(1);

  return (
    <Card>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: rest.length > 0 && expanded ? 10 : 0 }}>
        <div style={{ fontSize: 12, color: "var(--color-text-secondary)" }}>
          <i className="ti ti-history" style={{ fontSize: 13, marginRight: 6 }} />
          Last edited by <strong style={{ color: "var(--color-text-primary)", fontWeight: 500 }}>{latest.changedBy}</strong>
          {latest.field ? ` — ${latest.field}` : ""} &middot; {formatLogTime(latest.changedAt)}
        </div>
        {rest.length > 0 && (
          <button onClick={() => setExpanded(e => !e)} style={{ fontSize: 11, padding: "3px 9px", borderRadius: 7, border: "0.5px solid var(--color-border-secondary)", background: "transparent", color: "var(--color-text-secondary)", cursor: "pointer", fontFamily: "inherit" }}>
            {expanded ? "Hide history" : `+${rest.length} more`}
          </button>
        )}
      </div>
      {expanded && rest.length > 0 && (
        <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
          {rest.map((entry, i) => (
            <div key={i} style={{ fontSize: 11, color: "var(--color-text-secondary)", paddingLeft: 19 }}>
              <strong style={{ color: "var(--color-text-primary)", fontWeight: 500 }}>{entry.changedBy}</strong>
              {entry.field ? ` — ${entry.field}` : ""} &middot; {formatLogTime(entry.changedAt)}
            </div>
          ))}
        </div>
      )}
    </Card>
  );
}

function OrderInfoTab({ order, role, onUpdate, currentUser }) {
  const [editDispatch, setEditDispatch] = useState(false);
  const [dispatchForm, setDispatchForm] = useState(order.dispatchDetails || { partner: "", driver: "", driverPhone: "" });

  const maxStageIdx = Math.max(...order.items.map(i => i.stageIndex));
  const allFlags = order.items.flatMap(i => i.flags.map(f => ({ ...f, itemName: i.name })));
  const isDispatched = order.items.some(i => i.stageIndex >= 6);

  function saveDispatch() {
    onUpdate({ ...order, dispatchDetails: dispatchForm, _editLogField: "Dispatch details" });
    setEditDispatch(false);
  }

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
      <EditLogPanel order={order} />
      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12 }}>
        <Card>
          <SectionTitle>Customer</SectionTitle>
          {[["Name", order.customer.name], ["Phone", order.customer.phone]].map(([l, v]) => (
            <div key={l} style={{ display: "flex", justifyContent: "space-between", padding: "5px 0", borderBottom: "0.5px solid var(--color-border-tertiary)" }}>
              <span style={{ fontSize: 12, color: "var(--color-text-secondary)" }}>{l}</span>
              <span style={{ fontSize: 13, fontWeight: 500, textAlign: "right", maxWidth: 200 }}>{v}</span>
            </div>
          ))}
          <div style={{ padding: "5px 0", borderBottom: "0.5px solid var(--color-border-tertiary)" }}>
            <div style={{ fontSize: 12, color: "var(--color-text-secondary)", marginBottom: 4 }}>Address</div>
            <textarea
              key={order.customer.address || ""}
              defaultValue={order.customer.address || ""}
              onBlur={e => {
                if (e.target.value === (order.customer.address || "")) return;
                onUpdate({ ...order, customer: { ...order.customer, address: e.target.value }, _editLogField: "Address" });
              }}
              placeholder="Click to add address..."
              style={{ width: "100%", fontSize: 12, padding: "6px 8px", borderRadius: 7, border: "0.5px solid var(--color-border-secondary)", background: "var(--color-background-primary)", color: "var(--color-text-primary)", resize: "vertical", fontFamily: "inherit", minHeight: 56 }}
            />
          </div>
        </Card>
        <Card>
          <SectionTitle>Order summary</SectionTitle>
          {[
            ["Order value", formatCurrency(order.value)],
            ["Advance paid", formatCurrency(amountReceived(order))],
            ["Balance due", formatCurrency(order.value - amountReceived(order))],
            ["Salesperson", order.salesperson],
          ].map(([l, v]) => (
            <div key={l} style={{ display: "flex", justifyContent: "space-between", padding: "5px 0", borderBottom: "0.5px solid var(--color-border-tertiary)" }}>
              <span style={{ fontSize: 12, color: "var(--color-text-secondary)" }}>{l}</span>
              <span style={{ fontSize: 13, fontWeight: 500 }}>{v}</span>
            </div>
          ))}
        </Card>
      </div>

      {/* Delivery date confirmation — Admin confirms salesperson recommended date */}
      <Card style={{ border: order.deliveryConfirmed ? "0.5px solid #97C459" : "0.5px solid #EF9F27" }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 8 }}>
          <SectionTitle style={{ marginBottom: 0 }}>Delivery date</SectionTitle>
          {order.deliveryConfirmed ? (
            <span style={{ fontSize: 11, padding: "2px 8px", borderRadius: 7, background: "#EAF3DE", color: "#27500A", fontWeight: 500 }}>
              <i className="ti ti-check" style={{ fontSize: 11, marginRight: 3 }} />Confirmed
            </span>
          ) : (
            <span style={{ fontSize: 11, padding: "2px 8px", borderRadius: 7, background: "#FAEEDA", color: "#633806", fontWeight: 500 }}>
              Awaiting confirmation
            </span>
          )}
        </div>
        <div style={{ display: "flex", gap: 20, alignItems: "flex-end" }}>
          <div>
            <div style={{ fontSize: 11, color: "var(--color-text-secondary)", marginBottom: 3 }}>Recommended by salesperson</div>
            <div style={{ fontSize: 14, fontWeight: 500 }}>{order.items[0]?.originalDelivery || "—"}</div>
          </div>
          {role === "admin" && !order.deliveryConfirmed && (
            <div style={{ flex: 1 }}>
              <div style={{ fontSize: 11, color: "var(--color-text-secondary)", marginBottom: 3 }}>Confirm final date</div>
              <div style={{ display: "flex", gap: 8 }}>
                <input type="date" key={order.items[0]?.originalDelivery || ""} defaultValue={order.items[0]?.originalDelivery || ""}
                  id="confirm-delivery-input"
                  style={{ fontSize: 13, padding: "6px 10px", borderRadius: 8, border: "0.5px solid var(--color-border-secondary)", background: "var(--color-background-secondary)", color: "var(--color-text-primary)", fontFamily: "inherit" }} />
                <button onClick={() => {
                  const val = document.getElementById("confirm-delivery-input").value;
                  const updated = {
                    ...order,
                    deliveryConfirmed: true,
                    items: order.items.map(i => ({ ...i, originalDelivery: val, currentDelivery: val })),
                    _editLogField: "Delivery date confirmed",
                  };
                  onUpdate(updated);
                }} style={{ fontSize: 12, padding: "6px 14px", borderRadius: 8, border: "none", background: "#C0392B", color: "white", cursor: "pointer", fontFamily: "inherit", whiteSpace: "nowrap" }}>
                  Confirm
                </button>
              </div>
            </div>
          )}
          {order.deliveryConfirmed && (
            <div>
              <div style={{ fontSize: 11, color: "var(--color-text-secondary)", marginBottom: 3 }}>Confirmed delivery date</div>
              <div style={{ fontSize: 14, fontWeight: 500, color: "#27500A" }}>{order.items[0]?.originalDelivery || "—"}</div>
            </div>
          )}
        </div>
      </Card>

      {/* Pipeline */}
      <Card>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 12 }}>
          <SectionTitle style={{ marginBottom: 0 }}>Pipeline</SectionTitle>
          <div style={{ display: "flex", gap: 16 }}>
            {order.items.map(item => (
              <div key={itemKey(item)} style={{ textAlign: "right" }}>
                <div style={{ fontSize: 10, color: "var(--color-text-secondary)" }}>{item.name.substring(0, 20)}</div>
                <div style={{ display: "flex", gap: 8 }}>
                  <span style={{ fontSize: 11, color: "var(--color-text-secondary)" }}>Due: {item.originalDelivery}</span>
                  {item.originalDelivery !== item.currentDelivery && (
                    <span style={{ fontSize: 11, color: "#791F1F", fontWeight: 500 }}>→ {item.currentDelivery}</span>
                  )}
                </div>
              </div>
            ))}
          </div>
        </div>
        <div style={{ display: "flex", alignItems: "flex-start" }}>
          {STAGES.map((s, i) => (
            <div key={s} style={{ display: "flex", flexDirection: "column", alignItems: "center", flex: 1 }}>
              <div style={{ display: "flex", alignItems: "center", width: "100%" }}>
                <div className="track-seg" style={{ flex: 1, height: 2, background: i === 0 ? "transparent" : i <= maxStageIdx ? "#639922" : "var(--color-border-tertiary)" }} />
                <div className="track-dot" style={{ width: 20, height: 20, borderRadius: "50%", flexShrink: 0, background: (i === STAGES.length - 1 ? maxStageIdx >= STAGES.length - 1 : i < maxStageIdx) ? "#639922" : i === maxStageIdx && i !== STAGES.length - 1 ? "#FAEEDA" : "var(--color-background-primary)", border: `2px solid ${(i === STAGES.length - 1 ? maxStageIdx >= STAGES.length - 1 : i < maxStageIdx) ? "#639922" : i === maxStageIdx && i !== STAGES.length - 1 ? "#BA7517" : "var(--color-border-tertiary)"}`, display: "flex", alignItems: "center", justifyContent: "center" }}>
                  {(i === STAGES.length - 1 ? maxStageIdx >= STAGES.length - 1 : i < maxStageIdx) && <i className="ti ti-check" style={{ fontSize: 9, color: "white" }} />}
                </div>
                <div className="track-seg" style={{ flex: 1, height: 2, background: i === STAGES.length - 1 ? "transparent" : i < maxStageIdx ? "#639922" : "var(--color-border-tertiary)" }} />
              </div>
              <div style={{ fontSize: 9, color: (i === maxStageIdx && i !== STAGES.length - 1) ? "#854F0B" : (i === STAGES.length - 1 ? maxStageIdx >= STAGES.length - 1 : i < maxStageIdx) ? "#3B6D11" : "var(--color-text-secondary)", textAlign: "center", marginTop: 5, maxWidth: 58, lineHeight: 1.3, fontWeight: i === maxStageIdx ? 500 : 400 }}>{s}</div>
            </div>
          ))}
        </div>
      </Card>

      {/* Dispatch details — shown when dispatched, editable by admin */}
      {isDispatched && (
        <Card style={{ border: "0.5px solid var(--color-border-secondary)" }}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 10 }}>
            <SectionTitle style={{ marginBottom: 0 }}><i className="ti ti-truck" style={{ fontSize: 13, marginRight: 6 }} />Dispatch details</SectionTitle>
            {role === "admin" && !editDispatch && (
              <button onClick={() => setEditDispatch(true)} style={{ fontSize: 11, padding: "4px 10px", borderRadius: 7, border: "0.5px solid var(--color-border-secondary)", background: "transparent", color: "var(--color-text-secondary)", cursor: "pointer", fontFamily: "inherit" }}>
                {order.dispatchDetails ? "Edit" : "Add details"}
              </button>
            )}
          </div>
          {editDispatch ? (
            <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
              {[["Transport partner", "partner", "e.g. Shree Transport"], ["Driver name", "driver", "Driver's name"], ["Driver phone", "driverPhone", "+91 XXXXX XXXXX"]].map(([label, key, ph]) => (
                <div key={key}>
                  <div style={{ fontSize: 11, color: "var(--color-text-secondary)", marginBottom: 5 }}>{label}</div>
                  <input value={dispatchForm[key]} onChange={e => setDispatchForm(f => ({ ...f, [key]: e.target.value }))} placeholder={ph}
                    style={{ width: "100%", fontSize: 13, padding: "7px 10px", borderRadius: 8, border: "0.5px solid var(--color-border-secondary)", background: "var(--color-background-secondary)", color: "var(--color-text-primary)", fontFamily: "inherit" }} />
                </div>
              ))}
              <div style={{ display: "flex", gap: 8, justifyContent: "flex-end" }}>
                <button onClick={() => setEditDispatch(false)} style={{ fontSize: 12, padding: "6px 14px", borderRadius: 8, border: "0.5px solid var(--color-border-secondary)", background: "transparent", color: "var(--color-text-secondary)", cursor: "pointer", fontFamily: "inherit" }}>Cancel</button>
                <button onClick={saveDispatch} style={{ fontSize: 12, padding: "6px 14px", borderRadius: 8, border: "none", background: "#C0392B", color: "white", cursor: "pointer", fontFamily: "inherit" }}>Save</button>
              </div>
            </div>
          ) : order.dispatchDetails ? (
            <div>
              {[["Transport partner", order.dispatchDetails.partner], ["Driver", order.dispatchDetails.driver], ["Driver phone", order.dispatchDetails.driverPhone]].map(([l, v]) => (
                <div key={l} style={{ display: "flex", justifyContent: "space-between", padding: "5px 0", borderBottom: "0.5px solid var(--color-border-tertiary)" }}>
                  <span style={{ fontSize: 12, color: "var(--color-text-secondary)" }}>{l}</span>
                  <span style={{ fontSize: 13, fontWeight: 500 }}>{v || "—"}</span>
                </div>
              ))}
            </div>
          ) : (
            <div style={{ fontSize: 12, color: "var(--color-text-secondary)" }}>No dispatch details added yet.</div>
          )}
        </Card>
      )}

      {/* Problem flags */}
      {allFlags.length > 0 && (
        <Card style={{ border: "0.5px solid #F09595" }}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 10 }}>
            <div style={{ fontSize: 11, fontWeight: 500, color: "#A32D2D", textTransform: "uppercase", letterSpacing: "0.5px" }}>
              <i className="ti ti-alert-triangle" style={{ fontSize: 13, marginRight: 4 }} />Problem flags ({allFlags.length})
            </div>
          </div>
          {allFlags.map((f, idx) => (
            <div key={idx} style={{ display: "flex", gap: 10, padding: "8px 0", borderBottom: idx < allFlags.length - 1 ? "0.5px solid var(--color-border-tertiary)" : "none" }}>
              <span style={{ fontSize: 11, fontWeight: 500, padding: "2px 7px", borderRadius: 7, background: "#FCEBEB", color: "#791F1F", flexShrink: 0 }}>{f.type}</span>
              <div>
                <div style={{ fontSize: 12 }}>{f.desc} — <span style={{ color: "var(--color-text-secondary)" }}>{f.itemName}</span></div>
                <div style={{ fontSize: 11, color: "var(--color-text-secondary)", marginTop: 2 }}>{f.stage} &middot; {f.date} {f.status && `· ${f.status === "open" ? "not fixed yet" : "closed"}`}</div>
              </div>
            </div>
          ))}
        </Card>
      )}

      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12 }}>
        <Card>
          <SectionTitle>Order sheet</SectionTitle>
          {order.orderSheetFiles && order.orderSheetFiles.length > 0 ? (
            <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
              {order.orderSheetFiles.map((f, i) => (
                <div key={i} style={{ display: "flex", alignItems: "center", gap: 8, padding: "6px 8px", background: "var(--color-background-secondary)", borderRadius: 8 }}>
                  <i className="ti ti-file" style={{ fontSize: 14, color: "var(--color-text-secondary)" }} />
                  <span style={{ fontSize: 12, flex: 1 }}>{f}</span>
                  <i className="ti ti-download" style={{ fontSize: 14, color: "var(--color-text-secondary)", cursor: "pointer" }} />
                </div>
              ))}
            </div>
          ) : (
            <div style={{ border: "0.5px dashed var(--color-border-secondary)", borderRadius: 8, padding: 16, textAlign: "center", fontSize: 12, color: "var(--color-text-secondary)" }}>
              <i className="ti ti-upload" style={{ fontSize: 20, marginBottom: 6, display: "block" }} />
              Drop order sheet here
            </div>
          )}
        </Card>
        <Card>
          <SectionTitle>Notes</SectionTitle>
          <textarea key={order.notes || ""} defaultValue={order.notes}
            onBlur={e => {
              if (e.target.value === (order.notes || "")) return;
              onUpdate({ ...order, notes: e.target.value, _editLogField: "Notes" });
            }}
            style={{ width: "100%", fontSize: 12, padding: 10, borderRadius: 8, border: "0.5px solid var(--color-border-secondary)", background: "var(--color-background-primary)", color: "var(--color-text-primary)", resize: "vertical", fontFamily: "inherit", minHeight: 80 }} />
        </Card>
      </div>
    </div>
  );
}

// ── STAGE PHOTO STRIP ─────────────────────────────────────
function StagePhotoStrip({ photos, label, canUpload, onAddPhoto }) {
  // Photos are uploaded to Cloudinary first; only the finished { url } is added to the
  // order (one small save per photo). Previously the raw base64 image was written
  // straight into the order document, and picking several photos kept only the last.
  const uploads = useUploads((_scope, photo) => onAddPhoto(photo));

  function handleFiles(e) {
    uploads.addFiles("strip", e.target.files);
    e.target.value = "";
  }

  if (!canUpload && photos.length === 0 && uploads.pending.length === 0) return null;

  return (
    <div style={{ marginTop: 10 }}>
      <div style={{ fontSize: 10, color: "var(--color-text-secondary)", textTransform: "uppercase", letterSpacing: "0.4px", marginBottom: 6 }}>{label}</div>
      <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
        {photos.map((photo, pi) => {
          const src = photo.url || photo.data;
          return (
            <div key={pi} style={{ position: "relative", width: 64, height: 64 }}>
              <div style={{ width: 64, height: 64, borderRadius: 8, overflow: "hidden", border: "0.5px solid var(--color-border-secondary)" }}>
                {src
                  ? <img src={src} alt={photo.name} style={{ width: "100%", height: "100%", objectFit: "cover" }} />
                  : <div style={{ width: "100%", height: "100%", background: "var(--color-background-secondary)", display: "flex", alignItems: "center", justifyContent: "center" }}><i className="ti ti-photo" style={{ fontSize: 18, color: "var(--color-text-secondary)" }} /></div>
                }
              </div>
              {src && (
                <a onClick={e => {
                  if (src.startsWith("http")) return; // normal download for cloudinary
                  e.preventDefault();
                  fetch(src).then(r => r.blob()).then(blob => {
                    const url = URL.createObjectURL(blob);
                    const a = document.createElement("a");
                    a.href = url;
                    a.download = photo.name || "photo";
                    a.click();
                    setTimeout(() => URL.revokeObjectURL(url), 1000);
                  });
                }} href={src} download={photo.name || "photo"} title="Download"
                  style={{ position: "absolute", bottom: 2, right: 2, width: 18, height: 18, borderRadius: 4, background: "rgba(0,0,0,0.55)", display: "flex", alignItems: "center", justifyContent: "center", textDecoration: "none" }}>
                  <i className="ti ti-download" style={{ fontSize: 11, color: "white" }} />
                </a>
              )}
            </div>
          );
        })}
        <PendingTiles items={uploads.pending} onRetry={uploads.retry} onDismiss={uploads.dismiss} size={64} />
        {canUpload && (
          <label style={{ width: 64, height: 64, borderRadius: 8, border: "0.5px dashed var(--color-border-secondary)", display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", cursor: "pointer", gap: 3, flexShrink: 0 }}>
            <i className="ti ti-upload" style={{ fontSize: 16, color: "var(--color-text-secondary)" }} />
            <div style={{ fontSize: 9, color: "var(--color-text-secondary)" }}>Upload</div>
            <input type="file" accept="image/*" multiple style={{ display: "none" }} onChange={handleFiles} />
          </label>
        )}
      </div>
    </div>
  );
}

// ── VENDOR ASSIGN ─────────────────────────────────────────
function VendorAssign({ item, order, vendors, orders, onUpdate, onVendorCreated, role, currentUser }) {
  const [search, setSearch] = useState("");
  const [showNew, setShowNew] = useState(false);
  const [showDropdown, setShowDropdown] = useState(false);
  const [newVendor, setNewVendor] = useState({ name: "", phone: "", contact: "", location: "Jodhpur" });
  const [saving, setSaving] = useState(false);

  const assigned = (vendors || []).find(v => v.id === item.vendorId || v._id === item.vendorId);
  const filtered = (vendors || []).filter(v =>
    v.name.toLowerCase().includes(search.toLowerCase()) ||
    (v.phone || "").includes(search) ||
    (v.contact || "").toLowerCase().includes(search.toLowerCase())
  );

  function assignVendor(vendorId) {
    const key = itemKey(item);
    onUpdate(changeItem(key, i => withVendor(i, vendorId), "Vendor assignment"));
    setShowDropdown(false);
    setSearch("");
  }

  // Same product seen in a past order with a vendor? Offer that vendor + last cost as a
  // one-tap suggestion. Nothing is changed until Apply is pressed.
  const suggestion = !assigned ? suggestVendorForItem(item, order.id, orders, vendors) : null;

  function applySuggestion() {
    if (!suggestion) return;
    const key = itemKey(item);
    onUpdate(changeItem(key, i => withVendor(i, suggestion.vendorId, suggestion.cost ? { vendorCost: suggestion.cost } : {}), "Vendor assignment"));
    setShowDropdown(false);
    setSearch("");
  }

  function unassign() {
    onUpdate(changeItem(itemKey(item), i => ({ ...i, ...noVendorFields(i) }), "Vendor assignment"));
  }

  async function createAndAssign() {
    if (!newVendor.name.trim()) return;
    setSaving(true);
    try {
      const created = await import("./api").then(m => m.createVendor({
        name: newVendor.name,
        phone: newVendor.phone,
        contact: newVendor.contact,
        location: newVendor.location,
        initials: newVendor.name.split(" ").map(w => w[0]).join("").slice(0, 2).toUpperCase(),
        color: "teal",
      }));
      if (onVendorCreated) onVendorCreated(created);
      assignVendor(created._id || created.id);
      setShowNew(false);
      setNewVendor({ name: "", phone: "", contact: "", location: "Jodhpur" });
    } catch (err) {
      alert("Failed to create vendor: " + err.message);
    } finally { setSaving(false); }
  }

  const INPUT = { width: "100%", fontSize: 12, padding: "6px 10px", borderRadius: 8, border: "0.5px solid var(--color-border-secondary)", background: "var(--color-background-secondary)", color: "var(--color-text-primary)", fontFamily: "inherit" };

  return (
    <div style={{ borderTop: "0.5px solid var(--color-border-tertiary)", paddingTop: 12, marginBottom: 12 }}>
      <div style={{ fontSize: 10, color: "var(--color-text-secondary)", textTransform: "uppercase", letterSpacing: "0.4px", marginBottom: 8 }}>Vendor</div>

      {assigned ? (
        <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
          <div>
            <div style={{ fontSize: 13, fontWeight: 500 }}>{assigned.name}</div>
            {(assigned.phone || assigned.contact) && (
              <div style={{ fontSize: 11, color: "var(--color-text-secondary)", marginTop: 2 }}>
                {assigned.contact && <span>{assigned.contact}</span>}
                {assigned.contact && assigned.phone && <span> &middot; </span>}
                {assigned.phone && <span>{assigned.phone}</span>}
              </div>
            )}
          </div>
          <button onClick={unassign} style={{ fontSize: 11, padding: "3px 8px", borderRadius: 6, border: "0.5px solid var(--color-border-secondary)", background: "transparent", color: "var(--color-text-secondary)", cursor: "pointer", fontFamily: "inherit" }}>Change</button>
        </div>
      ) : (
        <div style={{ position: "relative" }}>
          {suggestion && (
            <div style={{ display: "flex", alignItems: "center", gap: 10, padding: "8px 10px", marginBottom: 8, borderRadius: 8, background: "#EAF3DE", border: "0.5px solid #C0DD97" }}>
              <div style={{ flex: 1, fontSize: 12, color: "#27500A" }}>
                <span style={{ fontWeight: 500 }}>{suggestion.similar ? "Similar item last made by " : "Last made by "}{suggestion.vendor.name}</span>
                {suggestion.cost ? <span> at ₹{suggestion.cost.toLocaleString("en-IN")}</span> : null}
                <span style={{ color: "#3B6D11" }}> &middot; {suggestion.fromOrderId}{suggestion.fromDate ? `, ${suggestion.fromDate}` : ""}</span>
              </div>
              <button onClick={applySuggestion} style={{ fontSize: 11, padding: "4px 12px", borderRadius: 6, border: "none", background: "#27500A", color: "white", cursor: "pointer", fontFamily: "inherit", fontWeight: 500 }}>Apply</button>
            </div>
          )}
          {/* Search input */}
          <input
            value={search}
            onChange={e => { setSearch(e.target.value); setShowDropdown(true); setShowNew(false); }}
            onFocus={() => setShowDropdown(true)}
            placeholder="Search or add vendor..."
            style={{ ...INPUT, marginBottom: showDropdown ? 0 : 0 }}
          />

          {/* Dropdown */}
          {showDropdown && (
            <div style={{ position: "absolute", top: "100%", left: 0, right: 0, zIndex: 100, background: "var(--color-background-primary)", border: "0.5px solid var(--color-border-secondary)", borderRadius: 10, boxShadow: "0 8px 24px rgba(0,0,0,0.12)", marginTop: 4, overflow: "hidden", maxHeight: 260, overflowY: "auto" }}>
              {filtered.length > 0 && (
                <div>
                  {filtered.map(v => (
                    <div key={v.id || v._id} onClick={() => assignVendor(v.id || v._id)}
                      style={{ padding: "10px 14px", cursor: "pointer", borderBottom: "0.5px solid var(--color-border-tertiary)" }}
                      onMouseEnter={e => e.currentTarget.style.background = "var(--color-background-secondary)"}
                      onMouseLeave={e => e.currentTarget.style.background = "transparent"}>
                      <div style={{ fontSize: 13, fontWeight: 500 }}>{v.name}</div>
                      <div style={{ fontSize: 11, color: "var(--color-text-secondary)", marginTop: 2 }}>
                        {v.contact && <span>{v.contact}</span>}
                        {v.contact && v.phone && <span> &middot; </span>}
                        {v.phone && <span>{v.phone}</span>}
                        {v.location && <span> &middot; {v.location}</span>}
                      </div>
                    </div>
                  ))}
                </div>
              )}
              {filtered.length === 0 && search && (
                <div style={{ padding: "10px 14px", fontSize: 12, color: "var(--color-text-secondary)" }}>No matching vendors</div>
              )}
              {/* Add new vendor option */}
              <div onClick={() => { setShowNew(true); setShowDropdown(false); }}
                style={{ padding: "10px 14px", cursor: "pointer", display: "flex", alignItems: "center", gap: 6, borderTop: filtered.length > 0 ? "0.5px solid var(--color-border-tertiary)" : "none" }}
                onMouseEnter={e => e.currentTarget.style.background = "var(--color-background-secondary)"}
                onMouseLeave={e => e.currentTarget.style.background = "transparent"}>
                <i className="ti ti-plus" style={{ fontSize: 13, color: "#C0392B" }} />
                <span style={{ fontSize: 13, color: "#C0392B", fontWeight: 500 }}>Add new vendor</span>
                {search && <span style={{ fontSize: 11, color: "var(--color-text-secondary)" }}>"{search}"</span>}
              </div>
            </div>
          )}

          {/* Click outside to close */}
          {showDropdown && <div style={{ position: "fixed", inset: 0, zIndex: 99 }} onClick={() => setShowDropdown(false)} />}
        </div>
      )}

      {/* New vendor form */}
      {showNew && (
        <div style={{ marginTop: 10, padding: "14px 16px", background: "var(--color-background-secondary)", borderRadius: 10, border: "0.5px solid var(--color-border-secondary)" }}>
          <div style={{ fontSize: 12, fontWeight: 500, marginBottom: 12, color: "var(--color-text-primary)" }}>New vendor details</div>
          <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
            <div>
              <div style={{ fontSize: 11, color: "var(--color-text-secondary)", marginBottom: 4 }}>Company name *</div>
              <input value={newVendor.name} onChange={e => setNewVendor(v => ({ ...v, name: e.target.value }))}
                placeholder="e.g. Sharma Wood Works" style={INPUT} />
            </div>
            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10 }}>
              <div>
                <div style={{ fontSize: 11, color: "var(--color-text-secondary)", marginBottom: 4 }}>Phone number</div>
                <input value={newVendor.phone} onChange={e => setNewVendor(v => ({ ...v, phone: e.target.value }))}
                  placeholder="+91 XXXXX XXXXX" style={INPUT} />
              </div>
              <div>
                <div style={{ fontSize: 11, color: "var(--color-text-secondary)", marginBottom: 4 }}>Person of correspondence</div>
                <input value={newVendor.contact} onChange={e => setNewVendor(v => ({ ...v, contact: e.target.value }))}
                  placeholder="Contact person name" style={INPUT} />
              </div>
            </div>
            <div>
              <div style={{ fontSize: 11, color: "var(--color-text-secondary)", marginBottom: 4 }}>Location</div>
              <input value={newVendor.location} onChange={e => setNewVendor(v => ({ ...v, location: e.target.value }))}
                placeholder="e.g. Jodhpur" style={INPUT} />
            </div>
          </div>
          <div style={{ display: "flex", gap: 8, justifyContent: "flex-end", marginTop: 12 }}>
            <button onClick={() => setShowNew(false)} style={{ fontSize: 12, padding: "6px 14px", borderRadius: 8, border: "0.5px solid var(--color-border-secondary)", background: "transparent", color: "var(--color-text-secondary)", cursor: "pointer", fontFamily: "inherit" }}>Cancel</button>
            <button onClick={createAndAssign} disabled={saving || !newVendor.name.trim()}
              style={{ fontSize: 12, padding: "6px 16px", borderRadius: 8, border: "none", background: "#C0392B", color: "white", cursor: "pointer", fontFamily: "inherit", fontWeight: 500, opacity: saving ? 0.7 : 1 }}>
              {saving ? "Saving..." : "Save & assign"}
            </button>
          </div>
        </div>
      )}

      {/* Committed date and vendor cost — shown once assigned */}
      {assigned && (
        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10, marginTop: 10 }}>
          <div>
            <div style={{ fontSize: 10, color: "var(--color-text-secondary)", marginBottom: 5 }}>Committed delivery</div>
            <input type="date" key={item.committedDate || ""} defaultValue={item.committedDate || ""}
              onBlur={e => {
                if (e.target.value === (item.committedDate || "")) return;
                const date = e.target.value; onUpdate(changeItem(itemKey(item), i => withPromisedDate(i, date, currentUser?.name), "Committed delivery date"));
              }}
              style={{ width: "100%", fontSize: 12, padding: "6px 10px", borderRadius: 8, border: "0.5px solid var(--color-border-secondary)", background: "var(--color-background-secondary)", color: "var(--color-text-primary)", fontFamily: "inherit" }} />
          </div>
          {role === "admin" && <div>
            <div style={{ fontSize: 10, color: "var(--color-text-secondary)", marginBottom: 5 }}>Vendor cost (₹)</div>
            <input type="number" key={item.vendorCost || ""} defaultValue={item.vendorCost || ""}
              onBlur={e => {
                const parsed = parseFloat(e.target.value) || 0;
                if (parsed === (item.vendorCost || 0)) return;
                const vkey = itemKey(item); onUpdate({ ...order, items: order.items.map(i => itemKey(i) === vkey ? { ...i, vendorCost: parsed } : i), _editLogField: "Vendor cost" });
              }}
              style={{ width: "100%", fontSize: 12, padding: "6px 10px", borderRadius: 8, border: "0.5px solid var(--color-border-secondary)", background: "var(--color-background-secondary)", color: "var(--color-text-primary)", fontFamily: "inherit" }} />
          </div>}
        </div>
      )}
    </div>
  );
}

// ── LINE ITEM PRICE EDITOR ────────────────────────────────
// `item.price` is stored as the LINE TOTAL (unit price × qty — see NewOrderForm), so the
// editor takes a UNIT price and writes unit × qty back. Saving:
//   • re-sums every line price into order.value (replaces any hand-typed order value),
//   • resets costApproved so admin re-approves the margin on the new value,
//   • refuses a total below the advance already received,
//   • logs "Price: <item> ₹old → ₹new · order total ₹a → ₹b" in the edit history
//     (changedBy / changedAt are added by the server).
const inr = n => `₹${Math.round(Number(n) || 0).toLocaleString("en-IN")}`;
const round2 = n => Math.round(n * 100) / 100;
const sumLines = items => items.reduce((s, i) => s + (Number(i.price) || 0), 0);

function ItemPriceEditor({ order, item, canEdit, onUpdate }) {
  const qty = parseInt(item.qty) || 1;
  const lineNow = Number(item.price) || 0;
  const unitNow = round2(lineNow / qty);
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState("");
  const [error, setError] = useState("");

  const draftNum = parseFloat(draft);
  const draftValid = Number.isFinite(draftNum) && draftNum >= 0;
  const newLine = draftValid ? round2(draftNum * qty) : null;
  const itemsSum = sumLines(order.items);
  const valueDiffers = Math.round(Number(order.value) || 0) !== Math.round(itemsSum);

  function start() {
    setDraft(String(unitNow));
    setError("");
    setEditing(true);
  }

  function cancel() {
    setEditing(false);
    setError("");
  }

  function save() {
    if (!draftValid) { setError("Enter a valid price (0 or more)."); return; }
    if (newLine === lineNow) { cancel(); return; }

    const key = itemKey(item);
    const nextItems = order.items.map(i => itemKey(i) === key ? { ...i, price: newLine } : i);
    const newTotal = sumLines(nextItems);
    const advance = amountReceived(order);
    if (newTotal < advance) {
      setError(`Order total would be ${inr(newTotal)}, below the ${inr(advance)} already received. Correct the payments first.`);
      return;
    }

    const shortName = (item.name || "Item").length > 45 ? item.name.slice(0, 45) + "…" : (item.name || "Item");
    const label = `Price: ${shortName} ${inr(lineNow)} → ${inr(newLine)} · order total ${inr(order.value)} → ${inr(newTotal)}`;

    // Function form: builds from the LATEST order, so it can't clobber a change that
    // landed (e.g. an image upload finishing) while the editor was open.
    onUpdate(o => {
      const items = o.items.map(i => itemKey(i) === key ? { ...i, price: newLine } : i);
      return {
        ...o,
        items,
        value: sumLines(items),
        ...(o.costApproved ? { costApproved: false } : {}),
        _editLogField: label,
      };
    });
    setEditing(false);
    setError("");
  }

  if (!editing) {
    return (
      <div style={{ textAlign: "right" }}>
        <div style={{ display: "flex", alignItems: "center", justifyContent: "flex-end", gap: 6 }}>
          <div style={{ fontSize: 15, fontWeight: 500 }}>{formatCurrency(item.price)}</div>
          {canEdit && (
            <button onClick={start} title="Edit price"
              style={{ fontSize: 11, padding: "3px 9px", borderRadius: 6, border: "0.5px solid var(--color-border-secondary)", background: "transparent", color: "var(--color-text-secondary)", cursor: "pointer", fontFamily: "inherit" }}>
              Edit price
            </button>
          )}
        </div>
        {qty > 1 && (
          <div style={{ fontSize: 11, color: "var(--color-text-secondary)" }}>{inr(unitNow)} × {qty}</div>
        )}
      </div>
    );
  }

  return (
    <div style={{ textAlign: "right", minWidth: 220 }}>
      <div style={{ display: "flex", alignItems: "center", justifyContent: "flex-end", gap: 6 }}>
        <span style={{ fontSize: 11, color: "var(--color-text-secondary)" }}>{qty > 1 ? "Unit price ₹" : "Price ₹"}</span>
        <input
          type="number" min="0" step="any" autoFocus value={draft}
          onChange={e => { setDraft(e.target.value); setError(""); }}
          onKeyDown={e => { if (e.key === "Enter") save(); else if (e.key === "Escape") cancel(); }}
          style={{ width: 110, fontSize: 13, padding: "5px 8px", borderRadius: 7, border: "0.5px solid var(--color-border-secondary)", background: "var(--color-background-primary)", color: "var(--color-text-primary)", fontFamily: "inherit", textAlign: "right" }}
        />
        <Btn variant="primary" onClick={save} style={{ padding: "5px 10px" }}>Save</Btn>
        <Btn onClick={cancel} style={{ padding: "5px 10px" }}>Cancel</Btn>
      </div>
      {draftValid && (
        <div style={{ fontSize: 11, color: "var(--color-text-secondary)", marginTop: 4 }}>
          {qty > 1 ? `Line total: ${inr(newLine)} (${qty} × ${inr(draftNum)})` : `Line total: ${inr(newLine)}`}
        </div>
      )}
      {order.costApproved && (
        <div style={{ fontSize: 11, color: "#633806", marginTop: 2 }}>Cost approval will be reset — admin must re-approve.</div>
      )}
      {valueDiffers && (
        <div style={{ fontSize: 11, color: "#633806", marginTop: 2 }}>
          Order total ({inr(order.value)}) differs from the line items ({inr(itemsSum)}). Saving sets it to the line-item sum.
        </div>
      )}
      {error && <div style={{ fontSize: 11, color: "#791F1F", marginTop: 4 }}>{error}</div>}
    </div>
  );
}

// ── LINE ITEM PHOTOS ─────────────────────────────────────
// Saved files are { url } (Cloudinary) or, on older orders, { data } (base64).
function fileSrc(f) {
  return (f && (f.url || f.data)) || "";
}

// A picture (shown as a photo) vs another file such as a PDF (shown as a file tile).
// Files saved without a type are judged by their data/URL so older uploads still show.
function isImageFile(f) {
  if (!f) return false;
  if (f.type) return f.type.startsWith("image/");
  const src = fileSrc(f);
  return src.startsWith("data:image/") || /\.(jpe?g|png|webp|gif|avif|heic)(\?|#|$)/i.test(src);
}

// Opens a saved file full size in a new tab (base64 files go through a blob URL).
function openFile(src) {
  if (!src) return;
  if (src.startsWith("http")) {
    window.open(src, "_blank");
  } else {
    fetch(src).then(r => r.blob()).then(blob => {
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.target = "_blank";
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    });
  }
}

const sectionLabel = { fontSize: 10, color: "var(--color-text-secondary)", textTransform: "uppercase", letterSpacing: "0.4px" };

// One saved photo/file tile; fills its grid cell at the given aspect ratio.
function FileTile({ img, aspect, selected, onClick, onRemove }) {
  const src = fileSrc(img);
  const isImage = isImageFile(img) && src;
  return (
    <div style={{ position: "relative", width: "100%", aspectRatio: aspect }}>
      <div onClick={onClick} title={img.name || ""}
        style={{ width: "100%", height: "100%", borderRadius: 8, border: "0.5px solid var(--color-border-secondary)", overflow: "hidden", cursor: "pointer", outline: selected ? "2px solid var(--color-text-primary)" : "none", outlineOffset: 1 }}>
        {isImage ? (
          <img src={src} alt={img.name || ""} style={{ width: "100%", height: "100%", objectFit: "cover", display: "block" }} />
        ) : (
          <div style={{ width: "100%", height: "100%", background: "var(--color-background-secondary)", display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", gap: 4 }}>
            <i className="ti ti-file" style={{ fontSize: 22, color: "var(--color-text-secondary)" }} />
            <div style={{ fontSize: 9, color: "var(--color-text-secondary)", textAlign: "center", padding: "0 6px", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", maxWidth: "100%" }}>{img.name}</div>
          </div>
        )}
      </div>
      {img.uploading && (
        <div style={{ position: "absolute", inset: 0, borderRadius: 8, background: "rgba(0,0,0,0.45)", display: "flex", alignItems: "center", justifyContent: "center" }}>
          <div style={{ fontSize: 9, color: "white", fontWeight: 500 }}>Uploading</div>
        </div>
      )}
      {onRemove && (
        <button onClick={onRemove} title="Remove image"
          style={{ position: "absolute", top: -6, right: -6, width: 18, height: 18, borderRadius: "50%", background: "#C0392B", border: "none", cursor: "pointer", color: "white", fontSize: 10, display: "flex", alignItems: "center", justifyContent: "center" }}>
          <i className="ti ti-x" />
        </button>
      )}
    </div>
  );
}

function LineItemsTab({ order, role, vendors, orders, onUpdate, onVendorCreated, currentUser }) {
  // Salespeople (and admins) can update product images for an item at any time,
  // independent of which stage it's in. This logs an edit-log entry so it's clear
  // who changed the reference photos and when.
  //
  // Upload flow: each file is uploaded to Cloudinary first (the picture is shown from
  // browser memory with an "Uploading…" overlay). Only when the upload has succeeded is
  // the finished { url } added to the order, as its own small save that is applied on
  // top of the LATEST order. Nothing is ever stored as base64, selecting several photos
  // keeps all of them, and finishing an upload can no longer revert other changes.
  // A failed upload stays visible with Retry / Remove and writes nothing to the order.
  // `field` is either "images" (product photos) or "measurementPhotos".
  const uploads = useUploads((scope, photo) => {
    const cut = scope.lastIndexOf("|");
    const key = scope.slice(0, cut);
    const field = scope.slice(cut + 1);
    return onUpdate(o => ({
      ...o,
      items: o.items.map(i => itemKey(i) === key ? { ...i, [field]: [...(i[field] || []), photo] } : i),
      _editLogField: field === "measurementPhotos" ? "Measurement photos" : "Product images",
    }));
  });
  const pendingFor = (key, field) => uploads.pending.filter(p => p.scope === `${key}|${field}`);
  // Which product photo is shown large, per item (item key -> index in item.images).
  const [heroPick, setHeroPick] = useState({});

  function removeItemImage(key, field, imgIdx) {
    onUpdate(o => ({
      ...o,
      items: o.items.map(i => itemKey(i) === key ? { ...i, [field]: (i[field] || []).filter((_, idx) => idx !== imgIdx) } : i),
      _editLogField: field === "measurementPhotos" ? "Measurement photos" : "Product images",
    }));
  }

  function handleFileSelect(key, field, fileList) {
    uploads.addFiles(`${key}|${field}`, fileList);
  }

  // Opened to everyone — product/measurement images are editable by any role.
  const canEditImages = true;

  // Line prices can be changed by admin and sales only (frontend gate, same as the
  // other admin/sales-only actions — the PUT route itself has no role check).
  const canEditPrice = role === "admin" || role === "sales";

  return (
    <div>
      {order.items.map(item => {
        const key = itemKey(item);
        const images = item.images || [];
        const pendingImages = pendingFor(key, "images");
        // Items with product photos get the gallery column; items without keep one column.
        const hasGallery = images.length > 0 || pendingImages.length > 0;
        // Main photo: the picked one if it is still there and is a picture, else the first picture.
        const pictureIdxs = images.map((img, i) => (isImageFile(img) && fileSrc(img)) ? i : -1).filter(i => i >= 0);
        const picked = heroPick[key];
        const heroIdx = pictureIdxs.includes(picked) ? picked : (pictureIdxs.length > 0 ? pictureIdxs[0] : -1);
        const hero = heroIdx >= 0 ? images[heroIdx] : null;
        const uploadImagesBtn = canEditImages && (
          <label style={{ fontSize: 11, padding: "3px 9px", borderRadius: 6, border: "0.5px solid var(--color-border-secondary)", color: "var(--color-text-secondary)", cursor: "pointer", display: "inline-flex", alignItems: "center", gap: 4 }}>
            <i className="ti ti-upload" style={{ fontSize: 11 }} /> Update images
            <input type="file" accept="image/*" multiple style={{ display: "none" }} onChange={e => { handleFileSelect(key, "images", e.target.files); e.target.value = ""; }} />
          </label>
        );
        const imagesLabel = (
          <div style={sectionLabel}>Product images {images.length > 0 ? `(${images.length})` : ""}</div>
        );
        return (
        <div key={key} style={{ border: "0.5px solid var(--color-border-tertiary)", borderRadius: 12, marginBottom: 14, overflow: "hidden" }}>
          <div style={{ display: "flex", alignItems: "center", gap: 12, padding: "12px 16px", background: "var(--color-background-secondary)", borderBottom: "0.5px solid var(--color-border-tertiary)" }}>
            <div style={{ flex: 1, minWidth: 0 }}>
              <div style={{ fontSize: 15, fontWeight: 500 }}>{item.name}</div>
              <div style={{ fontSize: 11, color: "var(--color-text-secondary)" }}>{item.productId} &middot; Qty: {item.qty}</div>
            </div>
            <ItemPriceEditor order={order} item={item} canEdit={canEditPrice} onUpdate={onUpdate} />
          </div>
          <div style={{ padding: "16px 16px 14px" }}>
            <div className={hasGallery ? "li-body" : undefined} style={{ marginBottom: 14 }}>
              {/* Gallery — big main photo + all product photos as thumbnails.
                  Viewable always, editable any time (not gated by stage). */}
              {hasGallery && (
                <div>
                  {hero && (
                    <div className="li-hero" onClick={() => openFile(fileSrc(hero))} title="Open full size">
                      <img src={fileSrc(hero)} alt={hero.name || item.name} />
                      {hero.uploading && (
                        <div style={{ position: "absolute", inset: 0, background: "rgba(0,0,0,0.45)", display: "flex", alignItems: "center", justifyContent: "center", fontSize: 12, color: "white", fontWeight: 500 }}>Uploading</div>
                      )}
                      <div style={{ position: "absolute", right: 8, bottom: 8, background: "rgba(0,0,0,0.55)", color: "white", fontSize: 11, padding: "3px 8px", borderRadius: 6 }}>
                        {pictureIdxs.length > 1 ? `${pictureIdxs.indexOf(heroIdx) + 1} / ${pictureIdxs.length} \u00b7 ` : ""}tap to enlarge
                      </div>
                    </div>
                  )}
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", margin: hero ? "10px 0 8px" : "0 0 8px" }}>
                    {imagesLabel}
                    {uploadImagesBtn}
                  </div>
                  <div className="li-thumbs">
                    {images.map((img, i) => (
                      <FileTile key={i} img={img} aspect="1" selected={i === heroIdx && pictureIdxs.length > 1}
                        onClick={() => (isImageFile(img) && fileSrc(img)) ? setHeroPick(p => ({ ...p, [key]: i })) : openFile(fileSrc(img))}
                        onRemove={canEditImages ? () => removeItemImage(key, "images", i) : null} />
                    ))}
                    <PendingTiles items={pendingImages} onRetry={uploads.retry} onDismiss={uploads.dismiss} aspect="1" />
                  </div>
                </div>
              )}

              <div style={{ minWidth: 0 }}>
                {/* Specs */}
                <div style={{ ...sectionLabel, marginBottom: 2 }}>Specs</div>
                {[["Wood", item.wood], ["Wood colour", item.woodColour], ["Fabric code", item.fabricCode]].map(([l, v]) => (
                  <div key={l} style={{ display: "flex", justifyContent: "space-between", gap: 12, padding: "8px 0", borderBottom: "0.5px solid var(--color-border-tertiary)", fontSize: 13 }}>
                    <span style={{ color: "var(--color-text-secondary)" }}>{l}</span>
                    <span style={{ fontWeight: v ? 500 : 400, color: v ? "var(--color-text-primary)" : "var(--color-text-secondary)", textAlign: "right" }}>{v || "\u2014"}</span>
                  </div>
                ))}

                {/* No photos yet: a small images section here instead of an empty gallery */}
                {!hasGallery && (
                  <div style={{ marginTop: 16 }}>
                    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 8 }}>
                      {imagesLabel}
                      {uploadImagesBtn}
                    </div>
                    <div style={{ fontSize: 12, color: "var(--color-text-secondary)" }}>No images uploaded yet.</div>
                  </div>
                )}

                {/* Measurement photos — shown and editable here, same upload flow as product images. */}
                <div style={{ marginTop: 16 }}>
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 8, gap: 8 }}>
                    <div style={sectionLabel}>
                      Measurement photos {item.measurementPhotos && item.measurementPhotos.length > 0 ? `(${item.measurementPhotos.length})` : ""}
                    </div>
                    {canEditImages && (
                      <label style={{ fontSize: 11, padding: "3px 9px", borderRadius: 6, border: "0.5px solid var(--color-border-secondary)", color: "var(--color-text-secondary)", cursor: "pointer", display: "inline-flex", alignItems: "center", gap: 4, whiteSpace: "nowrap" }}>
                        <i className="ti ti-upload" style={{ fontSize: 11 }} /> Update measurements
                        <input type="file" accept="image/*,.pdf" multiple style={{ display: "none" }} onChange={e => { handleFileSelect(key, "measurementPhotos", e.target.files); e.target.value = ""; }} />
                      </label>
                    )}
                  </div>
                  {(item.measurementPhotos && item.measurementPhotos.length > 0) || pendingFor(key, "measurementPhotos").length > 0 ? (
                    <div className="li-meas">
                      {(item.measurementPhotos || []).map((img, i) => (
                        <FileTile key={i} img={img} aspect="4 / 3" onClick={() => openFile(fileSrc(img))}
                          onRemove={canEditImages ? () => removeItemImage(key, "measurementPhotos", i) : null} />
                      ))}
                      <PendingTiles items={pendingFor(key, "measurementPhotos")} onRetry={uploads.retry} onDismiss={uploads.dismiss} aspect="4 / 3" />
                    </div>
                  ) : (
                    <div style={{ fontSize: 12, color: "var(--color-text-secondary)" }}>No measurement drawings uploaded yet.</div>
                  )}
                </div>

                {/* Hardware */}
                {item.hardware && item.hardware.length > 0 && (
                  <div style={{ marginTop: 16 }}>
                    <div style={{ ...sectionLabel, marginBottom: 8 }}>Hardware references</div>
                    <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                      {item.hardware.map(h => (
                        <div key={h} style={{ width: 64, height: 64, borderRadius: 8, background: "var(--color-background-tertiary)", border: "0.5px solid var(--color-border-secondary)", display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", gap: 3, cursor: "pointer" }}>
                          <i className="ti ti-photo" style={{ fontSize: 16, color: "var(--color-text-secondary)" }} />
                          <div style={{ fontSize: 9, color: "var(--color-text-secondary)", textAlign: "center", lineHeight: 1.2 }}>{h}</div>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {item.remarks && (
                  <div style={{ marginTop: 16 }}>
                    <div style={{ ...sectionLabel, marginBottom: 4 }}>Remarks</div>
                    <div style={{ fontSize: 13, whiteSpace: "pre-wrap" }}>{item.remarks}</div>
                  </div>
                )}

                {/* Vendor assignment — admin and operations (operations without the cost) */}
                {(role === "admin" || role === "operations") && !item.inStock && (
                  <div style={{ marginTop: 16 }}>
                    <VendorAssign
                      item={item}
                      order={order}
                      vendors={vendors}
                      orders={orders}
                      onUpdate={onUpdate}
                      onVendorCreated={onVendorCreated}
                      role={role}
                      currentUser={currentUser}
                    />
                  </div>
                )}
                {item.inStock && (
                  <div style={{ marginTop: 16, fontSize: 12, color: "var(--color-text-secondary)" }}>
                    <i className="ti ti-box" style={{ marginRight: 6 }} />In stock &mdash; no vendor needed, starts at QC
                  </div>
                )}
              </div>
            </div>
            {/* Production status mini tracker */}
            <div style={{ borderTop: "0.5px solid var(--color-border-tertiary)", paddingTop: 12 }}>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 8 }}>
                <div style={{ fontSize: 10, color: "var(--color-text-secondary)", textTransform: "uppercase", letterSpacing: "0.4px" }}>Production status</div>
                <Badge variant={stageVariant(item.stageIndex)}>{STAGES[item.stageIndex]}</Badge>
              </div>
              <div style={{ display: "flex", alignItems: "flex-start" }}>
                {STAGES.map((s, i) => ({ s, i })).filter(({ i }) => visibleStage(item, i)).map(({ s, i }) => (
                  <div key={s} style={{ display: "flex", flexDirection: "column", alignItems: "center", flex: 1 }}>
                    <div style={{ display: "flex", alignItems: "center", width: "100%" }}>
                      <div style={{ flex: 1, height: 2, background: i === firstVisibleStage(item) ? "transparent" : i <= item.stageIndex ? "#639922" : "var(--color-border-tertiary)" }} />
                      <div style={{ width: 14, height: 14, borderRadius: "50%", flexShrink: 0, background: i < item.stageIndex ? "#639922" : i === item.stageIndex ? "#FAEEDA" : "var(--color-background-primary)", border: `1.5px solid ${i < item.stageIndex ? "#639922" : i === item.stageIndex ? "#BA7517" : "var(--color-border-tertiary)"}` }} />
                      <div style={{ flex: 1, height: 2, background: i === STAGES.length - 1 ? "transparent" : i < item.stageIndex ? "#639922" : "var(--color-border-tertiary)" }} />
                    </div>
                    <div style={{ fontSize: 8, color: i === item.stageIndex ? "#854F0B" : i < item.stageIndex ? "#3B6D11" : "var(--color-text-secondary)", textAlign: "center", marginTop: 4, maxWidth: 52, lineHeight: 1.2 }}>{s.split(" ")[0]}</div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      );})}
      <div style={{ display: "flex", justifyContent: "flex-end", gap: 20, padding: "12px 16px", background: "var(--color-background-secondary)", borderRadius: 8 }}>
        <div><div style={{ fontSize: 12, color: "var(--color-text-secondary)" }}>Items</div><div style={{ fontSize: 15, fontWeight: 500 }}>{order.items.length}</div></div>
        <div style={{ width: 1, background: "var(--color-border-tertiary)" }} />
        <div><div style={{ fontSize: 12, color: "var(--color-text-secondary)" }}>Total order value</div><div style={{ fontSize: 15, fontWeight: 500 }}>{formatCurrency(order.value)}</div></div>
      </div>
    </div>
  );
}

function TrackerTab({ order, role, vendors, onUpdate, currentUser }) {
  const [delayModal, setDelayModal] = useState(null);
  const [qcState, setQcState] = useState({});
  const [problemKey, setProblemKey] = useState(null); // item a problem is being logged for

  function canAdvance(stageIndex) {
    if (role === "admin") return true;
    // Sales take over once an item has left the factory: they mark it delivered to the warehouse
    // and then to the customer (the store receives the goods, so the rep is the one who knows).
    if (role === "sales" && stageIndex >= 6) return true;
    if (role === "qc" && stageIndex >= 4 && stageIndex <= 5) return true;
    // Operations handle the vendor part: they mark an item Raw ready when the vendor finishes it.
    if (role === "operations" && stageIndex === 1) return true;
    return false;
  }

  // IRON-CLAD RULE: an order is never fully delivered until it is fully paid. Part deliveries are fine,
  // but the last item waits for the payment. The server refuses it too (utils/dues.js), also for QC and operations, who don't receive the amounts.
  const due = orderBalance(order);
  const unpaidFor = (item, target) => target === 8 && item.stageIndex < 8 && due > 0
    && order.items.every(i => itemKey(i) === itemKey(item) || i.stageIndex >= 8);

  function isResponsibleSalesperson(order) {
    if (role === "admin") return true;
    return currentUser?.name === order.salesperson;
  }

  // FIX: this function previously never pushed a stageHistory entry, even though
  // it's the actual code path every "Mark complete" / "Proceed to finishing" /
  // "Customer confirmed" button in this file runs through (advanceItemStage on the
  // backend, which does push stageHistory, is never called by the frontend at all —
  // every mutation here goes through the general order PUT instead). Since
  // getStageTimer() (ui.jsx) reads stageHistory to know when an item entered its
  // current stage, SLA timers have been silently non-functional for every stage
  // past stage 0 on every order. Adding the push here fixes that as part of this
  // change, since backward stage-editing depends on stageHistory being accurate too.
  function advancedCopy(i, extraProps = {}) {
    const next = Math.min(i.stageIndex + 1, 8);
    let fp = { ...i.finishingProgress };
    if (i.stageIndex === 3) fp = Object.fromEntries(Object.keys(fp).map(k => [k, "done"]));
    return {
      ...i,
      stageIndex: next,
      finishingProgress: fp,
      stageHistory: [...(i.stageHistory || []), { stageIndex: next, enteredAt: new Date().toISOString() }],
      ...extraProps,
    };
  }

  function advanceItem(itemId, extraProps = {}, editLogField = "Stage advanced") {
    const updated = {
      ...order,
      items: order.items.map(i => itemKey(i) !== itemId ? i : advancedCopy(i, extraProps)),
      _editLogField: editLogField,
    };
    onUpdate(updated);
  }

  // An item can be moved on together with others only where its own card shows a plain
  // "Mark complete" / "Proceed to finishing" button: never past QC (needs pass/fail), never
  // from "Raw ready" before the raw photos are approved, never "Delivered to warehouse".
  function canBulkAdvance(item) {
    if (!(canAdvance(item.stageIndex) && item.stageIndex < 8) || heldFrom(item, item.stageIndex + 1)) return false;
    const name = STAGES[item.stageIndex];
    if (name === "QC" || name === "Delivered to warehouse") return false;
    if (name === "Raw ready" && !item.rawPhotosApproved) return false;
    return true;
  }
  const bulkItems = order.items.filter(canBulkAdvance);
  const [bulkPicked, setBulkPicked] = useState({}); // item key -> true
  const bulkKeys = bulkItems.map(itemKey).filter(k => bulkPicked[k]);

  // One save for all ticked items; each is checked again against the latest order.
  function advanceSelected() {
    const keys = new Set(bulkKeys);
    if (keys.size === 0) return;
    onUpdate(o => ({
      ...o,
      items: o.items.map(i => keys.has(itemKey(i)) && canBulkAdvance(i) ? advancedCopy(i) : i),
      _editLogField: `Stage advanced (${keys.size} items)`,
    }));
    setBulkPicked({});
  }

  // Per-stage data that should be cleared when an item's stage is moved backward
  // past it — e.g. reverting from Packed to Finishing clears the packet count that
  // was recorded for the (now un-reached) Packed stage. Vendor assignment is cleared
  // when reverting below stage 1, since it's the stage-0→1 gate. Dispatch details are
  // intentionally NOT cleared here — they live at the order level, not per item
  // (some orders dispatch items separately, which the current schema doesn't model
  // per-item yet — a separate thing worth addressing on its own, not folded in here).
  function clearDataForRevert(item, targetStage) {
    const cleared = {};
    if (targetStage < 5) cleared.packetCount = 0;
    if (targetStage < 4) { cleared.qcStatus = null; cleared.qcNotes = ""; cleared.qcPhotos = []; }
    if (targetStage < 3) {
      cleared.finishingPhotos = [];
      cleared.finishingProgress = Object.fromEntries((item.finishingSteps || []).map(s => [s, "pending"]));
    }
    if (targetStage < 2) { cleared.rawPhotos = []; cleared.rawPhotosApproved = false; }
    if (targetStage < 1) Object.assign(cleared, noVendorFields(item));
    return cleared;
  }

  // Lets an item's stage be set directly to any of the 9 stages, forward or
  // backward — for correcting an accidental click, not just moving forward one
  // step at a time. Gated by the same canAdvance() permission as everything else
  // in this tab (see the <select> below).
  function setItemStage(itemId, newStageIndex) {
    const target = parseInt(newStageIndex, 10);
    const updated = {
      ...order,
      items: order.items.map(i => {
        if (itemKey(i) !== itemId) return i;
        if (target === i.stageIndex) return i;
        const clearedFields = target < i.stageIndex ? clearDataForRevert(i, target) : {};
        return {
          ...i,
          ...clearedFields,
          stageIndex: target,
          stageHistory: [...(i.stageHistory || []), { stageIndex: target, enteredAt: new Date().toISOString() }],
        };
      }),
      _editLogField: "Stage changed",
    };
    onUpdate(updated);
  }

  function advanceSubStep(itemId, stepName) {
    const updated = {
      ...order,
      items: order.items.map(i => {
        if (itemKey(i) !== itemId) return i;
        const fp = { ...i.finishingProgress };
        const keys = Object.keys(fp);
        fp[stepName] = "done";
        const idx = keys.indexOf(stepName);
        if (idx + 1 < keys.length && fp[keys[idx + 1]] !== "done") fp[keys[idx + 1]] = "active";
        return { ...i, finishingProgress: fp };
      }),
      _editLogField: "Finishing progress",
    };
    onUpdate(updated);
  }

  function applyDelay(itemId, days) {
    const updated = {
      ...order,
      items: order.items.map(i => {
        if (itemKey(i) !== itemId) return i;
        const base = new Date();
        base.setDate(base.getDate() + parseInt(days));
        const newDate = base.toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "numeric" });
        return { ...i, currentDelivery: newDate };
      }),
      _editLogField: "Delivery delay logged",
    };
    onUpdate(updated);
    setDelayModal(null);
  }

  function submitQC(itemId, status) {
    const notes = qcState[itemId]?.notes || "";
    if (status === "fail" && !notes.trim()) {
      alert("Please add a comment explaining why QC failed.");
      return;
    }
    // A failed item stays at QC, held by an open problem, until it is fixed and inspected again.
    if (status === "fail") {
      onUpdate(changeItem(itemId, i => withFailedQC(i, { notes: notes.trim(), by: currentUser?.name }), "QC failed"));
      setQcState(s => ({ ...s, [itemId]: {} }));
      return;
    }
    advanceItem(itemId, { qcStatus: status, qcNotes: notes }, "QC passed");
    setQcState(s => ({ ...s, [itemId]: { ...s[itemId], submitted: true } }));
  }

  return (
    <div>
      {problemKey && <ProblemForm item={order.items.find(i => itemKey(i) === problemKey) || {}} onClose={() => setProblemKey(null)} onSave={p => {
        onUpdate(changeItem(problemKey, i => withProblem(i, { ...p, by: currentUser?.name, stage: STAGES[i.stageIndex] }), "Problem logged"));
        setProblemKey(null);
      }} />}
      {delayModal && (
        <div style={{ position: "fixed", inset: 0, background: "rgba(0,0,0,0.5)", zIndex: 2000, display: "flex", alignItems: "center", justifyContent: "center" }}>
          <div style={{ background: "var(--color-background-primary)", borderRadius: 14, padding: 24, width: 360, boxShadow: "0 10px 40px rgba(0,0,0,0.2)" }}>
            <div style={{ fontSize: 15, fontWeight: 600, marginBottom: 14, color: "var(--color-text-primary)" }}>Log delay</div>
            <div style={{ fontSize: 12, color: "var(--color-text-secondary)", marginBottom: 10 }}>How many days delayed?</div>
            <input type="number" min="1" defaultValue={5} id="delay-days-input"
              style={{ width: "100%", fontSize: 14, padding: "8px 10px", borderRadius: 8, border: "0.5px solid var(--color-border-secondary)", background: "var(--color-background-secondary)", color: "var(--color-text-primary)", fontFamily: "inherit", marginBottom: 16 }} />
            <div style={{ display: "flex", gap: 10, justifyContent: "flex-end" }}>
              <button onClick={() => setDelayModal(null)} style={{ fontSize: 13, padding: "7px 16px", borderRadius: 8, border: "0.5px solid var(--color-border-secondary)", background: "transparent", color: "var(--color-text-secondary)", cursor: "pointer", fontFamily: "inherit" }}>Cancel</button>
              <button onClick={() => applyDelay(delayModal, document.getElementById("delay-days-input").value)}
                style={{ fontSize: 13, padding: "7px 16px", borderRadius: 8, border: "none", background: "#C0392B", color: "white", cursor: "pointer", fontFamily: "inherit" }}>Apply</button>
            </div>
          </div>
        </div>
      )}

      {/* One-tap WhatsApp updates to the customer (opens WhatsApp with the text ready; nothing is sent by the app) */}
      {isResponsibleSalesperson(order) && (() => {
        const name = (order.customer && order.customer.name) || "";
        const phone = order.customer && order.customer.phone;
        const items = order.items || [];
        const dispatched = items.filter(i => i.stageIndex >= 6 && i.stageIndex < 8);
        const allDelivered = items.length > 0 && items.every(i => i.stageIndex >= 8);
        const list = arr => arr.map(i => i.name || "item").join(", ");
        const msgs = [];
        if (allDelivered) msgs.push({ key: "del", label: "Thank customer for the delivery", text: `Dear ${name}, your Induscraft order ${order.id} has been delivered. Thank you for choosing Induscraft! We'd love to hear how you like it. — Induscraft` });
        else if (dispatched.length > 0) msgs.push({ key: "dis", label: `Tell customer: ${dispatched.length === items.length ? "order" : `${dispatched.length} of ${items.length} items`} dispatched`, text: `Dear ${name}, good news! ${dispatched.length === items.length ? `Your Induscraft order ${order.id} has` : `From your Induscraft order ${order.id}, ${list(dispatched)} ${dispatched.length > 1 ? "have" : "has"}`} been dispatched. We'll be in touch to arrange delivery. — Induscraft` });
        const links = msgs.map(m => ({ ...m, href: waLink(phone, m.text) })).filter(m => m.href);
        if (!links.length) return null;
        return (
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center", marginBottom: 14 }}>
            {links.map(m => (
              <a key={m.key} href={m.href} target="_blank" rel="noreferrer" title={m.text}
                style={{ fontSize: 12, padding: "6px 12px", borderRadius: 8, border: "0.5px solid #25A244", background: "#EFFAF1", color: "#1B6E31", textDecoration: "none", display: "inline-flex", alignItems: "center", gap: 5, fontWeight: 500 }}>
                <i className="ti ti-brand-whatsapp" style={{ fontSize: 14 }} /> {m.label}
              </a>
            ))}
          </div>
        );
      })()}

      {bulkItems.length >= 2 && (
        <div style={{ border: "0.5px solid #97C459", background: "#F4F9EC", borderRadius: 12, padding: "12px 16px", marginBottom: 16 }}>
          <div style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap", marginBottom: 8 }}>
            <div style={{ fontSize: 13, fontWeight: 600, color: "#27500A" }}>Move several items together</div>
            <button onClick={() => setBulkPicked(bulkKeys.length === bulkItems.length ? {} : Object.fromEntries(bulkItems.map(i => [itemKey(i), true])))}
              style={{ fontSize: 11, padding: "3px 9px", borderRadius: 6, border: "0.5px solid #97C459", background: "white", color: "#27500A", cursor: "pointer", fontFamily: "inherit" }}>
              {bulkKeys.length === bulkItems.length ? "Untick all" : "Tick all"}
            </button>
            <div style={{ flex: 1 }} />
            <button onClick={advanceSelected} disabled={bulkKeys.length === 0}
              style={{ fontSize: 12, padding: "6px 14px", borderRadius: 8, border: "none", background: bulkKeys.length ? "#639922" : "#B9CFA0", color: "white", cursor: bulkKeys.length ? "pointer" : "default", fontFamily: "inherit", fontWeight: 500, display: "flex", alignItems: "center", gap: 5 }}>
              <i className="ti ti-arrow-right" style={{ fontSize: 13 }} /> Move {bulkKeys.length || ""} to next stage
            </button>
          </div>
          <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
            {bulkItems.map(i => (
              <label key={itemKey(i)} style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 12, cursor: "pointer" }}>
                <input type="checkbox" checked={!!bulkPicked[itemKey(i)]} onChange={e => setBulkPicked(p => ({ ...p, [itemKey(i)]: e.target.checked }))} />
                <span style={{ fontWeight: 500 }}>{i.name || "Item"}</span>
                <span style={{ color: "var(--color-text-secondary)" }}>{STAGES[i.stageIndex]} {"\u2192"} {STAGES[Math.min(i.stageIndex + 1, 8)]}</span>
              </label>
            ))}
          </div>
          <div style={{ fontSize: 11, color: "var(--color-text-secondary)", marginTop: 8 }}>
            Only items that can move with one click are listed. QC, raw-photo approval and warehouse delivery are still done on each item below.
          </div>
        </div>
      )}

      {order.items.map(item => {
        const vendor = vendors.find(v => v.id === item.vendorId);
        const isDelayed = item.originalDelivery !== item.currentDelivery;
        const whatsappUrl = waLink(order.customer && order.customer.phone, `Dear ${order.customer.name}, your order ${order.id} has been slightly delayed. New expected delivery: ${item.currentDelivery}. We apologise for the inconvenience. — Induscraft`);
        const held = heldFrom(item, item.stageIndex + 1);
        const userCanAdvance = canAdvance(item.stageIndex) && item.stageIndex < 8 && !held;
        const canLogProblem = (role === "admin" || role === "operations" || role === "qc") && item.stageIndex < 8;
        // Same permission as the forward-advance buttons, but without the "< 8" cap —
        // stage can be corrected even from the terminal stage (e.g. accidentally
        // marked delivered).
        const canEditStage = canAdvance(item.stageIndex);
        const canMessage = isResponsibleSalesperson(order);
        const localQC = qcState[itemKey(item)] || {};

        return (
          <div key={itemKey(item)} style={{ border: "0.5px solid var(--color-border-tertiary)", borderRadius: 12, marginBottom: 16, overflow: "hidden" }}>
            <div style={{ display: "flex", alignItems: "center", gap: 12, padding: "12px 16px", background: "var(--color-background-secondary)", borderBottom: "0.5px solid var(--color-border-tertiary)" }}>
              <div style={{ flex: 1 }}>
                <div style={{ fontSize: 14, fontWeight: 500, color: "var(--color-text-primary)" }}>{item.name}</div>
                {(role === "admin" || role === "qc") && (
                  <div style={{ fontSize: 11, color: "var(--color-text-secondary)" }}>
                    {vendor ? `${vendor.name} · ${vendor.phone}` : "No vendor assigned"}
                  </div>
                )}
              </div>
              <Badge variant={stageVariant(item.stageIndex)}>{STAGES[item.stageIndex]}</Badge>
              <TimerPill item={item} orderDate={order.date} />
              {canEditStage && (
                <select
                  value={item.stageIndex}
                  onChange={async e => {
                    const chosen = e.target.value; // read before awaiting: the event is gone by then
                    if (parseInt(chosen, 10) < item.stageIndex) {
                      const ok = await confirmAsync({
                        title: "Move this item back?",
                        message: `Move this item back to "${STAGES[parseInt(chosen, 10)]}"? This will clear photos/notes recorded for any stage after that point (vendor assignment included, if reverting before "Processing started"). Dispatch details are not affected.`,
                        confirmLabel: "Move back", danger: true,
                      });
                      if (!ok) return; // controlled select snaps back to the real stage on its own
                    }
                    setItemStage(itemKey(item), chosen);
                  }}
                  title="Correct this item's stage — use if it was accidentally advanced or reverted"
                  style={{ fontSize: 11, padding: "3px 6px", borderRadius: 6, border: "0.5px solid var(--color-border-secondary)", background: "var(--color-background-primary)", color: "var(--color-text-secondary)", fontFamily: "inherit", cursor: "pointer" }}
                >
                  {STAGES.map((s, i) => ({ s, i })).filter(({ i }) => visibleStage(item, i) && (role !== "sales" || i >= 6) && (role !== "operations" || i === 1 || i === 2)).map(({ s, i }) => <option key={s} value={i} disabled={heldFrom(item, i) || unpaidFor(item, i)}>{i}. {s}{unpaidFor(item, i) ? " (payment due)" : ""}</option>)}
                </select>
              )}
              {canLogProblem && <button className="vn-btn" onClick={() => setProblemKey(itemKey(item))}>Report a problem</button>}
            </div>
            {isHeld(item) && (
              <div className="vn-hold">
                <div className="vn-holdtitle"><i className="ti ti-alert-triangle" aria-hidden="true" /> On hold until this problem is fixed</div>
                {openProblems(item).map(f => <ProblemCard key={f.id || f._id} order={order} item={item} flag={f} vendor={vendor} role={role} by={currentUser?.name || ""} onChange={onUpdate} />)}
              </div>
            )}

            {isDelayed && (
              <div style={{ display: "flex", alignItems: "center", gap: 10, padding: "10px 16px", background: "#FAEEDA", borderBottom: "0.5px solid #EF9F27" }}>
                <i className="ti ti-alert-triangle" style={{ fontSize: 16, color: "#854F0B" }} />
                <div style={{ fontSize: 12, color: "#633806", flex: 1 }}>Delayed — original {item.originalDelivery}, now expected {item.currentDelivery}</div>
                {canMessage && whatsappUrl && (
                  <a href={whatsappUrl} target="_blank" rel="noreferrer" style={{ fontSize: 11, padding: "4px 10px", borderRadius: 7, border: "0.5px solid #BA7517", background: "white", color: "#854F0B", cursor: "pointer", textDecoration: "none", display: "flex", alignItems: "center", gap: 4 }}>
                    <i className="ti ti-brand-whatsapp" style={{ fontSize: 13 }} /> Message customer
                  </a>
                )}
              </div>
            )}

            <div style={{ padding: 16 }}>
              {STAGES.map((stageName, i) => ({ stageName, i })).filter(({ i }) => visibleStage(item, i)).map(({ stageName, i }) => {
                const isDone = i < item.stageIndex || (i === 8 && item.stageIndex === 8);
                const isActive = i === item.stageIndex && !(i === 8 && item.stageIndex === 8);
                return (
                  <div key={stageName} style={{ display: "flex", gap: 14, alignItems: "flex-start" }}>
                    <div style={{ display: "flex", flexDirection: "column", alignItems: "center", width: 20, flexShrink: 0, paddingTop: 2 }}>
                      <div style={{ width: 20, height: 20, borderRadius: "50%", flexShrink: 0, background: isDone ? "#639922" : isActive ? "#FAEEDA" : "var(--color-background-primary)", border: `2px solid ${isDone ? "#639922" : isActive ? "#BA7517" : "var(--color-border-tertiary)"}`, display: "flex", alignItems: "center", justifyContent: "center" }}>
                        {isDone && <i className="ti ti-check" style={{ fontSize: 9, color: "white" }} />}
                      </div>
                      {i < STAGES.length - 1 && <div style={{ width: 2, flex: 1, minHeight: 16, background: isDone ? "#639922" : "var(--color-border-tertiary)", margin: "3px 0" }} />}
                    </div>
                    <div style={{ flex: 1, paddingBottom: 16 }}>
                      <div style={{ fontSize: 13, fontWeight: 500, color: isDone ? "#3B6D11" : isActive ? "#854F0B" : "var(--color-text-secondary)", marginBottom: 4, display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 6 }}>
                        <span>{stageName}</span>
                        <div style={{ display: "flex", gap: 6, flexWrap: "wrap", alignItems: "center" }}>
                          {isActive && <TimerPill item={item} orderDate={order.date} />}
                          {isActive && userCanAdvance && stageName !== "QC" && stageName !== "Raw ready" && stageName !== "Delivered to warehouse" && (
                            <button onClick={() => advanceItem(itemKey(item))} style={{ fontSize: 11, padding: "4px 12px", borderRadius: 7, border: "none", background: "#639922", color: "white", cursor: "pointer", fontFamily: "inherit", fontWeight: 500, whiteSpace: "nowrap", display: "flex", alignItems: "center", gap: 4 }}>
                              <i className="ti ti-arrow-right" style={{ fontSize: 12 }} /> {stageName === "Dispatched" ? "Mark delivered to warehouse" : "Mark complete"}
                            </button>
                          )}
                          {isActive && userCanAdvance && stageName === "Raw ready" && item.rawPhotosApproved && (
                            <button onClick={() => advanceItem(itemKey(item))} style={{ fontSize: 11, padding: "4px 12px", borderRadius: 7, border: "none", background: "#639922", color: "white", cursor: "pointer", fontFamily: "inherit", fontWeight: 500, display: "flex", alignItems: "center", gap: 4 }}>
                              <i className="ti ti-arrow-right" style={{ fontSize: 12 }} /> Proceed to finishing
                            </button>
                          )}
                          {isActive && role === "sales" && !userCanAdvance && item.stageIndex < 6 && (
                            <span style={{ fontSize: 11, color: "var(--color-text-secondary)", fontStyle: "italic" }}>In production — you can mark delivery once it's Dispatched</span>
                          )}
                          {isActive && userCanAdvance && stageName === "Raw ready" && !item.rawPhotosApproved && (
                            <span style={{ fontSize: 11, color: "#BA7517", fontStyle: "italic" }}>Awaiting raw photo approval</span>
                          )}
                          {isActive && role === "admin" && (
                            <button onClick={() => setDelayModal(itemKey(item))} style={{ fontSize: 11, padding: "4px 10px", borderRadius: 7, border: "0.5px solid #BA7517", background: "transparent", color: "#854F0B", cursor: "pointer", fontFamily: "inherit" }}>
                              Log delay
                            </button>
                          )}
                        </div>
                      </div>

                      {isDone && stageName === "QC" && item.qcStatus && (
                        <div style={{ fontSize: 12, padding: "6px 10px", borderRadius: 8, background: item.qcStatus === "pass" ? "#EAF3DE" : "#FCEBEB", color: item.qcStatus === "pass" ? "#27500A" : "#791F1F", marginTop: 4 }}>
                          QC {item.qcStatus === "pass" ? "Passed" : "Failed"}{item.qcNotes ? ` — ${item.qcNotes}` : ""}
                        </div>
                      )}
                      {isActive && stageName === "Raw ready" && (
                        <div style={{ marginTop: 8 }}>
                          <div style={{ fontSize: 11, color: "var(--color-text-secondary)", marginBottom: 6 }}>
                            QC team must upload raw product photos. Salesperson approval required before polishing can begin.
                          </div>
                          <StagePhotoStrip
                            photos={item.rawPhotos || []}
                            label="Raw product photos"
                            canUpload={true}
                            onAddPhoto={photo => onUpdate(o => ({ ...o, items: o.items.map(i => itemKey(i) === itemKey(item) ? { ...i, rawPhotos: [...(i.rawPhotos || []), photo] } : i), _editLogField: "Raw product photos" }))}
                          />
                          {(item.rawPhotos || []).length > 0 && !item.rawPhotosApproved && (
                            <div style={{ marginTop: 8 }}>
                              <div style={{ fontSize: 12, color: "var(--color-text-secondary)", marginBottom: 6 }}>
                                Review the raw photos above and approve to allow polishing to begin.
                              </div>
                              <button onClick={() => {
                                const updated = { ...order, items: order.items.map(i => itemKey(i) === itemKey(item) ? { ...i, rawPhotosApproved: true } : i), _editLogField: "Raw photos approved" };
                                onUpdate(updated);
                              }} style={{ fontSize: 12, padding: "6px 14px", borderRadius: 8, border: "none", background: "#639922", color: "white", cursor: "pointer", fontFamily: "inherit", display: "flex", alignItems: "center", gap: 5 }}>
                                <i className="ti ti-check" style={{ fontSize: 13 }} /> Approve — proceed to finishing
                              </button>
                            </div>
                          )}
                          {item.rawPhotosApproved && (
                            <div style={{ fontSize: 12, color: "#27500A", marginTop: 6, fontWeight: 500 }}>
                              <i className="ti ti-check" style={{ fontSize: 13, marginRight: 4 }} />Raw photos approved — polishing can begin
                            </div>
                          )}
                        </div>
                      )}

                      {isDone && (
                        <div>
                          <div style={{ fontSize: 11, color: "var(--color-text-secondary)", marginBottom: 4 }}>Completed</div>
                          {stageName === "Raw ready" && (item.rawPhotos || []).length > 0 && (
                            <StagePhotoStrip photos={item.rawPhotos} label="Raw product photos" canUpload={false} />
                          )}
                          {stageName === "Finishing" && (item.finishingPhotos || []).length > 0 && (
                            <StagePhotoStrip photos={item.finishingPhotos} label="In-progress photos" canUpload={false} />
                          )}
                          {stageName === "QC" && (item.qcPhotos || []).length > 0 && (
                            <StagePhotoStrip photos={item.qcPhotos} label="QC inspection photos" canUpload={false} />
                          )}
                        </div>
                      )}

                      {isActive && stageName === "Processing started" && vendor && (
                        <div style={{ fontSize: 12, color: "var(--color-text-secondary)", background: "var(--color-background-secondary)", padding: "8px 10px", borderRadius: 8, marginTop: 4 }}>
                          {vendor.name} &middot; Committed: {item.committedDate || "—"}
                        </div>
                      )}

                      {isActive && stageName === "Finishing" && (
                        <div style={{ marginTop: 6, display: "flex", flexDirection: "column", gap: 6 }}>
                          {item.finishingSteps.map(step => {
                            const status = item.finishingProgress[step] || "pending";
                            return (
                              <div key={step} style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 12 }}>
                                <div style={{ width: 10, height: 10, borderRadius: "50%", background: status === "done" ? "#639922" : status === "active" ? "#BA7517" : "transparent", border: `1.5px solid ${status === "done" ? "#639922" : status === "active" ? "#BA7517" : "var(--color-border-secondary)"}`, flexShrink: 0 }} />
                                <span style={{ color: status === "done" ? "#3B6D11" : status === "active" ? "#854F0B" : "var(--color-text-secondary)", fontWeight: status === "active" ? 500 : 400 }}>{step}</span>
                                <span style={{ fontSize: 11, color: "var(--color-text-secondary)", marginLeft: "auto" }}>{status === "done" ? "Done" : status === "active" ? "In progress" : "Pending"}</span>
                                {status !== "done" && (
                                  <button onClick={() => advanceSubStep(itemKey(item), step)} style={{ fontSize: 10, padding: "2px 8px", borderRadius: 6, border: "0.5px solid #639922", background: "transparent", color: "#3B6D11", cursor: "pointer", fontFamily: "inherit" }}>Done</button>
                                )}
                              </div>
                            );
                          })}
                          <StagePhotoStrip
                            photos={item.finishingPhotos || []}
                            label="In-progress photos"
                            canUpload={true}
                            onAddPhoto={photo => onUpdate(o => ({ ...o, items: o.items.map(i => itemKey(i) === itemKey(item) ? { ...i, finishingPhotos: [...(i.finishingPhotos || []), photo] } : i), _editLogField: "In-progress photos" }))}
                          />
                        </div>
                      )}

                      {isActive && stageName === "QC" && (
                        <div style={{ marginTop: 8 }}>
                          {held ? <div style={{ fontSize: 12, color: "#791F1F" }}>Failed QC or on hold. It can be inspected again once the problem above is fixed.</div> : !localQC.submitted ? (
                            <>
                              <div style={{ fontSize: 11, color: "var(--color-text-secondary)", marginBottom: 6 }}>QC notes</div>
                              <textarea
                                value={localQC.notes || ""}
                                onChange={e => setQcState(s => ({ ...s, [itemKey(item)]: { ...s[itemKey(item)], notes: e.target.value } }))}
                                placeholder="Describe findings, issues, or observations..."
                                style={{ width: "100%", fontSize: 12, padding: "8px 10px", borderRadius: 8, border: "0.5px solid var(--color-border-secondary)", background: "var(--color-background-secondary)", color: "var(--color-text-primary)", fontFamily: "inherit", resize: "vertical", minHeight: 70, marginBottom: 10 }}
                              />
                              <div style={{ display: "flex", gap: 8 }}>
                                <button onClick={() => submitQC(itemKey(item), "pass")} style={{ flex: 1, fontSize: 12, padding: "8px", borderRadius: 8, border: "none", background: "#639922", color: "white", cursor: "pointer", fontFamily: "inherit", fontWeight: 500, display: "flex", alignItems: "center", justifyContent: "center", gap: 5 }}>
                                  <i className="ti ti-check" style={{ fontSize: 14 }} /> Pass QC
                                </button>
                                <button onClick={() => submitQC(itemKey(item), "fail")} style={{ flex: 1, fontSize: 12, padding: "8px", borderRadius: 8, border: "none", background: "#C0392B", color: "white", cursor: "pointer", fontFamily: "inherit", fontWeight: 500, display: "flex", alignItems: "center", justifyContent: "center", gap: 5 }}>
                                  <i className="ti ti-x" style={{ fontSize: 14 }} /> Fail QC
                                </button>
                              </div>
                            </>
                          ) : (
                            <div style={{ fontSize: 12, color: "var(--color-text-secondary)" }}>QC submitted.</div>
                          )}

                          <StagePhotoStrip
                            photos={item.qcPhotos || []}
                            label="QC inspection photos"
                            canUpload={true}
                            onAddPhoto={photo => onUpdate(o => ({ ...o, items: o.items.map(i => itemKey(i) === itemKey(item) ? { ...i, qcPhotos: [...(i.qcPhotos || []), photo] } : i), _editLogField: "QC inspection photos" }))}
                          />
                        </div>
                      )}

                      {isActive && stageName === "Packed" && (
                        <div style={{ marginTop: 8 }}>
                          <div style={{ fontSize: 11, color: "var(--color-text-secondary)", marginBottom: 6 }}>Number of packets for this item</div>
                          <div style={{ display: "flex", gap: 10, alignItems: "center" }}>
                            <input type="number" min="1" key={item.packetCount || ""} defaultValue={item.packetCount || ""}
                              placeholder="e.g. 3"
                              onBlur={e => {
                                const updated = { ...order, items: order.items.map(i => itemKey(i) === itemKey(item) ? { ...i, packetCount: parseInt(e.target.value) || 0 } : i), _editLogField: "Packet count" };
                                onUpdate(updated);
                              }}
                              style={{ width: 120, fontSize: 13, padding: "7px 10px", borderRadius: 8, border: "0.5px solid var(--color-border-secondary)", background: "var(--color-background-secondary)", color: "var(--color-text-primary)", fontFamily: "inherit" }} />
                            <span style={{ fontSize: 12, color: "var(--color-text-secondary)" }}>packets</span>
                          </div>
                          {item.packetCount > 0 && (
                            <div style={{ fontSize: 12, color: "#27500A", marginTop: 6, fontWeight: 500 }}>
                              <i className="ti ti-package" style={{ fontSize: 12, marginRight: 4 }} />{item.packetCount} packets recorded
                            </div>
                          )}
                        </div>
                      )}

                      {isActive && stageName === "Delivered to warehouse" && (
                        <div style={{ marginTop: 6 }}>
                          <div style={{ fontSize: 12, color: "var(--color-text-secondary)", marginBottom: 8 }}>
                            <i className="ti ti-clock" style={{ fontSize: 13, marginRight: 4 }} />
                            Item is at warehouse. Waiting for customer to confirm availability before delivery.
                          </div>
                          {(role === "admin" || role === "sales") && !held && unpaidFor(item, 8) && (
                            <div style={{ fontSize: 12, padding: "8px 10px", borderRadius: 8, background: "#FCEBEB", color: "#791F1F" }}>
                              <i className="ti ti-lock" style={{ fontSize: 13, marginRight: 4 }} />
                              {inr(due)} is still due. {order.items.length > 1 ? "This is the last item to deliver, so log" : "Log"} the payment in the Payments tab first.
                            </div>
                          )}
                          {(role === "admin" || role === "sales") && !held && !unpaidFor(item, 8) && (
                            <button onClick={() => advanceItem(itemKey(item))} style={{ fontSize: 12, padding: "6px 14px", borderRadius: 8, border: "none", background: "#639922", color: "white", cursor: "pointer", fontFamily: "inherit", display: "flex", alignItems: "center", gap: 5 }}>
                              <i className="ti ti-check" style={{ fontSize: 13 }} /> Customer confirmed — deliver now
                            </button>
                          )}
                        </div>
                      )}

                      {stageName === "Delivered to customer" && item.stageIndex < 8 && (
                        <div style={{ marginTop: 6 }}>
                          <div style={{ fontSize: 12, color: "var(--color-text-secondary)" }}>
                            Item will appear here once dispatched and delivered to warehouse.
                          </div>
                        </div>
                      )}

                      {stageName === "Delivered to customer" && item.stageIndex === 8 && (
                        <div style={{ marginTop: 6, display: "flex", alignItems: "center", gap: 8 }}>
                          <i className="ti ti-circle-check" style={{ fontSize: 16, color: "#639922" }} />
                          <span style={{ fontSize: 12, color: "#3B6D11", fontWeight: 500 }}>Delivered to customer</span>
                        </div>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>

            <div style={{ display: "flex", gap: 16, padding: "10px 16px", background: "var(--color-background-secondary)", borderTop: "0.5px solid var(--color-border-tertiary)" }}>
              <div><div style={{ fontSize: 10, color: "var(--color-text-secondary)" }}>Original delivery</div><div style={{ fontSize: 12, fontWeight: 500, color: "var(--color-text-primary)" }}>{item.originalDelivery}</div></div>
              <div style={{ width: 1, background: "var(--color-border-tertiary)" }} />
              <div><div style={{ fontSize: 10, color: "var(--color-text-secondary)" }}>Current expected</div><div style={{ fontSize: 12, fontWeight: 500, color: isDelayed ? "#791F1F" : "var(--color-text-primary)" }}>{item.currentDelivery}{isDelayed && " (delayed)"}</div></div>
              {item.packetCount > 0 && (
                <>
                  <div style={{ width: 1, background: "var(--color-border-tertiary)" }} />
                  <div><div style={{ fontSize: 10, color: "var(--color-text-secondary)" }}>Packets</div><div style={{ fontSize: 12, fontWeight: 500, color: "var(--color-text-primary)" }}>{item.packetCount}</div></div>
                </>
              )}
            </div>
          </div>
        );
      })}
    </div>
  );
}

function VendorsTab({ order, vendors, role, onVendorClick }) {
  const [printKey, setPrintKey] = useState(null);
  const totalVendorCost = order.items.reduce((s, i) => s + (i.vendorCost || 0), 0);
  // Same margin as the admin Costs tab (costing.js): order value without GST, less vendor and
  // polishing costs per item, whole-order costs and local expenses.
  const gstRate = useGstRate(role === "admin" || role === "accountant");
  const costing = orderCosting(order, gstRate);
  // In-stock items have no vendor, so they are left out of vendor assignments and PO exports.
  const vendorItems = order.items.filter(i => !i.inStock);
  const stockItems = order.items.filter(i => i.inStock);
  return (
    <div>
      <SectionTitle>Vendor assignments</SectionTitle>
      {stockItems.length > 0 && (
        <div style={{ fontSize: 12, color: "var(--color-text-secondary)", marginBottom: 12 }}>
          <i className="ti ti-box" style={{ marginRight: 6 }} />
          {stockItems.length === 1 ? "1 item is" : `${stockItems.length} items are`} in stock and need no vendor: {stockItems.map(i => i.name).join(", ")}
        </div>
      )}
      {vendorItems.map(item => {
        const vendor = vendors.find(v => v.id === item.vendorId);
        const status = vendorStatus(item);
        return (
          <div key={itemKey(item)} style={{ border: "0.5px solid var(--color-border-tertiary)", borderRadius: 12, marginBottom: 14, overflow: "hidden" }}>
            <div style={{ display: "flex", alignItems: "center", gap: 12, padding: "12px 16px", background: "var(--color-background-secondary)", borderBottom: "0.5px solid var(--color-border-tertiary)" }}>
              <div style={{ width: 36, height: 36, borderRadius: "50%", background: "#EEEDFE", display: "flex", alignItems: "center", justifyContent: "center", fontSize: 12, fontWeight: 500, color: "#3C3489" }}>{vendor?.initials || "?"}</div>
              <div style={{ flex: 1 }}>
                <div style={{ fontSize: 14, fontWeight: 500 }}>{vendor?.name || "Not assigned"}</div>
                <div style={{ fontSize: 11, color: "var(--color-text-secondary)" }}>{vendor?.contact && <span>{vendor.contact} &middot; </span>}{vendor?.phone} &middot; {vendor?.location}</div>
              </div>
              {vendor && (role === "admin" || role === "operations") && (
                <Go to={vendorHref(vendor.id)} onGo={() => onVendorClick(vendor.id)} style={{ fontSize: 11, padding: "5px 10px", borderRadius: 8, border: "0.5px solid var(--color-border-secondary)", background: "var(--color-background-primary)", color: "var(--color-text-primary)", cursor: "pointer", display: "flex", alignItems: "center", gap: 4, fontFamily: "inherit" }}>
                  <i className="ti ti-external-link" style={{ fontSize: 12 }} /> View vendor
                </Go>
              )}
            </div>
            <div style={{ padding: "14px 16px" }}>
              <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 13 }}>
                <thead>
                  <tr>
                    {["Item", ...(role === "admin" || role === "accountant" ? ["Vendor cost"] : []), "Committed by", "Finished", "Status"].map(h => (
                      <th key={h} style={{ textAlign: "left", fontSize: 10, color: "var(--color-text-secondary)", padding: "6px 8px", borderBottom: "0.5px solid var(--color-border-tertiary)", fontWeight: 500, textTransform: "uppercase", letterSpacing: "0.4px" }}>{h}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  <tr>
                    <td style={{ padding: "8px 8px" }}>{item.name}</td>
                    {(role === "admin" || role === "accountant") && <td style={{ padding: "8px 8px", fontWeight: 500 }}>{item.vendorCost ? formatCurrency(item.vendorCost) : "—"}</td>}
                    <td style={{ padding: "8px 8px", color: "var(--color-text-secondary)" }}>{item.committedDate || "—"}</td>
                    <td style={{ padding: "8px 8px", color: status.key === "doneLate" ? "#791F1F" : "#27500A" }}>{showDate(finishDate(item))}</td>
                    <td style={{ padding: "8px 8px" }}>
                      <StatusPill status={status} />
                    </td>
                  </tr>
                </tbody>
              </table>
              {item.flags.length > 0 && (
                <div style={{ border: "0.5px solid #F09595", borderRadius: 8, padding: "10px 12px", background: "#FCEBEB", marginTop: 10 }}>
                  {item.flags.map((f, idx) => (
                    <div key={idx} style={{ display: "flex", gap: 10, padding: "6px 0" }}>
                      <span style={{ fontSize: 11, fontWeight: 500, padding: "2px 7px", borderRadius: 7, background: "#FCEBEB", color: "#791F1F", flexShrink: 0, border: "0.5px solid #F09595" }}>{f.type}</span>
                      <div><div style={{ fontSize: 12 }}>{f.desc}</div><div style={{ fontSize: 11, color: "#A32D2D", marginTop: 2 }}>{f.stage} &middot; {f.date}</div></div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        );
      })}

      {(role === "admin" || role === "accountant") && (
        <>
          <div style={{ height: 0.5, background: "var(--color-border-tertiary)", margin: "16px 0" }} />
          <SectionTitle>Cost summary</SectionTitle>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(4, 1fr)", gap: 10, marginBottom: 16 }}>
            <StatCard label="Total vendor cost" value={formatCurrency(totalVendorCost)} />
            <StatCard label="Local expenses" value={formatCurrency(localExpenseTotal(order))} />
            <StatCard label="Order value" value={formatCurrency(order.value)} />
            <StatCard label="Margin" value={formatCurrency(costing.margin)} valueColor={costing.margin < 0 ? "#791F1F" : "#27500A"} sub={`${costing.marginPct.toFixed(1)}% of value without GST (${costing.gstRate}%), after all costs`} />
          </div>
          {role === "accountant" && (order.localExpenses || []).length > 0 && (
            <div style={{ marginBottom: 16 }}>
              <LocalExpensesPanel order={order} role="accountant" onUpdate={() => {}} />
            </div>
          )}
        </>
      )}
      {printKey && <PrintView order={order} vendors={vendors} initialType="vendor" onlyItemKey={printKey} onClose={() => setPrintKey(null)} />}
      {(role === "admin" || role === "operations") && (
        <>
          <div style={{ height: 0.5, background: "var(--color-border-tertiary)", margin: "16px 0" }} />
          <SectionTitle>Purchase orders</SectionTitle>
          {vendorItems.length === 0 && <div style={{ fontSize: 12, color: "var(--color-text-secondary)" }}>No vendor purchase orders — all items are in stock.</div>}
          {vendorItems.map(item => {
            const vendor = vendors.find(v => v.id === item.vendorId);
            return (
              <div key={itemKey(item)} style={{ display: "flex", alignItems: "center", justifyContent: "space-between", padding: "10px 12px", border: "0.5px solid var(--color-border-tertiary)", borderRadius: 8, marginBottom: 8 }}>
                <div>
                  <div style={{ fontSize: 13, fontWeight: 500 }}><i className="ti ti-file-text" style={{ fontSize: 14, marginRight: 6, color: "var(--color-text-secondary)" }} />{vendor?.name || "Unassigned"} — PO</div>
                  <div style={{ fontSize: 11, color: "var(--color-text-secondary)", marginTop: 2 }}>{item.name} &middot; Due {item.committedDate || "—"}</div>
                </div>
                <Btn onClick={() => setPrintKey(itemKey(item))}><i className="ti ti-printer" style={{ fontSize: 13 }} /> Print or save PDF</Btn>
              </div>
            );
          })}
        </>
      )}
    </div>
  );
}

const PAYMENT_MODES = ["UPI", "Bank transfer", "Cash", "Cheque", "Card", "Payment link", "QR code"];
const payKey = p => p._id || p.id;

function PaymentsTab({ order, role, onUpdate, currentUser, onServerOrder }) {
  const [newPayment, setNewPayment] = useState({ amount: "", date: "", mode: "UPI", ref: "", notes: "" });
  // Edit / delete (Sanskar only). Only payments the server has saved (they have an _id) can be changed.
  const canEditPayments = String(currentUser?.username || "").toLowerCase() === PAYMENT_EDITOR_USERNAME && typeof onServerOrder === "function";
  const [editing, setEditing] = useState(null); // { key, amount, date, mode, ref }
  const [busyKey, setBusyKey] = useState(null);
  const [payError, setPayError] = useState("");
  const totalPaid = order.payments.reduce((s, p) => s + (Number(p.amount) || 0), 0);
  const balance = order.value - totalPaid;
  const pct = Math.round((totalPaid / order.value) * 100) || 0;

  function addPayment() {
    if (!newPayment.amount || !newPayment.date) return;
    const updated = { ...order, payments: [...order.payments, { id: `p${Date.now()}`, date: newPayment.date, amount: parseInt(newPayment.amount), mode: newPayment.mode, ref: newPayment.ref, by: currentUser?.name || "" }], _editLogField: "Payment logged" };
    onUpdate(updated);
    setNewPayment({ amount: "", date: "", mode: "UPI", ref: "", notes: "" });
  }

  function startEdit(p) {
    setPayError("");
    setEditing({ key: payKey(p), amount: String(p.amount ?? ""), date: p.date || "", mode: p.mode || "UPI", ref: p.ref || "" });
  }

  async function saveEdit(p) {
    const amount = Number(editing.amount);
    if (!Number.isFinite(amount) || amount <= 0) { setPayError("Enter an amount more than 0."); return; }
    if (!editing.date) { setPayError("Enter a date."); return; }
    setBusyKey(payKey(p)); setPayError("");
    try {
      const saved = await editPayment(order.id, p._id, { amount, date: editing.date, mode: editing.mode, ref: editing.ref });
      onServerOrder(saved);
      setEditing(null);
    } catch (err) {
      setPayError((err && err.message) || "Could not save the payment. Nothing was changed.");
    } finally {
      setBusyKey(null);
    }
  }

  async function removePayment(p) {
    const ok = await confirmAsync({
      title: "Delete this payment?",
      message: `${inr(p.amount)}${p.mode ? ` · ${p.mode}` : ""}${p.date ? ` · ${p.date}` : ""} will be removed from ${order.id} and the balance recalculated. This is recorded in the order's edit history.`,
      confirmLabel: "Delete payment",
      danger: true,
    });
    if (!ok) return;
    setBusyKey(payKey(p)); setPayError("");
    try {
      const saved = await deletePayment(order.id, p._id);
      onServerOrder(saved);
      if (editing && editing.key === payKey(p)) setEditing(null);
    } catch (err) {
      setPayError((err && err.message) || "Could not delete the payment. Nothing was changed.");
    } finally {
      setBusyKey(null);
    }
  }

  const cellInput = { width: "100%", fontSize: 12, padding: "5px 7px", borderRadius: 7, border: "0.5px solid var(--color-border-secondary)", background: "var(--color-background-primary)", color: "var(--color-text-primary)", fontFamily: "inherit" };
  const iconBtn = { fontSize: 13, padding: "3px 6px", borderRadius: 6, border: "0.5px solid var(--color-border-tertiary)", background: "transparent", color: "var(--color-text-secondary)", cursor: "pointer", fontFamily: "inherit" };
  const td = { padding: "10px 12px", borderBottom: "0.5px solid var(--color-border-tertiary)" };

  const modeColors = {
    UPI: { bg: "#EEEDFE", fg: "#3C3489" },
    "Bank transfer": { bg: "#E1F5EE", fg: "#085041" },
    Cash: { bg: "#EAF3DE", fg: "#27500A" },
    Cheque: { bg: "#F1EFE8", fg: "#444441" },
    Card: { bg: "#E6F1FB", fg: "#0C447C" },
    "Payment link": { bg: "#FAEEDA", fg: "#633806" },
    "QR code": { bg: "#FAECE7", fg: "#712B13" },
  };

  return (
    <div>
      <div style={{ display: "flex", justifyContent: "flex-end", marginBottom: 16 }}>
        <Btn><i className="ti ti-download" style={{ fontSize: 13 }} /> Export payment report</Btn>
      </div>
      <div style={{ display: "grid", gridTemplateColumns: "repeat(3, 1fr)", gap: 10, marginBottom: 16 }}>
        <StatCard label="Order value" value={formatCurrency(order.value)} />
        <StatCard label="Total received" value={formatCurrency(totalPaid)} valueColor="#27500A" />
        <StatCard label="Balance due" value={formatCurrency(balance)} valueColor="#633806" />
      </div>
      <div style={{ marginBottom: 20 }}>
        <div style={{ display: "flex", justifyContent: "space-between", fontSize: 11, color: "var(--color-text-secondary)", marginBottom: 6 }}>
          <span>Payment progress</span><span style={{ fontWeight: 500, color: "var(--color-text-primary)" }}>{pct}% received</span>
        </div>
        <div style={{ height: 6, background: "var(--color-background-tertiary)", borderRadius: 3, overflow: "hidden" }}>
          <div style={{ height: "100%", background: "#639922", borderRadius: 3, width: `${pct}%`, transition: "width 0.3s" }} />
        </div>
      </div>
      <SectionTitle>Payment history</SectionTitle>
      <div style={{ background: "var(--color-background-primary)", border: "0.5px solid var(--color-border-tertiary)", borderRadius: 12, overflow: "hidden", marginBottom: 20 }}>
        <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 13 }}>
          <thead>
            <tr style={{ background: "var(--color-background-secondary)" }}>
              {["#", "Date", "Amount", "Mode", "Reference", "By", ...(canEditPayments ? [""] : [])].map(h => (
                <th key={h} style={{ textAlign: "left", fontSize: 10, color: "var(--color-text-secondary)", padding: "8px 12px", borderBottom: "0.5px solid var(--color-border-tertiary)", fontWeight: 500, textTransform: "uppercase", letterSpacing: "0.4px" }}>{h}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {order.payments.length === 0 && (
              <tr><td colSpan={canEditPayments ? 7 : 6} style={{ padding: 20, textAlign: "center", color: "var(--color-text-secondary)", fontSize: 13 }}>No payments logged yet</td></tr>
            )}
            {order.payments.map((p, idx) => {
              const mc = modeColors[p.mode] || modeColors.Cash;
              const k = payKey(p);
              const busy = busyKey === k;
              if (canEditPayments && editing && editing.key === k) {
                return (
                  <tr key={k} style={{ background: "var(--color-background-secondary)" }}>
                    <td style={{ ...td, color: "var(--color-text-secondary)" }}>0{idx + 1}</td>
                    <td style={td}><input type="date" value={editing.date} onChange={e => setEditing(x => ({ ...x, date: e.target.value }))} style={cellInput} /></td>
                    <td style={td}><input type="number" min="1" value={editing.amount} onChange={e => setEditing(x => ({ ...x, amount: e.target.value }))} style={cellInput} /></td>
                    <td style={td}>
                      <select value={editing.mode} onChange={e => setEditing(x => ({ ...x, mode: e.target.value }))} style={cellInput}>
                        {[...new Set([...PAYMENT_MODES, editing.mode].filter(Boolean))].map(m => <option key={m}>{m}</option>)}
                      </select>
                    </td>
                    <td style={td}><input value={editing.ref} onChange={e => setEditing(x => ({ ...x, ref: e.target.value }))} placeholder="Reference" style={cellInput} /></td>
                    <td style={{ ...td, color: "var(--color-text-secondary)" }}>{p.by}</td>
                    <td style={{ ...td, whiteSpace: "nowrap", textAlign: "right" }}>
                      <button onClick={() => saveEdit(p)} disabled={busy} style={{ ...iconBtn, background: "#639922", color: "white", border: "none", marginRight: 4 }}>{busy ? "Saving…" : "Save"}</button>
                      <button onClick={() => { setEditing(null); setPayError(""); }} disabled={busy} style={iconBtn}>Cancel</button>
                    </td>
                  </tr>
                );
              }
              return (
                <tr key={k}>
                  <td style={{ padding: "10px 12px", borderBottom: "0.5px solid var(--color-border-tertiary)", color: "var(--color-text-secondary)" }}>0{idx + 1}</td>
                  <td style={{ padding: "10px 12px", borderBottom: "0.5px solid var(--color-border-tertiary)" }}>{p.date}</td>
                  <td style={{ padding: "10px 12px", borderBottom: "0.5px solid var(--color-border-tertiary)", fontWeight: 500 }}>{formatCurrency(p.amount)}</td>
                  <td style={{ padding: "10px 12px", borderBottom: "0.5px solid var(--color-border-tertiary)" }}><span style={{ fontSize: 11, padding: "2px 7px", borderRadius: 7, fontWeight: 500, background: mc.bg, color: mc.fg }}>{p.mode}</span></td>
                  <td style={{ padding: "10px 12px", borderBottom: "0.5px solid var(--color-border-tertiary)", fontSize: 12, color: "var(--color-text-secondary)" }}>{p.ref || "—"}</td>
                  <td style={{ padding: "10px 12px", borderBottom: "0.5px solid var(--color-border-tertiary)", color: "var(--color-text-secondary)" }}>{p.by}</td>
                  {canEditPayments && (
                    <td style={{ ...td, whiteSpace: "nowrap", textAlign: "right" }}>
                      {p._id ? (
                        <>
                          <button onClick={() => startEdit(p)} disabled={busy || !!busyKey} title="Edit payment" style={{ ...iconBtn, marginRight: 4 }}><i className="ti ti-pencil" /></button>
                          <button onClick={() => removePayment(p)} disabled={busy || !!busyKey} title="Delete payment" style={{ ...iconBtn, color: "#A32D2D" }}>{busy ? "…" : <i className="ti ti-trash" />}</button>
                        </>
                      ) : <span style={{ fontSize: 11, color: "var(--color-text-secondary)" }}>Saving…</span>}
                    </td>
                  )}
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      {payError && (
        <div style={{ fontSize: 12, color: "#A32D2D", background: "#FCEBEB", borderRadius: 8, padding: "8px 12px", marginTop: -12, marginBottom: 20 }}>{payError}</div>
      )}
      <div style={{ border: "0.5px solid var(--color-border-tertiary)", borderRadius: 12, padding: "14px 16px" }}>
        <div style={{ fontSize: 13, fontWeight: 500, marginBottom: 12 }}>Log new payment</div>
        <div style={{ display: "grid", gridTemplateColumns: "repeat(3, 1fr)", gap: 10, marginBottom: 10 }}>
          {[{ label: "Amount (₹)", key: "amount", type: "number", placeholder: "0" }, { label: "Date", key: "date", type: "date" }].map(f => (
            <div key={f.key}>
              <div style={{ fontSize: 11, color: "var(--color-text-secondary)", marginBottom: 5 }}>{f.label}</div>
              <input type={f.type} placeholder={f.placeholder} value={newPayment[f.key]} onChange={e => setNewPayment(p => ({ ...p, [f.key]: e.target.value }))}
                style={{ width: "100%", fontSize: 13, padding: "7px 10px", borderRadius: 8, border: "0.5px solid var(--color-border-secondary)", background: "var(--color-background-primary)", color: "var(--color-text-primary)", fontFamily: "inherit" }} />
            </div>
          ))}
          <div>
            <div style={{ fontSize: 11, color: "var(--color-text-secondary)", marginBottom: 5 }}>Mode</div>
            <select value={newPayment.mode} onChange={e => setNewPayment(p => ({ ...p, mode: e.target.value }))}
              style={{ width: "100%", fontSize: 13, padding: "7px 10px", borderRadius: 8, border: "0.5px solid var(--color-border-secondary)", background: "var(--color-background-primary)", color: "var(--color-text-primary)", fontFamily: "inherit" }}>
              {PAYMENT_MODES.map(m => <option key={m}>{m}</option>)}
            </select>
          </div>
        </div>
        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr auto", gap: 10 }}>
          <div>
            <div style={{ fontSize: 11, color: "var(--color-text-secondary)", marginBottom: 5 }}>Reference / UTR</div>
            <input value={newPayment.ref} onChange={e => setNewPayment(p => ({ ...p, ref: e.target.value }))} placeholder="Transaction reference"
              style={{ width: "100%", fontSize: 13, padding: "7px 10px", borderRadius: 8, border: "0.5px solid var(--color-border-secondary)", background: "var(--color-background-primary)", color: "var(--color-text-primary)", fontFamily: "inherit" }} />
          </div>
          <div>
            <div style={{ fontSize: 11, color: "var(--color-text-secondary)", marginBottom: 5 }}>Notes</div>
            <input value={newPayment.notes} onChange={e => setNewPayment(p => ({ ...p, notes: e.target.value }))} placeholder="Optional"
              style={{ width: "100%", fontSize: 13, padding: "7px 10px", borderRadius: 8, border: "0.5px solid var(--color-border-secondary)", background: "var(--color-background-primary)", color: "var(--color-text-primary)", fontFamily: "inherit" }} />
          </div>
          <div style={{ display: "flex", alignItems: "flex-end" }}>
            <button onClick={addPayment} style={{ fontSize: 12, padding: "8px 16px", borderRadius: 8, border: "0.5px solid var(--color-border-secondary)", background: "var(--color-background-primary)", color: "var(--color-text-primary)", cursor: "pointer", display: "flex", alignItems: "center", gap: 5, fontFamily: "inherit", whiteSpace: "nowrap" }}>
              <i className="ti ti-plus" style={{ fontSize: 13 }} /> Log payment
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

// ── EDIT ORDER MODAL ──────────────────────────────────────
// The order's ID is shown, never editable: once an order is saved its ID can't change, for anyone
// (iron-clad rule, Sanskar Dec 15 2026; the server refuses it too). An ID can only be chosen on the
// New Order form.
function EditOrderModal({ order, orders, onSave, onClose }) {
  const [form, setForm] = useState({
    channel: order.channel || "",
    tag: order.tag || "",
    salesperson: order.salesperson || "",
    date: order.date || "",
    value: order.value || "",
    notes: order.notes || "",
    custName: order.customer?.name || "",
    custPhone: order.customer?.phone || "",
    custAddress: order.customer?.address || "",
  });

  function save() {
    onSave({
      ...order,
      id: order.id, // never changes (old IDs, even with "/", keep saving as they are)
      channel: form.channel,
      tag: form.channel === "Wholesale" ? canonicalTag(form.tag, orders) : "",
      salesperson: form.salesperson,
      date: form.date,
      value: parseFloat(form.value) || order.value,
      notes: form.notes,
      customer: { name: form.custName, phone: form.custPhone, address: form.custAddress },
      _editLogField: "Order info",
    });
  }

  const INPUT = { width: "100%", fontSize: 13, padding: "8px 10px", borderRadius: 8, border: "0.5px solid var(--color-border-secondary)", background: "var(--color-background-secondary)", color: "var(--color-text-primary)", fontFamily: "inherit" };
  const LABEL = { fontSize: 11, color: "var(--color-text-secondary)", display: "block", marginBottom: 5, fontWeight: 500 };

  return (
    <div style={{ position: "fixed", inset: 0, background: "rgba(0,0,0,0.5)", zIndex: 2000, display: "flex", alignItems: "center", justifyContent: "center", padding: 24 }}>
      <div style={{ background: "var(--color-background-primary)", borderRadius: 16, width: "100%", maxWidth: 520, maxHeight: "90vh", display: "flex", flexDirection: "column", boxShadow: "0 20px 60px rgba(0,0,0,0.3)" }}>
        <div style={{ padding: "18px 24px", borderBottom: "0.5px solid var(--color-border-tertiary)", display: "flex", justifyContent: "space-between", alignItems: "center" }}>
          <div style={{ fontSize: 15, fontWeight: 600 }}>Edit order — {order.id}</div>
          <button onClick={onClose} style={{ background: "none", border: "none", cursor: "pointer", color: "var(--color-text-secondary)", fontSize: 20 }}><i className="ti ti-x" /></button>
        </div>
        <div style={{ flex: 1, overflowY: "auto", padding: 24, display: "flex", flexDirection: "column", gap: 14 }}>
          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12 }}>
            <div>
              <label style={LABEL}>Order ID</label>
              <div style={{ ...INPUT, color: "var(--color-text-secondary)", cursor: "not-allowed" }}>{order.id}</div>
              <div style={{ fontSize: 10, color: "var(--color-text-secondary)", marginTop: 4 }}>Can't be changed after the order is created</div>
            </div>
            <div>
              <label style={LABEL}>Channel</label>
              <select value={form.channel} onChange={e => setForm(f => ({ ...f, channel: e.target.value }))} style={INPUT}>
                {["Bangalore", "Pune", "Jodhpur", "Website", "Wholesale"].map(c => <option key={c} value={c}>{channelLabel(c)}</option>)}
              </select>
            </div>
          </div>
          {form.channel === "Wholesale" && (
            <div>
              <label style={LABEL}>Tag</label>
              <TagSelect value={form.tag} onChange={t => setForm(f => ({ ...f, tag: t }))} orders={orders} style={INPUT} />
            </div>
          )}
          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12 }}>
            <div>
              <label style={LABEL}>Order date</label>
              <input type="date" value={form.date} onChange={e => setForm(f => ({ ...f, date: e.target.value }))} style={INPUT} />
            </div>
            <div>
              <label style={LABEL}>Order value (₹)</label>
              <input type="number" value={form.value} onChange={e => setForm(f => ({ ...f, value: e.target.value }))} style={INPUT} />
            </div>
          </div>
          <div>
            <label style={LABEL}>Salesperson</label>
            <input value={form.salesperson} onChange={e => setForm(f => ({ ...f, salesperson: e.target.value }))} style={INPUT} />
          </div>
          <div style={{ borderTop: "0.5px solid var(--color-border-tertiary)", paddingTop: 14 }}>
            <div style={{ fontSize: 12, fontWeight: 500, marginBottom: 12, color: "var(--color-text-secondary)", textTransform: "uppercase", letterSpacing: "0.4px" }}>Customer</div>
            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12, marginBottom: 12 }}>
              <div>
                <label style={LABEL}>Name</label>
                <input value={form.custName} onChange={e => setForm(f => ({ ...f, custName: e.target.value }))} style={INPUT} />
              </div>
              <div>
                <label style={LABEL}>Phone</label>
                <input value={form.custPhone} onChange={e => setForm(f => ({ ...f, custPhone: e.target.value }))} style={INPUT} />
              </div>
            </div>
            <div>
              <label style={LABEL}>Address</label>
              <textarea value={form.custAddress} onChange={e => setForm(f => ({ ...f, custAddress: e.target.value }))}
                style={{ ...INPUT, minHeight: 70, resize: "vertical" }} placeholder="Delivery address" />
            </div>
          </div>
          <div>
            <label style={LABEL}>Internal notes</label>
            <textarea value={form.notes} onChange={e => setForm(f => ({ ...f, notes: e.target.value }))}
              style={{ ...INPUT, minHeight: 70, resize: "vertical" }} />
          </div>
        </div>
        <div style={{ padding: "14px 24px", borderTop: "0.5px solid var(--color-border-tertiary)", display: "flex", justifyContent: "flex-end", gap: 10 }}>
          <button onClick={onClose} style={{ fontSize: 13, padding: "8px 18px", borderRadius: 8, border: "0.5px solid var(--color-border-secondary)", background: "transparent", color: "var(--color-text-secondary)", cursor: "pointer", fontFamily: "inherit" }}>Cancel</button>
          <button onClick={save} style={{ fontSize: 13, padding: "8px 22px", borderRadius: 8, border: "none", background: "#C0392B", color: "white", cursor: "pointer", fontWeight: 500, fontFamily: "inherit" }}>Save changes</button>
        </div>
      </div>
    </div>
  );
}

// ── CANCEL ORDER MODAL ────────────────────────────────────
// For an order that won't go ahead. The only way to put an order with an amount due away: it moves
// to the Archive as "Cancelled" and stops counting in revenue and commission. Restore undoes it.
function CancelOrderModal({ order, onConfirm, onClose }) {
  const [reason, setReason] = useState("");
  const due = orderBalance(order);
  const ready = reason.trim().length > 0;
  return (
    <div style={{ position: "fixed", inset: 0, background: "rgba(0,0,0,0.5)", zIndex: 2000, display: "flex", alignItems: "center", justifyContent: "center", padding: 12 }}>
      <div role="dialog" aria-label="Cancel order" style={{ background: "var(--color-background-primary)", borderRadius: 14, padding: 28, width: 400, maxWidth: "100%", boxShadow: "0 10px 40px rgba(0,0,0,0.2)" }}>
        <div style={{ fontSize: 16, fontWeight: 600, marginBottom: 8 }}>Cancel order {order.id}?</div>
        <div style={{ fontSize: 13, color: "var(--color-text-secondary)", marginBottom: 14, lineHeight: 1.5 }}>
          It moves to Archive as Cancelled and no longer counts in revenue or commission. Payments already logged stay on it.
          {due > 0 ? ` ${inr(due)} is still due on it.` : ""} You can undo this with Restore in Archive.
        </div>
        <label style={{ fontSize: 12, color: "var(--color-text-secondary)" }}>Reason (required)
          <textarea value={reason} onChange={e => setReason(e.target.value)} maxLength={300} autoFocus placeholder="e.g. Customer changed their mind"
            style={{ display: "block", width: "100%", boxSizing: "border-box", minHeight: 64, marginTop: 5, marginBottom: 16, fontSize: 13, padding: "8px 10px", borderRadius: 8, border: "0.5px solid var(--color-border-secondary)", background: "var(--color-background-secondary)", color: "var(--color-text-primary)", resize: "vertical", fontFamily: "inherit" }} />
        </label>
        <div style={{ display: "flex", gap: 10, justifyContent: "flex-end" }}>
          <button onClick={onClose} style={{ fontSize: 13, padding: "8px 18px", borderRadius: 8, border: "0.5px solid var(--color-border-secondary)", background: "transparent", color: "var(--color-text-secondary)", cursor: "pointer", fontFamily: "inherit" }}>Keep order</button>
          <button onClick={() => onConfirm(reason.trim())} disabled={!ready}
            style={{ fontSize: 13, padding: "8px 18px", borderRadius: 8, border: "none", background: ready ? "#C0392B" : "#cccccc", color: "white", cursor: ready ? "pointer" : "not-allowed", fontFamily: "inherit", fontWeight: 500 }}>Cancel order</button>
        </div>
      </div>
    </div>
  );
}

// ── DELETE ORDER MODAL ────────────────────────────────────
// Deliberately distinct from the Archive confirmation: stronger warning language,
// requires typing the order ID to confirm, and is visually red throughout —
// this is the irreversible action, Archive is the reversible one.
function DeleteOrderModal({ order, onConfirm, onClose }) {
  const [confirmText, setConfirmText] = useState("");
  const [deleting, setDeleting] = useState(false);
  const [error, setError] = useState("");
  const canDelete = confirmText.trim() === order.id;

  async function handleDelete() {
    if (!canDelete) return;
    setDeleting(true);
    setError("");
    try {
      await onConfirm();
    } catch (err) {
      setError(err.message || "Failed to delete order");
      setDeleting(false);
    }
  }

  return (
    <div style={{ position: "fixed", inset: 0, background: "rgba(0,0,0,0.6)", zIndex: 2000, display: "flex", alignItems: "center", justifyContent: "center" }}>
      <div style={{ background: "var(--color-background-primary)", borderRadius: 14, padding: 28, width: 420, boxShadow: "0 10px 40px rgba(0,0,0,0.2)", border: "1px solid #F09595" }}>
        <div style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: 12 }}>
          <i className="ti ti-alert-triangle" style={{ fontSize: 20, color: "#791F1F" }} />
          <div style={{ fontSize: 16, fontWeight: 600, color: "#791F1F" }}>Permanently delete this order?</div>
        </div>
        <div style={{ fontSize: 13, color: "var(--color-text-secondary)", marginBottom: 16, lineHeight: 1.5 }}>
          This removes <strong style={{ color: "var(--color-text-primary)" }}>{order.id}</strong> and everything in it — line items, photos, payment history, vendor assignments — permanently. This is different from archiving and <strong>cannot be undone</strong>.
        </div>
        <div style={{ fontSize: 12, color: "var(--color-text-secondary)", marginBottom: 6 }}>
          Type <strong style={{ color: "var(--color-text-primary)" }}>{order.id}</strong> to confirm
        </div>
        <input
          value={confirmText}
          onChange={e => setConfirmText(e.target.value)}
          placeholder={order.id}
          style={{ width: "100%", fontSize: 14, padding: "8px 10px", borderRadius: 8, border: "0.5px solid #F09595", background: "#FCEBEB", color: "var(--color-text-primary)", fontFamily: "inherit", marginBottom: 16 }}
        />
        {error && <div style={{ fontSize: 12, color: "#791F1F", marginBottom: 12 }}>{error}</div>}
        <div style={{ display: "flex", gap: 10, justifyContent: "flex-end" }}>
          <button onClick={onClose} style={{ fontSize: 13, padding: "8px 18px", borderRadius: 8, border: "0.5px solid var(--color-border-secondary)", background: "transparent", color: "var(--color-text-secondary)", cursor: "pointer", fontFamily: "inherit" }}>Cancel</button>
          <button onClick={handleDelete} disabled={!canDelete || deleting}
            style={{ fontSize: 13, padding: "8px 18px", borderRadius: 8, border: "none", background: canDelete ? "#791F1F" : "#cccccc", color: "white", cursor: canDelete ? "pointer" : "not-allowed", fontFamily: "inherit", fontWeight: 500 }}>
            {deleting ? "Deleting..." : "Delete permanently"}
          </button>
        </div>
      </div>
    </div>
  );
}

// wa.me needs the country code: a plain 10-digit Indian mobile gets 91 in front.
function waLink(phone, text) {
  let d = String(phone || "").replace(/\D/g, "");
  if (d.length === 11 && d.startsWith("0")) d = d.slice(1);
  if (d.length === 10) d = "91" + d;
  return d ? `https://wa.me/${d}?text=${encodeURIComponent(text)}` : null;
}

// ── SUMMARY STRIP ─────────────────────────────────────────
// The few things people open an order for, above the tabs: stage, delivery, what it is
// waiting on, and (for roles that see payments) the balance. Read-only; each box opens its tab.
function OrderSummaryStrip({ order, canSeePayments, onOpenTab }) {
  const items = order.items || [];
  const stage = orderStage(order);
  const ahead = items.filter(i => i.stageIndex > stage).length;
  const latest = latestDeliveryDate(order);
  const late = daysOverdue(order);
  const ds = delayStatus(order);
  const attention = getOrderAttention(order);
  const hasValue = typeof order.value === "number";
  const balance = hasValue ? order.value - amountReceived(order) : null;
  const box = (label, body, tab) => (
    <div className="od-sum-box" role="button" tabIndex={0} onClick={() => onOpenTab(tab)}
      onKeyDown={e => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); onOpenTab(tab); } }}>
      <div style={{ fontSize: 10, color: "var(--color-text-secondary)", textTransform: "uppercase", letterSpacing: "0.4px", marginBottom: 5 }}>{label}</div>
      {body}
    </div>
  );
  return (
    <div className={`od-summary${canSeePayments && hasValue ? "" : " od-summary-3"}`}>
      {box(ahead > 0 ? "Stage (slowest item)" : "Stage", <>
        <Badge variant={stageVariant(stage)}>{STAGES[stage]}</Badge>
        {ahead > 0 && <div style={{ fontSize: 11, color: "var(--color-text-secondary)", marginTop: 4 }}>{ahead} of {items.length} items further along</div>}
      </>, "Order tracker")}
      {box("Delivery", <>
        <div style={{ fontSize: 14, fontWeight: 500 }}>{latest ? formatDeliveryDate(latest) : "Not set"}</div>
        <div style={{ fontSize: 11, marginTop: 3, color: late > 0 ? "#C0392B" : ds === "delayed" ? "#854F0B" : "#3B6D11" }}>
          {stage >= 8 ? "Delivered" : late > 0 ? `Overdue \u00b7 ${late}d late` : ds === "delayed" ? "Delayed (rescheduled)" : "On track"}
        </div>
      </>, "Order tracker")}
      {box("Waiting on", attention.length === 0
        ? <div style={{ fontSize: 13, color: "var(--color-text-secondary)" }}>Nothing right now</div>
        : <div style={{ display: "flex", gap: 4, flexWrap: "wrap" }}>
            {attention.map(a => (
              <span key={a.type} title={`Waiting on: ${a.who}\n${(a.itemNames || []).join(", ")}`}
                style={{ fontSize: 11, padding: "2px 8px", borderRadius: 6, background: "#FAEEDA", color: "#633806", fontWeight: 500 }}>
                {a.label}{a.count > 1 ? ` \u00d7${a.count}` : ""}
              </span>
            ))}
          </div>, "Order tracker")}
      {canSeePayments && hasValue && box("Balance due", <>
        <div style={{ fontSize: 14, fontWeight: 600, color: balance > 0 ? "var(--color-text-primary)" : "#27500A" }}>{balance > 0 ? formatCurrency(balance) : "Paid in full"}</div>
        <div style={{ fontSize: 11, color: "var(--color-text-secondary)", marginTop: 3 }}>of {formatCurrency(order.value)}</div>
      </>, "Payments")}
    </div>
  );
}

export default function OrderDetail({ order, role, vendors, orders, onBack, onUpdate, onDelete, onVendorClick, currentUser, onVendorCreated, onServerOrder }) {
  const [tab, setTab] = useState("Order info");
  const [showPrint, setShowPrint] = useState(false);
  const [showEdit, setShowEdit] = useState(false);
  const [showArchiveConfirm, setShowArchiveConfirm] = useState(false);
  const [showDeleteConfirm, setShowDeleteConfirm] = useState(false);
  const [showCancel, setShowCancel] = useState(false);
  const archived = order.status === "archived";
  const due = orderBalance(order);
  const maxStageIdx = Math.max(...order.items.map(i => i.stageIndex));
  const channelColors = { Bangalore: "blue", Pune: "gray", Jodhpur: "teal", Website: "blue", Wholesale: "purple" };

  // Tab visibility by role
  const canSeePayments = role === "admin" || role === "sales" || role === "accountant";
  const canSeeVendors = role === "admin" || role === "qc" || role === "operations";

  const tabs = ["Order info", "Line items", "Order tracker", ...(canSeeVendors ? ["Vendors & production"] : []), ...(canSeePayments ? ["Payments"] : []), ...(role === "sales" ? ["Local expenses"] : []), ...(role === "admin" ? ["Costs"] : [])];

  async function handleDeleteConfirmed() {
    await onDelete(order.id);
    setShowDeleteConfirm(false);
  }

  return (
    <div>
      <button onClick={onBack} style={{ fontSize: 12, color: "var(--color-text-secondary)", background: "none", border: "none", cursor: "pointer", display: "flex", alignItems: "center", gap: 4, marginBottom: 14, padding: 0, fontFamily: "inherit" }}>
        <i className="ti ti-arrow-left" style={{ fontSize: 14 }} /> Back to orders
      </button>
      <div className="od-head" style={{ display: "flex", alignItems: "flex-start", justifyContent: "space-between", marginBottom: 16 }}>
        <div>
          <div style={{ fontSize: 22, fontWeight: 600, letterSpacing: "-0.5px" }}>{order.id}</div>
          <div className="od-meta" style={{ display: "flex", gap: 8, alignItems: "center", marginTop: 5 }}>
            <Badge variant={channelColors[order.channel] || "gray"}>{channelLabel(order.channel)}</Badge>
            {order.tag && <Badge variant="gray">{order.tag}</Badge>}
            <Badge variant={stageVariant(maxStageIdx)}>{STAGES[maxStageIdx]}</Badge>
            <PastTag order={order} />
            <span style={{ fontSize: 12, color: "var(--color-text-secondary)" }}>Created {order.date} &middot; {order.salesperson}</span>
          </div>
        </div>
        <div className="od-actions" style={{ display: "flex", gap: 8 }}>
          <Btn onClick={() => setShowPrint(true)}><i className="ti ti-printer" style={{ fontSize: 13 }} /> Print</Btn>
          <Btn onClick={() => setShowEdit(true)}><i className="ti ti-edit" style={{ fontSize: 13 }} /> Edit</Btn>
          {role === "admin" && !archived && <Btn variant="danger" onClick={() => setShowCancel(true)}><i className="ti ti-ban" style={{ fontSize: 13 }} /> Cancel order</Btn>}
          {role === "admin" && !archived && <Btn variant="danger" onClick={() => setShowArchiveConfirm(true)}><i className="ti ti-archive" style={{ fontSize: 13 }} /> Archive</Btn>}
          {role === "admin" && <Btn variant="danger" onClick={() => setShowDeleteConfirm(true)}><i className="ti ti-trash" style={{ fontSize: 13 }} /> Delete</Btn>}
        </div>
      </div>
      {showPrint && <PrintView order={order} vendors={vendors} onClose={() => setShowPrint(false)} />}
      {showEdit && <EditOrderModal order={order} orders={orders} onSave={updated => { onUpdate(updated); setShowEdit(false); }} onClose={() => setShowEdit(false)} />}
      {order.cancelled && (
        <div style={{ fontSize: 13, padding: "10px 14px", borderRadius: 10, background: "#FCEBEB", color: "#791F1F", marginBottom: 14 }}>
          <strong>Cancelled</strong>{order.cancelled.by ? ` by ${order.cancelled.by}` : ""}{order.cancelled.at ? ` on ${formatDeliveryDate(new Date(order.cancelled.at))}` : ""}: {order.cancelled.reason}
        </div>
      )}
      {showCancel && (
        <CancelOrderModal order={order} onClose={() => setShowCancel(false)}
          onConfirm={reason => {
            onUpdate({ ...order, status: "archived", cancelled: { reason, by: currentUser?.name || "", at: new Date().toISOString() }, _editLogField: `Order cancelled: ${reason}` });
            setShowCancel(false);
            onBack();
          }} />
      )}
      {showArchiveConfirm && due > 0 && (
        <div style={{ position: "fixed", inset: 0, background: "rgba(0,0,0,0.5)", zIndex: 2000, display: "flex", alignItems: "center", justifyContent: "center", padding: 12 }}>
          <div role="dialog" aria-label="Payment due" style={{ background: "var(--color-background-primary)", borderRadius: 14, padding: 28, width: 380, maxWidth: "100%", boxShadow: "0 10px 40px rgba(0,0,0,0.2)" }}>
            <div style={{ fontSize: 16, fontWeight: 600, marginBottom: 8 }}>{inr(due)} is still due</div>
            <div style={{ fontSize: 13, color: "var(--color-text-secondary)", marginBottom: 20, lineHeight: 1.5 }}>
              An order can be archived only when it is fully paid. Log the payment first. If the order isn't going ahead, use Cancel order instead.
            </div>
            <div style={{ display: "flex", justifyContent: "flex-end" }}>
              <button onClick={() => setShowArchiveConfirm(false)} style={{ fontSize: 13, padding: "8px 18px", borderRadius: 8, border: "0.5px solid var(--color-border-secondary)", background: "transparent", color: "var(--color-text-primary)", cursor: "pointer", fontFamily: "inherit" }}>Close</button>
            </div>
          </div>
        </div>
      )}
      {showArchiveConfirm && due <= 0 && (
        <div style={{ position: "fixed", inset: 0, background: "rgba(0,0,0,0.5)", zIndex: 2000, display: "flex", alignItems: "center", justifyContent: "center" }}>
          <div style={{ background: "var(--color-background-primary)", borderRadius: 14, padding: 28, width: 380, boxShadow: "0 10px 40px rgba(0,0,0,0.2)" }}>
            <div style={{ fontSize: 16, fontWeight: 600, marginBottom: 8 }}>Archive this order?</div>
            <div style={{ fontSize: 13, color: "var(--color-text-secondary)", marginBottom: 20 }}>
              The order will be removed from the active dashboard and moved to Archive. This can be undone — use Restore in Archive to bring it back.
            </div>
            <div style={{ display: "flex", gap: 10, justifyContent: "flex-end" }}>
              <button onClick={() => setShowArchiveConfirm(false)} style={{ fontSize: 13, padding: "8px 18px", borderRadius: 8, border: "0.5px solid var(--color-border-secondary)", background: "transparent", color: "var(--color-text-secondary)", cursor: "pointer", fontFamily: "inherit" }}>Cancel</button>
              <button onClick={() => { onUpdate({ ...order, status: "archived", _editLogField: "Archived" }); setShowArchiveConfirm(false); onBack(); }} style={{ fontSize: 13, padding: "8px 18px", borderRadius: 8, border: "none", background: "#C0392B", color: "white", cursor: "pointer", fontFamily: "inherit", fontWeight: 500 }}>Archive</button>
            </div>
          </div>
        </div>
      )}
      {showDeleteConfirm && (
        <DeleteOrderModal order={order} onConfirm={handleDeleteConfirmed} onClose={() => setShowDeleteConfirm(false)} />
      )}
      <OrderSummaryStrip order={order} canSeePayments={canSeePayments} onOpenTab={t => { if (tabs.includes(t)) setTab(t); }} />
      <div style={{ background: "var(--color-background-primary)", borderRadius: "12px 12px 0 0", border: "0.5px solid var(--color-border-tertiary)", borderBottom: "none" }}>
        <TabBar tabs={tabs} active={tab} onSelect={setTab} />
      </div>
      <div style={{ background: "var(--color-background-primary)", borderRadius: "0 0 12px 12px", border: "0.5px solid var(--color-border-tertiary)", borderTop: "none", padding: 16, marginBottom: 12 }}>
        {tab === "Order info" && <OrderInfoTab order={order} role={role} onUpdate={onUpdate} currentUser={currentUser} />}
        {tab === "Line items" && <LineItemsTab order={order} role={role} vendors={vendors} orders={orders} onUpdate={onUpdate} onVendorCreated={onVendorCreated} currentUser={currentUser} />}
        {tab === "Order tracker" && <TrackerTab order={order} role={role} vendors={vendors} onUpdate={onUpdate} currentUser={currentUser} />}
        {tab === "Vendors & production" && canSeeVendors && <VendorsTab order={order} vendors={vendors} role={role} onVendorClick={onVendorClick} />}
        {tab === "Payments" && canSeePayments && <PaymentsTab order={order} role={role} onUpdate={onUpdate} currentUser={currentUser} onServerOrder={onServerOrder} />}
        {tab === "Local expenses" && role === "sales" && <LocalExpensesPanel order={order} role={role} onUpdate={onUpdate} />}
        {tab === "Costs" && role === "admin" && <CostApproval order={order} role={role} onUpdate={onUpdate} />}
      </div>
    </div>
  );
}