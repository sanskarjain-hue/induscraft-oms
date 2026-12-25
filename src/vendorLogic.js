// vendorLogic.js — the one place that works out where an item stands with its vendor. Used by the
// Vendors pages (Work, Orders by vendor, Directory) and the order page.
//
// A vendor's job is finished when the item reaches "Raw ready" (Sanskar, Dec 24 2026). The finish
// date is read from the item's stage history, so older orders get one too, with nothing to migrate.
// An item that passed Raw ready before stage history was kept has no finish date: it shows as
// finished, and is left out of the on-time rate.
import { parseDeliveryDate, startOfToday } from "./ui";

export const RAW_READY = 2;
const DAY = 86400000;
export const itemKey = i => i.id || i._id;

const ymd = d => {
  const t = new Date(d);
  return Number.isNaN(t.getTime()) ? "" : `${t.getFullYear()}-${String(t.getMonth() + 1).padStart(2, "0")}-${String(t.getDate()).padStart(2, "0")}`;
};

/** Is the vendor's part done? */
export const vendorDone = item => (item.stageIndex || 0) >= RAW_READY;

/** Day the vendor finished ("YYYY-MM-DD"), or "" when not finished or not known. */
export function finishDate(item) {
  if (!vendorDone(item)) return "";
  if (item.actualDate) return item.actualDate;
  // The first step at or past Raw ready since the item was last with the vendor (it may have been moved back).
  let found = null;
  for (const h of item.stageHistory || []) {
    if (!h) continue;
    if (h.stageIndex < RAW_READY) found = null;
    else if (!found) found = h;
  }
  // Only trust it when the history starts at Raw ready. A later first entry (e.g. Packed) means the
  // earlier steps weren't recorded, so the real finish day isn't known.
  return found && found.stageIndex === RAW_READY ? ymd(found.enteredAt) : "";
}

/** The first date the vendor promised. Moving the date later doesn't change it. */
export const firstPromise = item => ((item.dateMoves || [])[0] || {}).from || item.committedDate || "";

/**
 * Where an item stands with its vendor.
 * { key, days }: key = needs | nodate | late | week | ontrack | doneLate | doneOnTime | done
 *   days = days late (late, doneLate) or days left (week, ontrack).
 * Work in progress is judged by the current promised date. A finished item is judged by the FIRST
 * one, so pushing a date back can't turn a late item into an on-time one.
 */
export function vendorStatus(item, today = startOfToday()) {
  const due = parseDeliveryDate(item.committedDate);
  if (vendorDone(item)) {
    const fin = parseDeliveryDate(finishDate(item)), first = parseDeliveryDate(firstPromise(item));
    if (!fin || !first) return { key: "done", days: 0 };
    const over = Math.round((fin - first) / DAY);
    return over > 0 ? { key: "doneLate", days: over } : { key: "doneOnTime", days: 0 };
  }
  if (!item.vendorId) return { key: "needs", days: 0 };
  if (!due) return { key: "nodate", days: 0 };
  const left = Math.round((due - today) / DAY);
  if (left < 0) return { key: "late", days: -left };
  return { key: left <= 7 ? "week" : "ontrack", days: left };
}

export function statusLabel(s) {
  const d = n => `${n} day${n === 1 ? "" : "s"}`;
  switch (s.key) {
    case "needs": return { text: "Needs a vendor", tone: "red" };
    case "nodate": return { text: "No promised date", tone: "amber" };
    case "late": return { text: `${d(s.days)} late`, tone: "red" };
    case "week": return { text: s.days === 0 ? "Due today" : `Due in ${d(s.days)}`, tone: "amber" };
    case "ontrack": return { text: `Due in ${d(s.days)}`, tone: "green" };
    case "doneLate": return { text: `Finished ${d(s.days)} late`, tone: "amber" };
    case "doneOnTime": return { text: "Finished on time", tone: "green" };
    default: return { text: "Finished", tone: "gray" };
  }
}

/** Items to act on: live orders, not from stock, and not finished by the vendor yet. */
export function openVendorItems(orders) {
  const out = [];
  for (const o of orders) {
    if (o.status === "archived") continue;
    for (const item of o.items || []) if (!item.inStock && !vendorDone(item)) out.push({ order: o, item, status: vendorStatus(item) });
  }
  return out;
}

/** Every item placed with a vendor, on any order (archived too), newest order first. */
export function placedItems(orders, vendorId) {
  const out = [];
  for (const o of orders) for (const item of o.items || []) {
    if (item.vendorId && (!vendorId || String(item.vendorId) === String(vendorId))) out.push({ order: o, item, status: vendorStatus(item) });
  }
  const when = o => (parseDeliveryDate(o.date) || new Date(o.createdAt || 0)).getTime() || 0;
  return out.sort((a, b) => when(b.order) - when(a.order));
}
/** Still being made: not finished, and the order isn't archived. */
export const isOpenRow = r => !vendorDone(r.item) && r.order.status !== "archived";

/** Problems logged against a vendor. A problem stays with the vendor who had the item at the time. */
export function vendorProblems(orders, vendorId) {
  const id = String(vendorId), out = [];
  for (const o of orders) for (const item of o.items || []) for (const f of item.flags || []) {
    if (String(f.vendorId || item.vendorId || "") === id) out.push({ order: o, item, flag: f });
  }
  return out;
}

export function vendorStats(orders, vendorId) {
  const rows = placedItems(orders, vendorId);
  const count = k => rows.filter(r => r.status.key === k).length;
  const onTime = count("doneOnTime"), late = count("doneLate");
  const open = rows.filter(isOpenRow);
  return {
    rows, orders: new Set(rows.map(r => r.order._id || r.order.id)).size, items: rows.length,
    open: open.length, lateNow: open.filter(r => r.status.key === "late").length,
    onTime, late, onTimeRate: onTime + late ? Math.round((onTime / (onTime + late)) * 100) : null,
    problems: vendorProblems(orders, vendorId).length,
    dateMoves: rows.reduce((s, r) => s + (r.item.dateMoves || []).length, 0),
    billed: rows.reduce((s, r) => s + (Number(r.item.vendorCost) || 0), 0),
  };
}

// ── Changes to an item. Each returns the changed item; the caller saves it on the order. ──

// Moved dates belong to the vendor who promised them. When the item leaves that vendor they are
// cleared, so the next vendor is judged only on their own first promise.
const clearMoves = item => ((item.dateMoves || []).length ? { dateMoves: [] } : {});

/** What is cleared when an item is taken off its vendor. */
export const noVendorFields = item => ({ vendorId: null, vendorCost: 0, committedDate: "", ...clearMoves(item) });

/** Give an item to a vendor. It moves to "Processing started" and that step's timer starts now. */
export function withVendor(prev, vendorId, extra = {}) {
  const item = String(prev.vendorId || "") === String(vendorId) ? prev : { ...prev, ...clearMoves(prev) };
  const stage = item.stageIndex || 0;
  if (stage > 1) return { ...item, vendorId, ...extra };
  return { ...item, vendorId, ...extra, stageIndex: 1, stageHistory: [...(item.stageHistory || []), { stageIndex: 1, enteredAt: new Date().toISOString() }] };
}

/** Set the promised date. Changing a date that was already set is recorded, so moved dates can be counted. */
export function withPromisedDate(item, date, by) {
  const from = item.committedDate || "";
  if (from === date) return item;
  const next = { ...item, committedDate: date };
  if (from) next.dateMoves = [...(item.dateMoves || []), { from, to: date, by: by || "", at: new Date().toISOString() }];
  return next;
}

export function withRawReady(item) {
  if (vendorDone(item)) return item;
  return { ...item, stageIndex: RAW_READY, stageHistory: [...(item.stageHistory || []), { stageIndex: RAW_READY, enteredAt: new Date().toISOString() }] };
}

export const PROBLEM_TYPES = ["Quality", "Wrong size or design", "Damage", "Delay", "Other"];
export function withProblem(item, { type, desc, stage, by }) {
  const flag = { type, desc, stage, date: ymd(new Date()), by: by || "", photos: [], ...(item.vendorId ? { vendorId: String(item.vendorId) } : {}) };
  return { ...item, flags: [...(item.flags || []), flag] };
}

/** An order update (for onUpdate) that changes one item, built from the latest copy of the order. */
export const changeItem = (key, change, label) => o => ({ ...o, items: o.items.map(i => (itemKey(i) === key ? change(i) : i)), _editLogField: label });

/** WhatsApp text asking a vendor about their items. No customer names and no prices. */
export function vendorMessage(vendor, rows, fmt) {
  const who = String(vendor.contact || vendor.name || "").trim();
  const lines = rows.map((r, n) => `${rows.length > 1 ? `${n + 1}. ` : ""}${r.order.id}: ${r.item.name || "Item"}${(Number(r.item.qty) || 1) > 1 ? ` x ${r.item.qty}` : ""}${r.item.committedDate ? `, promised ${fmt(r.item.committedDate)}` : ", please confirm the date"}`);
  return `Hello ${who || "there"},\nPlease share the status of ${rows.length === 1 ? "this item" : `these ${rows.length} items`}:\n\n${lines.join("\n")}\n\n– Induscraft`;
}
