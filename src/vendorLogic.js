// vendorLogic.js — the one place that works out where an item stands with its vendor. Used by the
// Vendors pages (Today, Problems, Orders by vendor, Directory) and the order page.
//
// A vendor's job is finished when the item reaches "Raw ready" (Sanskar, Dec 24 2026). The finish
// date is read from the item's stage history, so older orders get one too, with nothing to migrate.
// An item that passed Raw ready before stage history was kept has no finish date: it shows as
// finished, and is left out of the on-time rate.
import { formatDeliveryDate, parseDeliveryDate, startOfToday } from "./ui";

export const RAW_READY = 2;
const DAY = 86400000;
export const itemKey = i => i.id || i._id;

const ymd = d => {
  const t = new Date(d);
  return Number.isNaN(t.getTime()) ? "" : `${t.getFullYear()}-${String(t.getMonth() + 1).padStart(2, "0")}-${String(t.getDate()).padStart(2, "0")}`;
};

/** Is the vendor's part done? */
export const vendorDone = item => (item.stageIndex || 0) >= RAW_READY;

/** Day the vendor finished ("YYYY-MM-DD"), or "" when not finished or not known. When the vendor said it
 *  was ready and it then passed our check, that is the day they told us, not the day we checked. */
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
  if (!found || found.stageIndex !== RAW_READY) return "";
  return ymd(item.readyAt && new Date(item.readyAt) <= new Date(found.enteredAt) ? item.readyAt : found.enteredAt);
}

/** The first date the vendor promised. Moving the date later doesn't change it. */
export const firstPromise = item => ((item.dateMoves || [])[0] || {}).from || item.committedDate || "";

/**
 * Where an item stands with its vendor.
 * { key, days }: key = needs | ready | nodate | late | week | ontrack | doneLate | doneOnTime | done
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
  if (item.readyAt) return { key: "ready", days: 0 };
  if (!due) return { key: "nodate", days: 0 };
  const left = Math.round((due - today) / DAY);
  if (left < 0) return { key: "late", days: -left };
  return { key: left <= 7 ? "week" : "ontrack", days: left };
}

export function statusLabel(s) {
  const d = n => `${n} day${n === 1 ? "" : "s"}`;
  switch (s.key) {
    case "needs": return { text: "Needs a vendor", tone: "red" };
    case "ready": return { text: "Ready, to be checked", tone: "green" };
    case "nodate": return { text: "No promised date", tone: "amber" };
    case "late": return { text: `${d(s.days)} late`, tone: "red" };
    case "week": return { text: s.days === 0 ? "Due today" : `Due in ${d(s.days)}`, tone: "amber" };
    case "ontrack": return { text: `Due in ${d(s.days)}`, tone: "green" };
    case "doneLate": return { text: `Finished ${d(s.days)} late`, tone: "amber" };
    case "doneOnTime": return { text: "Finished on time", tone: "green" };
    default: return { text: "Finished", tone: "gray" };
  }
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
  const problems = vendorProblems(orders, vendorId);
  const finished = rows.filter(r => vendorDone(r.item)), faulty = new Set(problems.map(p => p.item));
  return {
    rows, orders: new Set(rows.map(r => r.order._id || r.order.id)).size, items: rows.length,
    open: open.length, lateNow: open.filter(r => r.status.key === "late").length,
    onTime, late, onTimeRate: onTime + late ? Math.round((onTime / (onTime + late)) * 100) : null,
    problems: problems.length, openProblems: problems.filter(p => p.flag.status === "open").length,
    cleanRate: finished.length ? Math.round((finished.filter(r => !faulty.has(r.item)).length / finished.length) * 100) : null,
    finished: finished.length, faultCost: problems.reduce((s, p) => s + (Number(p.flag.amount) || 0), 0),
    dateMoves: rows.reduce((s, r) => s + (r.item.dateMoves || []).length, 0),
    billed: rows.reduce((s, r) => s + (Number(r.item.vendorCost) || 0), 0),
  };
}

// ── Problems ──
// An open problem holds the item: it can't move to Raw ready or any later stage until it is fixed, or an
// admin lets it through (Sanskar, Dec 25 2026). The server checks this too (backend utils/problems.js).
// Problems saved before this have no status: they are a record and hold nothing.

export const PROBLEM_TYPES = ["Quality", "Wrong size or design", "Wrong wood or colour", "Damage", "Missing parts", "Other"];
export const FAILED_QC = "Failed QC";
export const ACTIONS = {
  repair: { label: "Vendor repairs it", doing: "Vendor is repairing it" },
  remake: { label: "Vendor makes it again", doing: "Vendor is making it again" },
  own: { label: "We repair it", doing: "We are repairing it" },
};
export const openProblems = item => (item.flags || []).filter(f => f.status === "open");
export const isHeld = item => openProblems(item).length > 0;
/** Can the item move to this stage? */
export const heldFrom = (item, stage) => isHeld(item) && stage > (item.stageIndex || 0) && stage >= RAW_READY;
/** Problems the vendor is putting right. */
export const vendorFixes = item => openProblems(item).filter(f => f.action === "repair" || f.action === "remake");
const sameProblem = (a, b) => (a.id && a.id === b.id) || (a._id && a._id === b._id);

/** Every problem that has a status, on orders that aren't archived, longest open first. */
export function trackedProblems(orders) {
  const out = [];
  for (const o of orders) {
    if (o.status === "archived") continue;
    for (const item of o.items || []) for (const flag of item.flags || []) if (flag.status) out.push({ order: o, item, flag });
  }
  return out.sort((a, b) => String(a.flag.date || "").localeCompare(String(b.flag.date || "")));
}

// ── The customer's date ──
/** Days we need after the vendor finishes, for finishing, QC and delivery. */
export const DAYS_AFTER_VENDOR = 7;
/**
 * Is the customer's delivery date at risk because of the vendor, or a problem being fixed? Returns null, or
 * { due, delivery, told }: due is the date promised for the item or its fix ("" when there is none), and told
 * is who told the customer about it. A later promised date after that counts as news, so told is empty again.
 * Dates that passed more than a week ago are left to the Overdue lists.
 */
export function deliveryRisk(item, today = startOfToday()) {
  const problems = openProblems(item);
  if ((item.stageIndex || 0) >= 8 || (!problems.length && (item.inStock || vendorDone(item)))) return null;
  const delivery = parseDeliveryDate(item.currentDelivery);
  if (!delivery || (today - delivery) / DAY > 7) return null;
  const due = [vendorDone(item) ? "" : item.committedDate || "", ...problems.map(f => f.fixBy || "")].sort().pop();
  const promised = parseDeliveryDate(due);
  const ready = promised && promised > today ? promised : today;
  if ((delivery - ready) / DAY >= DAYS_AFTER_VENDOR) return null;
  const told = item.customerTold && item.customerTold.at && (item.customerTold.due || "") >= due ? item.customerTold : null;
  return { due, delivery, told };
}
export const withCustomerTold = (item, by) => {
  const risk = deliveryRisk(item);
  return risk ? { ...item, customerTold: { due: risk.due, by: by || "", at: now() } } : item;
};

/** A salesperson's own orders whose customer still has to be told: [{ order, items: [{ item, risk }] }], nearest date first. */
export function customersToTell(orders, name) {
  const me = String(name || "").trim().toLowerCase();
  const out = [];
  if (!me) return out;
  for (const order of orders) {
    if (order.status === "archived" || String(order.salesperson || "").trim().toLowerCase() !== me) continue;
    const items = (order.items || []).map(item => ({ item, risk: deliveryRisk(item) })).filter(r => r.risk && !r.risk.told);
    if (items.length) out.push({ order, items });
  }
  const first = r => Math.min(...r.items.map(i => i.risk.delivery));
  return out.sort((a, b) => first(a) - first(b));
}

// ── Today's list ──
export const CALL_AHEAD_DAYS = 2;
const lastCall = item => (item.vendorCalls || [])[(item.vendorCalls || []).length - 1] || null;
const calledToday = item => { const c = lastCall(item); return c && ymd(c.at) === ymd(new Date()) ? c : null; };
/** Unanswered calls in a row, up to now. */
export function missedCalls(item) {
  let n = 0;
  for (const c of [...(item.vendorCalls || [])].reverse()) { if (c.result !== "noanswer") break; n += 1; }
  return n;
}

/**
 * What there is to do with vendors today. Each row: { order, item, status, due, daysLate, problems, reason }.
 *  call    ring the vendor: late, due within 2 days, no date yet, or a fix with no date, due or late
 *  called  spoken to today; back on the list tomorrow if it still needs a call
 *  collect the vendor says it is ready: check it
 *  assign  needs a vendor
 */
export function todayLists(orders, today = startOfToday()) {
  const lists = { call: [], called: [], collect: [], assign: [] };
  for (const order of orders) {
    if (order.status === "archived") continue;
    for (const item of order.items || []) {
      if ((item.stageIndex || 0) >= 8) continue;
      const fixes = vendorFixes(item), problems = openProblems(item), done = vendorDone(item);
      const making = !item.inStock && !done;
      if (!making && !fixes.length) continue;
      const row = { order, item, status: vendorStatus(item, today), problems };
      if (making && !item.vendorId) { lists.assign.push({ ...row, due: "", daysLate: 0 }); continue; }
      if (!item.vendorId) continue;
      // With an undecided problem, or one we repair ourselves, there is nothing to ask the vendor yet.
      if (problems.length > fixes.length) continue;
      row.due = fixes.length ? fixes.map(f => f.fixBy || "").sort()[0] : item.committedDate || "";
      const due = parseDeliveryDate(row.due);
      const left = due ? Math.round((due - today) / DAY) : null;
      row.daysLate = left !== null && left < 0 ? -left : 0;
      if (done ? fixes.every(f => f.readyAt) : item.readyAt) { lists.collect.push(row); continue; }
      const call = calledToday(item);
      // A call only counts if it was made after the last decision about the fix.
      const decided = fixes.flatMap(f => f.log || []).some(l => new Date(l.at) > new Date(call ? call.at : 0));
      if (call && call.result !== "noanswer" && !decided) { lists.called.push({ ...row, call }); continue; }
      if (left !== null && left > CALL_AHEAD_DAYS) continue;
      const days = n => `${n} day${n === 1 ? "" : "s"}`;
      const what = fixes.length ? "Fix " : "";
      row.reason = left === null ? { text: fixes.length ? "No date for the fix" : "No date yet", tone: "amber" }
        : left < 0 ? { text: `${what}${days(-left)} late`, tone: "red" }
        : { text: left === 0 ? `${what}due today` : left === 1 ? `${what}due tomorrow` : `${what}due in ${days(left)}`, tone: "amber" };
      row.reason.text = row.reason.text[0].toUpperCase() + row.reason.text.slice(1);
      lists.call.push(row);
    }
  }
  return lists;
}

// ── Changes to an item. Each returns the changed item; the caller saves it on the order. ──

// Moved dates, calls and "ready" belong to the vendor who gave them. When the item leaves that vendor
// they are cleared, so the next vendor is judged only on their own first promise.
const clearPromises = item => ({
  ...((item.dateMoves || []).length ? { dateMoves: [] } : {}),
  ...((item.vendorCalls || []).length ? { vendorCalls: [] } : {}),
  ...(item.readyAt ? { readyAt: null } : {}),
});
const dateText = d => formatDeliveryDate(parseDeliveryDate(d)) || d;
const now = () => new Date().toISOString();
const atStage = (item, stageIndex) => ({ ...item, stageIndex, stageHistory: [...(item.stageHistory || []), { stageIndex, enteredAt: now() }] });

/** What is cleared when an item is taken off its vendor. */
export const noVendorFields = item => ({ vendorId: null, vendorCost: 0, committedDate: "", ...clearPromises(item) });

/** Give an item to a vendor. It moves to "Processing started" and that step's timer starts now. */
export function withVendor(prev, vendorId, extra = {}) {
  const item = String(prev.vendorId || "") === String(vendorId) ? prev : { ...prev, ...clearPromises(prev) };
  const next = { ...item, vendorId, ...extra };
  return (item.stageIndex || 0) > 1 ? next : atStage(next, 1);
}

/** Set the promised date. Changing a date that was already set is recorded, so moved dates can be counted. */
export function withPromisedDate(item, date, by) {
  const from = item.committedDate || "";
  if (from === date) return item;
  const next = { ...item, committedDate: date };
  if (from) next.dateMoves = [...(item.dateMoves || []), { from, to: date, by: by || "", at: now() }];
  return next;
}

export function withRawReady(item) {
  return vendorDone(item) || isHeld(item) ? item : atStage(item, RAW_READY);
}

/** Change some of an item's problems; each change is noted in that problem's history. */
const editProblems = (item, match, change, text, by) => ({
  ...item,
  flags: (item.flags || []).map(f => (match(f) ? { ...f, ...change, log: [...(f.log || []), { text, by: by || "", at: now() }] } : f)),
});

/**
 * What the vendor said on the phone: ontrack | newdate | noanswer | ready.
 * A new date goes on the fix when the item is being put right, and on the item while it is being made.
 */
export function withCall(prev, result, { by, date } = {}) {
  const fixing = vendorFixes(prev), isFix = f => fixing.includes(f);
  let item = prev;
  if (result === "newdate") {
    item = editProblems(item, isFix, { fixBy: date }, `Vendor promised ${dateText(date)}`, by);
    if (!vendorDone(item)) item = withPromisedDate(item, date, by);
  }
  if (result === "ready") {
    item = editProblems(item, isFix, { readyAt: now() }, "Vendor says it is ready", by);
    if (!vendorDone(item)) item = { ...item, readyAt: now() };
  }
  return { ...item, vendorCalls: [...(item.vendorCalls || []), { result, note: date || "", by: by || "", at: now() }] };
}

/** We checked what the vendor said was ready, and it is fine. Fixes are closed; a new item becomes Raw ready. */
export function withCheckedOk(prev, by) {
  const fixing = vendorFixes(prev);
  return withRawReady(afterClosing(editProblems(prev, f => fixing.includes(f), { status: "fixed", closedAt: now(), closedBy: by || "" }, "Checked and fine", by)));
}

/** Log a problem. The item is held from here on. */
export function withProblem(item, { type, desc, stage, by, photoFiles = [] }) {
  const flag = {
    id: `pr_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
    type, desc, stage, date: ymd(new Date()), by: by || "", photos: [], photoFiles, status: "open",
    log: [{ text: "Problem logged", by: by || "", at: now() }],
    ...(item.vendorId ? { vendorId: String(item.vendorId) } : {}),
  };
  // What the vendor called ready wasn't.
  return { ...item, ...(vendorDone(item) ? {} : { readyAt: null }), flags: [...(item.flags || []), flag] };
}

/** QC failed: the item stays at QC with an open problem. */
export function withFailedQC(item, { notes, by }) {
  const photoFiles = (item.qcPhotos || []).filter(p => p.url).map(({ name, type, url }) => ({ name, type, url }));
  return withProblem({ ...item, qcStatus: "fail", qcNotes: notes }, { type: FAILED_QC, desc: notes, stage: "QC", by, photoFiles });
}

/** Decide who puts a problem right, and by when. "Vendor makes it again" sends the item back to being made. */
export function withDecision(prev, problem, { action, fixBy, by }) {
  const text = `${ACTIONS[action].label}${fixBy ? ` by ${dateText(fixBy)}` : ""}`;
  const item = editProblems(prev, f => sameProblem(f, problem), { action, fixBy: fixBy || "", readyAt: null }, text, by);
  if (action === "own") return item;
  const back = action === "remake" && vendorDone(item)
    // Photos stay, as a record. The raw photo approval, finishing and QC are done again for the new piece.
    ? atStage({ ...item, readyAt: null, rawPhotosApproved: false, qcStatus: null, qcNotes: "", packetCount: 0,
        finishingProgress: Object.fromEntries((item.finishingSteps || []).map(s => [s, "pending"])) }, 1)
    : item;
  return fixBy && !vendorDone(back) ? withPromisedDate(back, fixBy, by) : back;
}

/** The fix was checked and it is still wrong: it goes back, with a new date if there is one. */
export const withStillWrong = (item, problem, { note, fixBy, by }) => {
  const next = editProblems(item, f => sameProblem(f, problem), { readyAt: null, fixBy: fixBy || "" }, `Checked, still wrong${note ? `: ${note}` : ""}`, by);
  if (vendorDone(next)) return next;
  return { ...(fixBy && problem.action !== "own" ? withPromisedDate(next, fixBy, by) : next), readyAt: null };
};

export const withProblemPhoto = (item, problem, photo) =>
  ({ ...item, flags: item.flags.map(f => (sameProblem(f, problem) ? { ...f, photoFiles: [...(f.photoFiles || []), photo] } : f)) });
export const withProblemAmount = (item, problem, amount) =>
  ({ ...item, flags: item.flags.map(f => (sameProblem(f, problem) ? { ...f, amount } : f)) });

// Once nothing is open after a failed QC: a fixed item is inspected again. One that an admin lets
// through goes on to Packed, and keeps "fail" as its QC result.
function afterClosing(item, letThrough = false) {
  if (isHeld(item) || item.qcStatus !== "fail" || item.stageIndex !== 4) return item;
  return letThrough ? atStage(item, 5) : { ...item, qcStatus: null };
}
/** Close a problem: fixed, accepted (kept, with a deduction) or allowed (let through). The last two are for admins. */
export function withClosed(item, problem, { status, note, amount, by }) {
  const text = { fixed: "Checked and fixed", accepted: "Kept as it is, with a deduction", allowed: "Let through by admin" }[status];
  const change = { status, closedAt: now(), closedBy: by || "", closeNote: note || "", ...(amount ? { amount } : {}), ...(status === "accepted" ? { action: "accept" } : {}) };
  const next = afterClosing(editProblems(item, f => sameProblem(f, problem), change, note ? `${text}: ${note}` : text, by), status !== "fixed");
  // A piece that was made again and passed our check is Raw ready.
  return status === "fixed" && problem.action === "remake" ? withRawReady(next) : next;
}

/** An order update (for onUpdate) that changes one or more items, built from the latest copy of the order. */
export const changeItem = (keys, change, label) => {
  const wanted = new Set([].concat(keys));
  return o => ({ ...o, items: o.items.map(i => (wanted.has(itemKey(i)) ? change(i) : i)), _editLogField: label });
};
