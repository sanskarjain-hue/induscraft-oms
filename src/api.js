// Falls back to the Render backend if VITE_API_URL is not set in Vercel.
const BASE_URL = (import.meta.env.VITE_API_URL || "https://induscraft-backend.onrender.com") + "/api";

// ── TOKEN MANAGEMENT ─────────────────────────────────────
export function getToken() {
  return localStorage.getItem("induscraft_token");
}

export function setToken(token) {
  localStorage.setItem("induscraft_token", token);
}

export function clearToken() {
  localStorage.removeItem("induscraft_token");
  localStorage.removeItem("induscraft_user");
}

export function getStoredUser() {
  const u = localStorage.getItem("induscraft_user");
  return u ? JSON.parse(u) : null;
}

export function setStoredUser(user) {
  localStorage.setItem("induscraft_user", JSON.stringify(user));
}

// ── ERRORS ────────────────────────────────────────────────
// Every failed request throws an ApiError with a message that is safe to show a
// person, plus flags the save queue uses to decide whether retrying makes sense.
export class ApiError extends Error {
  constructor(message, { status = 0, network = false, timeout = false, retryable = false, auth = false } = {}) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.network = network;
    this.timeout = timeout;
    this.retryable = retryable;
    this.auth = auth;
  }
}

function friendlyMessage(status, data) {
  if (status === 413) return "The request was too large to send.";
  if (data && data.error) return status >= 500 ? `Server error: ${data.error}` : data.error;
  if (status === 502 || status === 503 || status === 504)
    return "The server is starting up or temporarily unavailable. Trying again usually works.";
  return `Server error (${status}).`;
}

// ── "SERVER IS SLOW / WAKING UP" SIGNAL ───────────────────
// The Render free tier sleeps when idle and takes 30–60s to wake. Any request that
// is still waiting after a few seconds flips this signal on so the UI can say so,
// instead of looking frozen (which makes people click again or give up).
const SLOW_AFTER_MS = 3000;
const slowRequests = new Set();
let slowListener = null;

export function onServerSlow(fn) {
  slowListener = fn;
  return () => { if (slowListener === fn) slowListener = null; };
}

function beginRequest() {
  const token = {};
  const timer = setTimeout(() => {
    slowRequests.add(token);
    if (slowListener) slowListener(true);
  }, SLOW_AFTER_MS);
  return () => {
    clearTimeout(timer);
    if (slowRequests.delete(token) && slowRequests.size === 0 && slowListener) slowListener(false);
  };
}

// ── BASE FETCH ────────────────────────────────────────────
const sleep = ms => new Promise(r => setTimeout(r, ms));

async function requestOnce(path, options, { timeoutMs, isFormData }) {
  const token = getToken();
  const headers = {
    ...(isFormData ? {} : { "Content-Type": "application/json" }),
    ...(token ? { Authorization: `Bearer ${token}` } : {}),
    ...options.headers,
  };

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  const endSlowTracking = beginRequest();
  let res, text;
  try {
    res = await fetch(`${BASE_URL}${path}`, { ...options, headers, signal: controller.signal });
    text = await res.text();
  } catch (e) {
    if (e && e.name === "AbortError") {
      throw new ApiError("The server took too long to respond.", { timeout: true, retryable: true });
    }
    throw new ApiError("Can't reach the server. Check your internet connection.", { network: true, retryable: true });
  } finally {
    clearTimeout(timer);
    endSlowTracking();
  }

  // The body is not always JSON (e.g. a gateway error page while the server wakes up).
  let data = null;
  try { data = text ? JSON.parse(text) : null; } catch { data = null; }

  if (res.status === 401) {
    if (path === "/auth/login") throw new ApiError((data && data.error) || "Incorrect username or password.", { status: 401 });
    clearToken();
    throw new ApiError("Your session has expired. Please sign in again.", { status: 401, auth: true });
  }
  if (!res.ok) {
    throw new ApiError(friendlyMessage(res.status, data), {
      status: res.status,
      retryable: res.status === 502 || res.status === 503 || res.status === 504,
    });
  }
  if (data === null && text) throw new ApiError("Unexpected response from the server.", { status: res.status });
  return data;
}

// Reads (GET) are retried automatically on transient failures. Writes are NOT
// retried here — the save queue (orderSync.js) owns write retries so a write is
// never silently sent twice.
async function apiFetch(path, options = {}, { timeoutMs = 90000, isFormData = false } = {}) {
  const maxRetries = (options.method || "GET").toUpperCase() === "GET" ? 2 : 0;
  for (let attempt = 0; ; attempt++) {
    try {
      return await requestOnce(path, options, { timeoutMs, isFormData });
    } catch (e) {
      if (e.retryable && attempt < maxRetries) { await sleep(1500 * (attempt + 1)); continue; }
      throw e;
    }
  }
}

// ── SERVER WAKE-UP PING ───────────────────────────────────
// Fire-and-forget request to the health route so a sleeping server starts booting while
// the person is still typing their password. "no-cors" on purpose: we only care that the
// request reaches the server (and that it eventually answers), never about the body, so
// this works regardless of the backend's CORS list. Always resolves, never throws.
export function wakeServer() {
  const root = BASE_URL.replace(/\/api$/, "") + "/";
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 90000);
  return fetch(root, { mode: "no-cors", cache: "no-store", signal: controller.signal })
    .then(() => true, () => false)
    .finally(() => clearTimeout(timer));
}

// ── USER MANAGEMENT ───────────────────────────────────────
export async function fetchUsers() {
  return apiFetch("/auth/users");
}

export async function createUser(data) {
  return apiFetch("/auth/users", { method: "POST", body: JSON.stringify(data) });
}

export async function updateUser(id, data) {
  return apiFetch(`/auth/users/${id}`, { method: "PUT", body: JSON.stringify(data) });
}

export async function deleteUser(id) {
  return apiFetch(`/auth/users/${id}`, { method: "DELETE" });
}

export async function changePassword(username, newPassword) {
  return apiFetch("/auth/change-password", {
    method: "POST",
    body: JSON.stringify({ username, newPassword }),
  });
}

export async function login(username, password) {
  const data = await apiFetch("/auth/login", {
    method: "POST",
    body: JSON.stringify({ username, password }),
  });
  setToken(data.token);
  setStoredUser(data.user);
  return data.user;
}

export function logout() {
  clearToken();
}

// ── ORDERS ────────────────────────────────────────────────
export async function fetchNextOrderId(channel) {
  return apiFetch(`/orders/next-id?channel=${encodeURIComponent(channel)}`);
}

export async function fetchOrders(channel) {
  const params = channel ? `?channel=${channel}` : "";
  return apiFetch(`/orders${params}`);
}

export async function fetchAllOrders() {
  // includes archived — used for Past Orders page
  return apiFetch("/orders?includeArchived=true");
}

// Order IDs are typed by people, and an old one may hold a "/" (e.g. "BL-0942/936"). Always
// encode the ID in the address: unencoded, the server reads the slash as part of the path, the
// request misses the route (404 "Cannot PUT"), and nothing on that order can be saved.
const oid = (id) => encodeURIComponent(id);

export async function fetchOrder(id) {
  return apiFetch(`/orders/${oid(id)}`);
}

export async function createOrder(orderData) {
  return apiFetch("/orders", {
    method: "POST",
    body: JSON.stringify(orderData),
  });
}

export async function updateOrder(id, orderData) {
  return apiFetch(`/orders/${oid(id)}`, {
    method: "PUT",
    body: JSON.stringify(orderData),
  });
}

// Permanently deletes an order. Distinct from archiving (updateOrder with status: "archived"),
// which is reversible. This is not — admin only, confirmed in the UI before calling.
export async function deleteOrder(id) {
  return apiFetch(`/orders/${oid(id)}`, { method: "DELETE" });
}

export async function advanceItemStage(orderId, itemId, data) {
  return apiFetch(`/orders/${oid(orderId)}/item/${oid(itemId)}/stage`, {
    method: "PATCH",
    body: JSON.stringify(data),
  });
}

export async function assignVendor(orderId, itemId, data) {
  return apiFetch(`/orders/${oid(orderId)}/item/${oid(itemId)}/vendor`, {
    method: "PATCH",
    body: JSON.stringify(data),
  });
}

export async function addFlag(orderId, itemId, flag) {
  return apiFetch(`/orders/${oid(orderId)}/item/${oid(itemId)}/flag`, {
    method: "PATCH",
    body: JSON.stringify(flag),
  });
}

export async function addPayment(orderId, payment) {
  return apiFetch(`/orders/${oid(orderId)}/payment`, {
    method: "PATCH",
    body: JSON.stringify(payment),
  });
}

// Edit / delete one payment. The server allows these only for Sanskar's login and returns the
// whole updated order (advance recalculated, edit-history line added).
export async function editPayment(orderId, paymentId, fields) {
  return apiFetch(`/orders/${oid(orderId)}/payments/${oid(paymentId)}`, {
    method: "PUT",
    body: JSON.stringify(fields),
  });
}

export async function deletePayment(orderId, paymentId) {
  return apiFetch(`/orders/${oid(orderId)}/payments/${oid(paymentId)}`, { method: "DELETE" });
}

export async function updateDispatch(orderId, details) {
  return apiFetch(`/orders/${oid(orderId)}/dispatch`, {
    method: "PATCH",
    body: JSON.stringify(details),
  });
}

export async function logDelay(orderId, itemId, data) {
  return apiFetch(`/orders/${oid(orderId)}/item/${oid(itemId)}/delay`, {
    method: "PATCH",
    body: JSON.stringify(data),
  });
}

// ── VENDORS ───────────────────────────────────────────────
// The API returns vendors with Mongo's `_id` only, but most of the UI (print sheets,
// order tabs, Vendors page) looks vendors up by `id`. Every vendor that comes back from
// the API gets `id` filled in from `_id` here, once, so all those lookups resolve.
// `id` is never sent back to the server (the backend schema ignores it).
function withVendorId(v) {
  return v && typeof v === "object" ? { ...v, id: v.id || v._id } : v;
}

export async function fetchVendors() {
  const list = await apiFetch("/vendors");
  return Array.isArray(list) ? list.map(withVendorId) : list;
}

export async function createVendor(vendorData) {
  return withVendorId(await apiFetch("/vendors", {
    method: "POST",
    body: JSON.stringify(vendorData),
  }));
}

export async function importVendors(vendors) {
  const list = await apiFetch("/vendors/bulk", {
    method: "POST",
    body: JSON.stringify({ vendors }),
  });
  return Array.isArray(list) ? list.map(withVendorId) : list;
}

export async function updateVendor(id, data) {
  return withVendorId(await apiFetch(`/vendors/${id}`, {
    method: "PUT",
    body: JSON.stringify(data),
  }));
}

// ── PAYMENT ACCOUNTS (per channel, shown on the Customer Copy) ──
export async function fetchPaymentAccounts() {
  return apiFetch("/settings/payment-accounts");
}

export async function savePaymentAccounts(accounts) {
  return apiFetch("/settings/payment-accounts", {
    method: "PUT",
    body: JSON.stringify({ accounts }),
  });
}

// Company details printed on quotations, one set per store.
export async function fetchCompany() {
  return apiFetch("/settings/company"); // { companies: { <store>: { legalName, gstin, ... } } }
}

export async function saveCompany(companies) {
  return apiFetch("/settings/company", { method: "PUT", body: JSON.stringify({ companies }) });
}

// Internal costing settings (GST rate used to take GST out of order value for margins). Admin/accountant.
export async function fetchCostingSettings() {
  return apiFetch("/settings/costing"); // { costing: { gstRate }, defaults: { gstRate } }
}

export async function saveCostingSettings(costing) {
  return apiFetch("/settings/costing", { method: "PUT", body: JSON.stringify({ costing }) });
}

// ── QUOTATIONS (each belongs to a lead in the pipeline) ───
export async function fetchQuotes(dealId) {
  return apiFetch(`/quotes?dealId=${encodeURIComponent(dealId)}`);
}

// Every quote this user may see (admin: all; sales: their own), newest first.
export async function fetchAllQuotes() {
  return apiFetch("/quotes");
}

export async function createQuote(data) {
  return apiFetch("/quotes", { method: "POST", body: JSON.stringify(data) });
}

export async function updateQuote(id, data) {
  return apiFetch(`/quotes/${id}`, { method: "PUT", body: JSON.stringify(data) });
}

export async function duplicateQuote(id) {
  return apiFetch(`/quotes/${id}/duplicate`, { method: "POST" });
}

// Called after the order made from a quote is saved: marks it Accepted and links the order to the lead.
export async function acceptQuote(id, orderId) {
  return apiFetch(`/quotes/${id}/accept`, { method: "POST", body: JSON.stringify({ orderId }) });
}

export async function deleteQuote(id) {
  return apiFetch(`/quotes/${id}`, { method: "DELETE" });
}

// ── AFTER-SALES ───────────────────────────────────────────
export async function fetchServiceJobs() {
  return apiFetch("/aftersales/jobs");
}

export async function createServiceJob(data) {
  return apiFetch("/aftersales/jobs", {
    method: "POST",
    body: JSON.stringify(data),
  });
}

export async function updateJobStatus(id, status) {
  return apiFetch(`/aftersales/jobs/${id}/status`, {
    method: "PATCH",
    body: JSON.stringify({ status }),
  });
}

export async function fetchReplacements() {
  return apiFetch("/aftersales/replacements");
}

export async function createReplacement(data) {
  return apiFetch("/aftersales/replacements", {
    method: "POST",
    body: JSON.stringify(data),
  });
}

// ── FILE UPLOAD ───────────────────────────────────────────
export async function uploadFile(file, folder = "general") {
  const formData = new FormData();
  formData.append("file", file);
  formData.append("folder", folder);
  // 120s: a large photo on a slow connection, or the server waking up.
  return apiFetch("/upload/image", { method: "POST", body: formData }, { timeoutMs: 120000, isFormData: true }); // { name, type, url, publicId }
}

export async function uploadMultipleFiles(files, folder = "general") {
  return Promise.all(Array.from(files).map(f => uploadFile(f, folder)));
}

// ── CUSTOMERS ─────────────────────────────────────────────
export async function lookupCustomer(phone) {
  const digits = phone.replace(/\D/g, "");
  if (digits.length < 6) return null;
  return apiFetch(`/customers?phone=${encodeURIComponent(digits)}`);
}

// ── DEALS / PIPELINE ─────────────────────────────────────
export async function fetchDeals() {
  return apiFetch("/deals");
}

export async function createDeal(data) {
  return apiFetch("/deals", { method: "POST", body: JSON.stringify(data) });
}

export async function updateDeal(id, data) {
  return apiFetch(`/deals/${id}`, { method: "PATCH", body: JSON.stringify(data) });
}

export async function addDealLog(id, text) {
  return apiFetch(`/deals/${id}/log`, { method: "POST", body: JSON.stringify({ text }) });
}

// One tap after a call. { days: 1..90 } sets the next follow-up; { lost: true, reason } closes the deal.
// Optional { note } goes into the activity log.
export async function markDealCalled(id, payload) {
  return apiFetch(`/deals/${id}/called`, { method: "POST", body: JSON.stringify(payload) });
}

// Admin: open deals with no activity in the last 7 days (preview, changes nothing).
export async function fetchStaleDeals() {
  return apiFetch("/deals/stale");
}

// Admin: mark the given deals Lost ("No response"). The server re-checks each one and skips any
// that got activity since the preview. Returns { closed: [ids], skipped: [ids] }.
export async function closeStaleDeals(ids) {
  return apiFetch("/deals/close-stale", { method: "POST", body: JSON.stringify({ ids }) });
}

export async function deleteDeal(id) {
  return apiFetch(`/deals/${id}`, { method: "DELETE" });
}

// ── FOLLOW-UP REMINDERS ("Needs action" on Leads > Today, red count on Leads) ──
// { quotes: [...], revive: [...], count }. Salespeople get only their own; the server decides.
export async function fetchNudges() {
  return apiFetch("/deals/nudges");
}

// Answer a lost-lead reminder: action is "reopen" (back to Warm), "later" (still not ready) or
// "dismiss" (not interested, no more reminders). Returns the updated deal.
export async function answerRevival(id, action) {
  return apiFetch(`/deals/${id}/revival`, { method: "POST", body: JSON.stringify({ action }) });
}

// Notes on the lead that a WhatsApp message was sent from the app (template id only, not the text).
export async function logDealWhatsApp(id, template) {
  return apiFetch(`/deals/${id}/whatsapp`, { method: "POST", body: JSON.stringify({ template }) });
}

// "Followed up" on a quote reminder: restarts its no-reply clock.
export async function markQuoteFollowedUp(id) {
  return apiFetch(`/quotes/${id}/followed-up`, { method: "POST", body: JSON.stringify({}) });
}

// Tells the top bar to refresh the red count on Leads (after any reminder is handled).
export function nudgesChanged() {
  try { window.dispatchEvent(new Event("oms:nudges-changed")); } catch (e) { /* no window */ }
}

// ── COMMISSION ───────────────────────────────────────────
// month is "YYYY-MM"; leave it out for the current month. Salespeople get only their own numbers;
// the server decides, so nothing here can widen that.
export async function fetchCommission(month) {
  return apiFetch(`/commission${month ? `?month=${encodeURIComponent(month)}` : ""}`);
}

export async function fetchCommissionConfig() {
  return apiFetch("/commission/config");
}

export async function saveCommissionConfig(config) {
  return apiFetch("/commission/config", { method: "PUT", body: JSON.stringify({ config }) });
}

// ── OVERVIEW (admin) ─────────────────────────────────────
export async function fetchOverview(month) {
  return apiFetch(`/overview${month ? `?month=${encodeURIComponent(month)}` : ""}`);
}
// The rows behind one Business figure (same maths as the figure, so they add up to it).
export async function fetchOverviewDetail(month, metric, key = "") {
  return apiFetch(`/overview/detail?month=${encodeURIComponent(month)}&metric=${encodeURIComponent(metric)}&key=${encodeURIComponent(key)}`);
}

// ── DAILY REPORT ─────────────────────────────────────────
// Today's (IST) enquiries, payments and booked orders for one store channel, or "all" of this
// person's stores. A sales user only gets their own stores; the reply lists them as allowedChannels.
// Store managers: open leads of the stores this user manages (Home "My stores" panel).
export async function fetchStoreLeads() {
  return apiFetch("/stores/leads");
}

export async function fetchDailyReport(channel = "all") {
  return apiFetch(`/reports/daily?channel=${encodeURIComponent(channel)}`);
}

// ── ORDER REVIEW (admin): who earns commission from which orders, and flags ──
export async function fetchPersonOrders(month, key) {
  return apiFetch(`/payouts/person?month=${encodeURIComponent(month)}&key=${encodeURIComponent(key)}`);
}
// Holds an order's commission out of payouts until cleared. reason is required.
export async function flagOrder(orderId, reason) {
  return apiFetch("/payouts/flags", { method: "POST", body: JSON.stringify({ orderId, reason }) });
}
export async function clearFlag(orderId, note) {
  return apiFetch(`/payouts/flags/${encodeURIComponent(orderId)}`, { method: "DELETE", body: JSON.stringify({ note }) });
}

// ── PAYOUTS (admin) ──────────────────────────────────────
export async function fetchPayouts(month) {
  return apiFetch(`/payouts${month ? `?month=${encodeURIComponent(month)}` : ""}`);
}

// Pays everything payable for one person. expectedAmount is the figure on screen; the server refuses if it moved.
export async function recordPayout({ month, key, expectedAmount, reference }) {
  return apiFetch("/payouts", { method: "POST", body: JSON.stringify({ month, key, expectedAmount, reference }) });
}

export async function voidPayout(id, reason) {
  return apiFetch(`/payouts/${id}`, { method: "DELETE", body: JSON.stringify({ reason }) });
}

// ── VISITS (showroom walk-ins) & WEBSITE ENQUIRIES ───────
export async function fetchVisits(days = 30) {
  return apiFetch(`/visits?days=${days}`);
}

export async function createVisit(data) {
  return apiFetch("/visits", { method: "POST", body: JSON.stringify(data) });
}

export async function updateVisit(id, data) {
  return apiFetch(`/visits/${id}`, { method: "PATCH", body: JSON.stringify(data) });
}

// Adds a visit to the pipeline as a Deal. data: { estimatedValue? }
export async function convertVisit(id, data = {}) {
  return apiFetch(`/visits/${id}/convert`, { method: "POST", body: JSON.stringify(data) });
}

// Website enquiries skip the visit log and create a Deal directly.
export async function createWebsiteEnquiry(data) {
  return apiFetch("/visits/website-enquiry", { method: "POST", body: JSON.stringify(data) });
}
