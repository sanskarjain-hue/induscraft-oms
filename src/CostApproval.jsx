import { useState } from "react";
import LocalExpensesPanel from "./LocalExpenses";
import { orderCosting, useGstRate, ORDER_COST_FIELDS, MINIMUM_MARGIN } from "./costing";

// Admin "Costs" tab: costs per line item (vendor cost, polishing) plus costs for the whole order,
// and ONE margin worked out on the order value without GST. The maths lives in costing.js and is
// shared with the Vendors tab, so both tabs always show the same margin.

const inr = v => `${v < 0 ? "−" : ""}₹${Math.round(Math.abs(Number(v) || 0)).toLocaleString("en-IN")}`;
const pct = v => `${(Number(v) || 0).toFixed(1)}%`;
const keyOf = item => item.id || item._id;

const INPUT = { width: "100%", fontSize: 13, padding: "6px 8px", borderRadius: 8, border: "0.5px solid var(--color-border-secondary)", background: "var(--color-background-secondary)", color: "var(--color-text-primary)", fontFamily: "inherit", boxSizing: "border-box" };
const TH = { textAlign: "right", fontSize: 10, color: "var(--color-text-secondary)", padding: "6px 6px", borderBottom: "0.5px solid var(--color-border-tertiary)", fontWeight: 500, textTransform: "uppercase", letterSpacing: "0.4px", whiteSpace: "nowrap" };
const TD = { textAlign: "right", padding: "7px 6px", borderBottom: "0.5px solid var(--color-border-tertiary)", whiteSpace: "nowrap" };
const BTN = { fontSize: 12, padding: "7px 16px", borderRadius: 8, border: "none", color: "white", cursor: "pointer", fontFamily: "inherit" };

function Row({ label, value, strong, muted, minus }) {
  return (
    <div style={{ display: "flex", justifyContent: "space-between", fontSize: strong ? 15 : 13, fontWeight: strong ? 600 : 400, marginTop: 4 }}>
      <span style={{ color: muted ? "var(--color-text-secondary)" : undefined }}>{label}</span>
      <span style={{ fontWeight: strong ? 600 : 500, whiteSpace: "nowrap", marginLeft: 8 }}>{minus ? `− ${inr(value)}` : inr(value)}</span>
    </div>
  );
}

export default function CostApproval({ order, role, onUpdate }) {
  const gstRate = useGstRate(role === "admin");
  const [editing, setEditing] = useState(false);
  const [draftCosts, setDraftCosts] = useState({});
  const [draftItems, setDraftItems] = useState({});

  if (role !== "admin") return null;

  const c = editing
    ? orderCosting(order, gstRate, { costs: draftCosts, items: draftItems })
    : orderCosting(order, gstRate);
  const belowMinimum = c.marginPct < MINIMUM_MARGIN;
  const costs = editing ? draftCosts : (order.costs || {});
  const vendorTotal = c.items.reduce((s, i) => s + i.vendorCost, 0);
  const doubleCountRisk = vendorTotal > 0 && ((parseFloat(costs.rawMaterial) || 0) > 0 || (parseFloat(costs.labour) || 0) > 0);

  function startEdit() {
    setDraftCosts({ ...(order.costs || {}) });
    setDraftItems(Object.fromEntries((order.items || []).map(i => [keyOf(i), {
      vendorCost: i.vendorCost ? String(i.vendorCost) : "",
      polishCost: i.polishCost ? String(i.polishCost) : "",
    }])));
    setEditing(true);
  }
  const setItem = (k, field, v) => setDraftItems(d => ({ ...d, [k]: { ...d[k], [field]: v } }));

  // One save: costs + each item's vendor / polishing cost (+ approval when asked).
  function save(extra = {}) {
    const items = order.items.map(i => {
      const d = draftItems[keyOf(i)];
      if (!d) return i;
      return { ...i, vendorCost: parseFloat(d.vendorCost) || 0, polishCost: parseFloat(d.polishCost) || 0 };
    });
    const cleanCosts = Object.fromEntries(Object.entries(draftCosts).map(([k, v]) => [k, parseFloat(v) || 0]));
    onUpdate({ ...order, items, costs: cleanCosts, costApproved: false, ...extra, _editLogField: "Costs" });
    setEditing(false);
  }
  const approve = () => onUpdate({ ...order, costApproved: true, _editLogField: "Cost approval" });
  const overrideApprove = () => onUpdate({ ...order, costApproved: true, marginOverride: true, _editLogField: "Cost approval (override)" });

  const marginBox = (
    <div style={{ padding: "10px 14px", borderRadius: 10, background: belowMinimum ? "#FCEBEB" : "#EAF3DE", border: `0.5px solid ${belowMinimum ? "#F09595" : "#97C459"}`, marginBottom: 12 }}>
      <Row label="Order value (incl. GST)" value={c.value} muted />
      <Row label={`GST on the sale (${c.gstRate}%)`} value={c.gst} muted minus />
      <Row label="Net value" value={c.netValue} />
      <div style={{ height: 0.5, background: "rgba(0,0,0,0.1)", margin: "8px 0 4px" }} />
      <Row label="Line item costs (vendor + polishing)" value={c.itemCostTotal} muted minus />
      <Row label="Whole-order costs" value={c.orderCostTotal} muted minus />
      {c.localTotal > 0 && <Row label="Local expenses (added by sales)" value={c.localTotal} muted minus />}
      <Row label="Total cost" value={c.totalCost} />
      <div style={{ display: "flex", justifyContent: "space-between", fontSize: 15, fontWeight: 600, marginTop: 8, paddingTop: 8, borderTop: "0.5px solid rgba(0,0,0,0.1)" }}>
        <span>Margin</span>
        <span style={{ color: belowMinimum ? "#791F1F" : "#27500A" }}>{inr(c.margin)} · {pct(c.marginPct)}</span>
      </div>
      {belowMinimum && c.anyCostEntered && (
        <div style={{ fontSize: 12, color: "#791F1F", marginTop: 6 }}>
          <i className="ti ti-alert-triangle" style={{ fontSize: 13, marginRight: 4 }} />
          Below minimum {MINIMUM_MARGIN}% — Yash must override to approve
        </div>
      )}
    </div>
  );

  const itemsTable = (
    <div style={{ overflowX: "auto", marginBottom: 14 }}>
      <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 12 }}>
        <thead>
          <tr>
            <th style={{ ...TH, textAlign: "left" }}>Item</th>
            <th style={TH}>Net (excl. GST)</th>
            <th style={TH}>Vendor cost</th>
            <th style={TH}>Polishing</th>
            <th style={TH}>Local</th>
            <th style={TH}>Margin</th>
          </tr>
        </thead>
        <tbody>
          {c.items.map(i => (
            <tr key={i.key}>
              <td style={{ ...TD, textAlign: "left", whiteSpace: "normal", minWidth: 120 }}>
                {i.name}{i.qty > 1 && <span style={{ color: "var(--color-text-secondary)" }}> × {i.qty}</span>}
                {i.inStock && <span style={{ fontSize: 10, color: "var(--color-text-secondary)" }}> · in stock</span>}
              </td>
              <td style={TD}>{inr(i.net)}</td>
              <td style={TD}>
                {editing
                  ? <input aria-label={`Vendor cost for ${i.name}`} type="number" min="0" placeholder="0" value={draftItems[i.key]?.vendorCost ?? ""} onChange={e => setItem(i.key, "vendorCost", e.target.value)} style={{ ...INPUT, width: 90, textAlign: "right" }} />
                  : (i.vendorCost ? inr(i.vendorCost) : "—")}
              </td>
              <td style={TD}>
                {editing
                  ? <input aria-label={`Polishing cost for ${i.name}`} type="number" min="0" placeholder="0" value={draftItems[i.key]?.polishCost ?? ""} onChange={e => setItem(i.key, "polishCost", e.target.value)} style={{ ...INPUT, width: 90, textAlign: "right" }} />
                  : (i.polishCost ? inr(i.polishCost) : "—")}
              </td>
              <td style={TD}>{i.localCost ? inr(i.localCost) : "—"}</td>
              <td style={{ ...TD, fontWeight: 500, color: i.cost > 0 ? (i.marginPct < MINIMUM_MARGIN ? "#791F1F" : "#27500A") : "var(--color-text-secondary)" }}>
                {i.cost > 0 ? <>{inr(i.margin)} <span style={{ fontWeight: 400 }}>· {pct(i.marginPct)}</span></> : "—"}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      <div style={{ fontSize: 11, color: "var(--color-text-secondary)", marginTop: 6 }}>
        Each line's margin is before whole-order costs. Costs are for the whole line, not per unit.
      </div>
    </div>
  );

  const shownOrderFields = ORDER_COST_FIELDS.filter(f => (parseFloat(costs[f.key]) || 0) > 0);

  return (
    <div>
    <div style={{ border: "0.5px solid var(--color-border-tertiary)", borderRadius: 12, overflow: "hidden", marginBottom: 16 }}>
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", padding: "12px 16px", background: "var(--color-background-secondary)", borderBottom: "0.5px solid var(--color-border-tertiary)" }}>
        <div>
          <div style={{ fontSize: 14, fontWeight: 500, color: "var(--color-text-primary)" }}>Order costs & margin approval</div>
          <div style={{ fontSize: 11, color: "var(--color-text-secondary)", marginTop: 2 }}>Margin is on the order value without GST ({c.gstRate}%). Minimum margin required: {MINIMUM_MARGIN}%</div>
        </div>
        <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
          {order.costApproved && (
            <span style={{ fontSize: 11, padding: "3px 10px", borderRadius: 7, background: "#EAF3DE", color: "#27500A", fontWeight: 500 }}>
              <i className="ti ti-check" style={{ fontSize: 12, marginRight: 4 }} />Approved
            </span>
          )}
          {order.marginOverride && (
            <span style={{ fontSize: 11, padding: "3px 10px", borderRadius: 7, background: "#FAEEDA", color: "#633806", fontWeight: 500 }}>
              Margin override
            </span>
          )}
          {!editing && (
            <button onClick={startEdit} style={{ fontSize: 11, padding: "5px 12px", borderRadius: 8, border: "0.5px solid var(--color-border-secondary)", background: "var(--color-background-primary)", color: "var(--color-text-primary)", cursor: "pointer", fontFamily: "inherit" }}>
              {c.anyCostEntered ? "Edit costs" : "Enter costs"}
            </button>
          )}
        </div>
      </div>

      <div style={{ padding: 16 }}>
        <div style={{ fontSize: 12, fontWeight: 500, marginBottom: 6 }}>Line items</div>
        {itemsTable}

        <div style={{ fontSize: 12, fontWeight: 500, marginBottom: 6 }}>Whole-order costs</div>
        {editing ? (
          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10, marginBottom: 14 }}>
            {ORDER_COST_FIELDS.map(f => (
              <div key={f.key}>
                <div style={{ fontSize: 11, color: "var(--color-text-secondary)", marginBottom: 4 }}>{f.label} (₹)</div>
                <input aria-label={f.label} type="number" min="0" placeholder="0" value={draftCosts[f.key] || ""}
                  onChange={e => setDraftCosts(d => ({ ...d, [f.key]: e.target.value }))} style={INPUT} />
              </div>
            ))}
          </div>
        ) : shownOrderFields.length > 0 ? (
          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 6, marginBottom: 14 }}>
            {shownOrderFields.map(f => (
              <div key={f.key} style={{ display: "flex", justifyContent: "space-between", fontSize: 12, padding: "3px 0", borderBottom: "0.5px solid var(--color-border-tertiary)" }}>
                <span style={{ color: "var(--color-text-secondary)" }}>{f.label}</span>
                <span style={{ fontWeight: 500 }}>{inr(parseFloat(costs[f.key]) || 0)}</span>
              </div>
            ))}
          </div>
        ) : (
          <div style={{ fontSize: 12, color: "var(--color-text-secondary)", marginBottom: 14 }}>None entered.</div>
        )}

        {c.legacyGst > 0 && (
          <div style={{ fontSize: 12, color: "var(--color-text-secondary)", marginBottom: 10 }}>
            <i className="ti ti-info-circle" style={{ fontSize: 13, marginRight: 4 }} />
            A GST amount of {inr(c.legacyGst)} was typed in by hand earlier. It is no longer counted: GST is now worked out from the order value.
          </div>
        )}
        {doubleCountRisk && (
          <div style={{ fontSize: 12, color: "#633806", background: "#FAEEDA", borderRadius: 8, padding: "8px 10px", marginBottom: 10 }}>
            <i className="ti ti-alert-triangle" style={{ fontSize: 13, marginRight: 4 }} />
            Raw material / Labour are counted on top of the vendor costs. If they are what the vendor charges, clear them so they aren't counted twice.
          </div>
        )}

        {marginBox}

        {editing ? (
          <div style={{ display: "flex", gap: 8, justifyContent: "flex-end", flexWrap: "wrap" }}>
            <button onClick={() => setEditing(false)} style={{ ...BTN, border: "0.5px solid var(--color-border-secondary)", background: "transparent", color: "var(--color-text-secondary)" }}>Cancel</button>
            <button onClick={() => save()} style={{ ...BTN, background: "#0C447C" }}>Save costs</button>
            {!belowMinimum
              ? <button onClick={() => save({ costApproved: true })} style={{ ...BTN, background: "#27500A" }}>Save & approve</button>
              : <button onClick={() => save({ costApproved: true, marginOverride: true })} style={{ ...BTN, background: "#C0392B" }}>Override & approve</button>}
          </div>
        ) : c.anyCostEntered ? (
          !order.costApproved && (
            <div style={{ display: "flex", gap: 8, justifyContent: "flex-end" }}>
              {!belowMinimum
                ? <button onClick={approve} style={{ ...BTN, background: "#27500A" }}>Approve order</button>
                : <button onClick={overrideApprove} style={{ ...BTN, background: "#C0392B" }}>Override & approve (below {MINIMUM_MARGIN}%)</button>}
            </div>
          )
        ) : (
          <div style={{ fontSize: 13, color: "var(--color-text-secondary)" }}>
            No costs entered yet. Click "Enter costs" to add vendor and polishing costs per item and any whole-order costs.
          </div>
        )}
      </div>
    </div>
    <LocalExpensesPanel order={order} role="admin" onUpdate={onUpdate} />
    </div>
  );
}
