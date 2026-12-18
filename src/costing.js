// costing.js — the one margin calculation for an order (admin Costs tab and the Vendors tab's
// cost summary both use it, so they always show the same number).
//
//   Order value includes GST. GST owed on the sale = value x rate / (100 + rate)  (18% by default,
//   set in Settings -> Costing). Net value = value - GST.
//
//   Per line item (item.price is the line total incl. GST, see NewOrderForm):
//     net        = price - its GST
//     cost       = vendor cost + polishing cost + local expenses linked to that item
//     margin     = net - cost
//
//   Whole order:
//     margin     = net value - item costs - order-level costs - local expenses not linked to an item
//     margin %   = margin / net value
//
// Old data (no migration):
//   - items without polishCost count 0;
//   - the order-level boxes saved before this change still count (Raw material, Labour, Polish, ...);
//   - the old hand-typed order-level "GST" box is NOT counted any more (GST is worked out
//     automatically; counting both would take GST off twice). It is returned as legacyGst so the
//     Costs tab can show it.

import { useEffect, useState } from "react";
import * as api from "./api";
import { localExpenseTotal } from "./LocalExpenses";

export const DEFAULT_GST_RATE = 18;
export const MINIMUM_MARGIN = 30;

// Costs that belong to the whole order, not to one line item. "polish" stays here for orders
// costed before polishing moved onto the line items.
export const ORDER_COST_FIELDS = [
  { key: "rawMaterial", label: "Raw material" },
  { key: "labour", label: "Labour charge" },
  { key: "polish", label: "Polish (whole order)" },
  { key: "hardware", label: "Hardware" },
  { key: "fabric", label: "Fabric / Upholstery" },
  { key: "caneWork", label: "Cane work" },
  { key: "packing", label: "Packing" },
  { key: "shipping", label: "Shipping" },
  { key: "misc", label: "Miscellaneous" },
];

const n = v => { const x = parseFloat(v); return Number.isFinite(x) ? x : 0; };
const r2 = v => Math.round(v * 100) / 100;
const keyOf = item => item.id || item._id;

/** GST contained in a GST-inclusive amount. */
export function gstIn(amount, rate) {
  const r = n(rate);
  return r > 0 ? r2(n(amount) * r / (100 + r)) : 0;
}

/**
 * order:     the order (value, items, costs, localExpenses)
 * gstRate:   percent, e.g. 18
 * overrides: optional { costs, items: { <itemKey>: { vendorCost, polishCost } } } — unsaved edits
 *            from the Costs tab, so the live preview uses them.
 */
export function orderCosting(order, gstRate = DEFAULT_GST_RATE, overrides = {}) {
  const rate = Number.isFinite(Number(gstRate)) ? Number(gstRate) : DEFAULT_GST_RATE;
  const costs = overrides.costs || order.costs || {};
  const itemEdits = overrides.items || {};
  const local = order.localExpenses || [];

  const value = n(order.value);
  const gst = gstIn(value, rate);
  const netValue = r2(value - gst);

  const items = (order.items || []).map(item => {
    const k = keyOf(item);
    const edit = itemEdits[k] || {};
    const vendorCost = n(edit.vendorCost !== undefined ? edit.vendorCost : item.vendorCost);
    const polishCost = n(edit.polishCost !== undefined ? edit.polishCost : item.polishCost);
    const localCost = local.filter(e => e && e.itemId && String(e.itemId) === String(k)).reduce((s, e) => s + n(e.amount), 0);
    const price = n(item.price);
    const net = r2(price - gstIn(price, rate));
    const cost = r2(vendorCost + polishCost + localCost);
    const margin = r2(net - cost);
    return {
      key: k, name: item.name || "", qty: parseInt(item.qty) || 1, inStock: !!item.inStock,
      price, net, vendorCost, polishCost, localCost, cost, margin,
      marginPct: net > 0 ? (margin / net) * 100 : 0,
    };
  });

  const itemCostTotal = r2(items.reduce((s, i) => s + i.vendorCost + i.polishCost, 0));
  const itemLocalTotal = r2(items.reduce((s, i) => s + i.localCost, 0));
  const localTotal = r2(localExpenseTotal(order));
  const orderLocalTotal = r2(localTotal - itemLocalTotal); // not linked to an item (or linked to a removed one)
  const orderCostTotal = r2(ORDER_COST_FIELDS.reduce((s, f) => s + n(costs[f.key]), 0));
  const totalCost = r2(itemCostTotal + orderCostTotal + localTotal);
  const margin = r2(netValue - totalCost);

  return {
    gstRate: rate, value, gst, netValue,
    items, itemCostTotal, itemLocalTotal, orderLocalTotal, localTotal, orderCostTotal, totalCost,
    margin, marginPct: netValue > 0 ? (margin / netValue) * 100 : 0,
    legacyGst: n(costs.gst),
    anyCostEntered: itemCostTotal > 0 || orderCostTotal > 0,
  };
}

// The GST rate from Settings, fetched once per page load and shared. Only admin and accountant may
// read it (the roles that see margins): pass enabled=false for anyone else (they get the default).
let cachedRate = null;
let pending = null;
export function useGstRate(enabled = true) {
  const [rate, setRate] = useState(cachedRate ?? DEFAULT_GST_RATE);
  useEffect(() => {
    if (!enabled || cachedRate !== null) return;
    if (!pending) {
      pending = api.fetchCostingSettings()
        .then(r => { cachedRate = Number(r.costing.gstRate); return cachedRate; })
        .catch(() => { pending = null; return DEFAULT_GST_RATE; });
    }
    let alive = true;
    pending.then(r => { if (alive) setRate(r); });
    return () => { alive = false; };
  }, [enabled]);
  return rate;
}
/** Called after Settings saves a new rate, so open pages use it without a reload. */
export function setCachedGstRate(rate) { cachedRate = Number(rate); pending = Promise.resolve(cachedRate); }
