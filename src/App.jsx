import { useState, useEffect, useMemo, useRef } from "react";
import { ROLES } from "./data";
import * as api from "./api";
import { OrderSaveQueue, computePatch } from "./orderSync";
import Dashboard from "./Dashboard";
import Quotes from "./Quotes";
import OrdersList from "./OrdersList";
import OrderDetail from "./OrderDetail";
import { AfterSales, Reports } from "./Sections";
import VendorToday from "./VendorToday";
import VendorProblems, { undecidedProblems } from "./VendorProblems";
import DeliveryAlerts from "./DeliveryAlerts";
import { customersToTell } from "./vendorLogic";
import VendorOrders from "./VendorOrders";
import VendorDirectory from "./VendorDirectory";
import PastOrders from "./PastOrders";
import Settings from "./Settings";
import Pipeline from "./Pipeline";
import Visits from "./Visits";
import MySales from "./MySales";
import Payouts from "./Payouts";
import Overview from "./Overview";
import DailyReport from "./DailyReport";
import WhatsNew from "./WhatsNew";
import NavMenu, { canOpenPage, pageLabel } from "./NavMenu";
import { hrefOf, parseHref } from "./links";
import { ConfirmHost, confirmAsync, PageSkeleton } from "./ui";
import { clearSticky, openWith } from "./sticky";


// Reports and After-sales are not finished, so they have no tab (see NAV_GROUPS in NavMenu.jsx).
// To re-release Reports: set this to true and add it back to a group there.
const REPORTS_ENABLED = false;

// "Updated 3 min ago" — re-renders itself every 30s; hidden on phones via CSS.
function UpdatedAgo({ at }) {
  const [, tick] = useState(0);
  useEffect(() => { const t = setInterval(() => tick(n => n + 1), 30000); return () => clearInterval(t); }, []);
  const mins = Math.floor((Date.now() - at) / 60000);
  const label = mins < 1 ? "Updated just now" : mins < 60 ? `Updated ${mins} min ago` : `Updated ${Math.floor(mins / 60)}h ago`;
  return <div className="app-nav-updated" style={{ fontSize: 11, color: "var(--color-text-secondary)", whiteSpace: "nowrap" }}>{label}</div>;
}

// Free-tier hosting sleeps when idle. Pinging as soon as the login page opens means the
// server is usually awake by the time the person has typed their password.
function LoginScreen({ onLogin, serverSlow }) {
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [waking, setWaking] = useState(false);

  useEffect(() => {
    let settled = false;
    const t = setTimeout(() => { if (!settled) setWaking(true); }, 2500);
    api.wakeServer().finally(() => { settled = true; clearTimeout(t); setWaking(false); });
    return () => { settled = true; clearTimeout(t); };
  }, []);

  async function handleLogin(e) {
    e.preventDefault();
    setLoading(true);
    setError("");
    try {
      const user = await api.login(username.trim().toLowerCase(), password);
      onLogin(user);
    } catch (err) {
      setError(err && err.status === 401 ? "Incorrect username or password." : ((err && err.message) || "Could not sign in. Please try again."));
    } finally {
      setLoading(false);
    }
  }

  return (
    <div style={{ minHeight: "100vh", background: "var(--color-background-tertiary)", display: "flex", alignItems: "center", justifyContent: "center", fontFamily: "'DM Sans', sans-serif", position: "relative" }}>

      <div style={{ backgroundColor: "#ffffff", color: "#1a1a1a", borderRadius: 16, padding: "40px 36px", width: "100%", maxWidth: 400, boxShadow: "0 8px 40px rgba(0,0,0,0.08)" }}>
        <div style={{ marginBottom: 32, textAlign: "center" }}>
          <div style={{ fontSize: 22, fontWeight: 600, letterSpacing: "-0.5px" }}>
            <span style={{ color: "#C0392B" }}>Indus</span>craft
          </div>
          <div style={{ fontSize: 13, color: "#666660", marginTop: 4 }}>Order Management System</div>
        </div>
        <form onSubmit={handleLogin} style={{ display: "flex", flexDirection: "column", gap: 14 }}>
          <div>
            <label style={{ fontSize: 12, color: "#666660", display: "block", marginBottom: 6 }}>Username</label>
            <input type="text" value={username} onChange={e => setUsername(e.target.value)} placeholder="Enter your username" autoFocus
              style={{ width: "100%", fontSize: 14, padding: "10px 12px", borderRadius: 9, fontFamily: "inherit", border: `0.5px solid ${error ? "#f09595" : "#cccccc"}`, background: "#f5f5f3", color: "#1a1a1a", outline: "none" }} />
          </div>
          <div>
            <label style={{ fontSize: 12, color: "#666660", display: "block", marginBottom: 6 }}>Password</label>
            <div style={{ position: "relative" }}>
              <input type={showPassword ? "text" : "password"} value={password} onChange={e => setPassword(e.target.value)} placeholder="Enter your password"
                style={{ width: "100%", fontSize: 14, padding: "10px 40px 10px 12px", borderRadius: 9, fontFamily: "inherit", border: `0.5px solid ${error ? "#f09595" : "#cccccc"}`, background: "#f5f5f3", color: "#1a1a1a", outline: "none" }} />
              <button type="button" onClick={() => setShowPassword(s => !s)} style={{ position: "absolute", right: 10, top: "50%", transform: "translateY(-50%)", background: "none", border: "none", cursor: "pointer", color: "#666660", fontSize: 16 }}>
                <i className={showPassword ? "ti ti-eye-off" : "ti ti-eye"} />
              </button>
            </div>
          </div>
          {(waking || (loading && serverSlow)) && !error && (
            <div className="banner-in" role="status" style={{ fontSize: 12, color: "#633806", background: "#FAEEDA", padding: "8px 12px", borderRadius: 8, border: "0.5px solid #E8C98A" }}>
              <i className="ti ti-clock" style={{ fontSize: 13, marginRight: 5 }} />
              The server is responding slowly — this can take up to a minute. {loading ? "Please keep this page open." : "You can sign in now; it will just take a little longer."}
            </div>
          )}
          {error && (
            <div className="banner-in" style={{ fontSize: 12, color: "#C0392B", background: "#FCEBEB", padding: "8px 12px", borderRadius: 8, border: "0.5px solid #f09595" }}>
              <i className="ti ti-alert-circle" style={{ fontSize: 13, marginRight: 5 }} />{error}
            </div>
          )}
          <button type="submit" disabled={loading || !username || !password}
            style={{ marginTop: 4, fontSize: 14, fontWeight: 500, padding: "11px 0", borderRadius: 9, border: "none", cursor: loading ? "wait" : "pointer", background: loading || !username || !password ? "#cccccc" : "#C0392B", color: loading || !username || !password ? "#666660" : "#ffffff", fontFamily: "inherit" }}>
            {loading ? (serverSlow ? "Signing in… server is slow" : "Signing in...") : "Sign in"}
          </button>
        </form>
      </div>
    </div>
  );
}

function landingPage(user) {
  if (user?.role === "operations") return "vendortoday";
  if (user?.role !== "sales") return "dashboard";
  return Array.isArray(user.manages) && user.manages.length ? "dashboard" : "sales";
}

// Where a signed-in person starts: the page, order, vendor or lead in the address, if there is
// one their role can open, otherwise their usual first page.
function startRoute(user) {
  const asked = parseHref(window.location.hash);
  return asked && canOpenPage(user?.role, asked.page) ? asked : { page: landingPage(user), id: null };
}

export default function App() {
  const [start] = useState(() => startRoute(api.getStoredUser()));
  // Operations land on the vendors to call today. Salespeople land on their commission meter; everyone else, and a salesperson who manages a
  // store, on the dashboard (Home), where the "My stores" panel is.
  const [page, setPage] = useState(start.page);
  const [reportChannel, setReportChannel] = useState("all");
  const [selectedOrderId, setSelectedOrderId] = useState(start.page === "orders" ? start.id : null);
  const [prefillOrder, setPrefillOrder] = useState(null);
  const [selectedVendorId, setSelectedVendorId] = useState(start.page === "vendors" ? start.id : null);
  const [selectedLeadId, setSelectedLeadId] = useState(start.page === "pipeline" ? start.id : null);
  const [currentUser, setCurrentUser] = useState(() => api.getStoredUser());

  // Data state
  // allOrders is NOT a source of truth. It is what the screen shows: the last
  // server-confirmed copy of every order, plus any change that is currently being
  // saved. The save queue (orderSync.js) owns it — if a save fails, the change is
  // taken back off the screen and held for Retry/Discard instead of being shown as
  // saved.
  const [allOrders, setAllOrders] = useState([]);
  const [saveStatus, setSaveStatus] = useState({ saving: 0, retrying: false, held: 0, heldOrderIds: [], heldLabels: [], error: null });
  const [serverSlow, setServerSlow] = useState(false);
  const [sessionExpired, setSessionExpired] = useState(false);
  const [toast, setToast] = useState(null);
  const [lastLoaded, setLastLoaded] = useState(null);
  const [refreshing, setRefreshing] = useState(false);
  const [savedFlash, setSavedFlash] = useState(false);
  const [allVendors, setAllVendors] = useState([]);
  const [allServiceJobs, setAllServiceJobs] = useState([]);
  const [allReplacements, setAllReplacements] = useState([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);

  const queueRef = useRef(null);
  if (!queueRef.current) {
    queueRef.current = new OrderSaveQueue({
      send: async (urlId, payload) => {
        try {
          return await api.updateOrder(urlId, payload);
        } catch (e) {
          if (e && e.auth) setSessionExpired(true);
          throw e;
        }
      },
      onChange: ({ orders, status }) => { setAllOrders(orders); setSaveStatus(status); },
    });
  }
  const queue = queueRef.current;
  const creatingRef = useRef(new Set());

  // ── BACKGROUND REFRESH (see refreshData) ───────────────────
  // dataVersion is bumped by every local write that touches orders. A refresh that
  // was fetched before such a write is thrown away rather than applied, so a slow
  // response can never overwrite something that was just saved or created.
  const dataVersion = useRef(0);
  const refreshingRef = useRef(false);
  const lastRefreshAt = useRef(0);
  const sessionExpiredRef = useRef(false);
  sessionExpiredRef.current = sessionExpired;
  // True while the very first load is running. A background refresh must never start then:
  // it would fire a SECOND full set of requests at a server that is already busy answering the first.
  const loadingRef = useRef(false);
  loadingRef.current = loading;
  const [slowLoad, setSlowLoad] = useState(false);

  // "Server is waking up" signal from api.js
  useEffect(() => api.onServerSlow(setServerSlow), []);

  // Red count on Leads: follow-up reminders waiting (quotes to chase, lost leads worth a call).
  // Fetched on login, on every page change, every 5 minutes, and whenever a reminder is answered.
  const [nudgeCount, setNudgeCount] = useState(0);
  const nudgeRole = currentUser?.role;
  useEffect(() => {
    if (nudgeRole !== "admin" && nudgeRole !== "sales") { setNudgeCount(0); return; }
    let live = true;
    const load = () => api.fetchNudges().then(r => { if (live) setNudgeCount(Number(r && r.count) || 0); }).catch(() => {});
    load();
    const t = setInterval(load, 5 * 60 * 1000);
    window.addEventListener("oms:nudges-changed", load);
    return () => { live = false; clearInterval(t); window.removeEventListener("oms:nudges-changed", load); };
  }, [nudgeRole, page]);

  // Brief "All changes saved" confirmation after pending saves finish
  const prevSaving = useRef(0);
  useEffect(() => {
    if (prevSaving.current > 0 && saveStatus.saving === 0 && saveStatus.held === 0) {
      setSavedFlash(true);
      const t = setTimeout(() => setSavedFlash(false), 2500);
      prevSaving.current = saveStatus.saving;
      return () => clearTimeout(t);
    }
    prevSaving.current = saveStatus.saving;
  }, [saveStatus.saving, saveStatus.held]);

  // Warn before closing the tab while something is unsaved
  useEffect(() => {
    if (saveStatus.saving === 0 && saveStatus.held === 0) return;
    const warn = e => { e.preventDefault(); e.returnValue = ""; };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [saveStatus.saving, saveStatus.held]);

  function showToast(message) {
    setToast(message);
    setTimeout(() => setToast(t => (t === message ? null : t)), 7000);
  }

  // Load all data when user logs in
  useEffect(() => {
    if (!currentUser) return;
    loadAllData();
  }, [currentUser]);

  async function loadAllData() {
    loadingRef.current = true;
    lastRefreshAt.current = Date.now();
    setLoading(true);
    setError(null);
    try {
      const [orders, vendors, jobs, replacements] = await Promise.all([
        api.fetchAllOrders(), // fetch all including archived for Past Orders page
        api.fetchVendors(),
        api.fetchServiceJobs(),
        api.fetchReplacements(),
      ]);
      queue.setServerOrders(orders);
      setAllVendors(vendors);
      setAllServiceJobs(jobs);
      setAllReplacements(replacements);
      lastRefreshAt.current = Date.now();
      setLastLoaded(Date.now());
    } catch (err) {
      if (err && err.auth) setSessionExpired(true);
      else setError("Failed to load data: " + ((err && err.message) || "unknown error") + " Please retry.");
      console.error(err);
    } finally {
      setLoading(false);
    }
  }

  // If the first load is still running after 20 seconds, say so instead of showing a silent skeleton forever.
  useEffect(() => {
    if (!(loading && allOrders.length === 0)) { setSlowLoad(false); return; }
    const t = setTimeout(() => setSlowLoad(true), 20000);
    return () => clearTimeout(t);
  }, [loading, allOrders.length]);

  // Set AUTO_REFRESH to false to turn off the refresh-on-return-to-tab behaviour
  // (the manual refresh button keeps working).
  const AUTO_REFRESH = true;
  const AUTO_REFRESH_MIN_GAP_MS = 5 * 60 * 1000; // at most one automatic refresh every 5 minutes per tab

  // Quietly re-reads everything from the server. It only applies the result when it is
  // certain nothing local could be overwritten: no save in flight or held, no order
  // being created, and no local write since the fetch began. Orders that did not
  // change keep their exact object identity so open screens are not disturbed.
  async function refreshData({ manual = false } = {}) {
    if (refreshingRef.current || loadingRef.current || !currentUser || sessionExpiredRef.current) return;
    if (queue.jobs.length > 0 || creatingRef.current.size > 0) return;
    const startVersion = dataVersion.current;
    refreshingRef.current = true;
    lastRefreshAt.current = Date.now();
    setRefreshing(true);
    try {
      const [orders, vendors, jobs, replacements] = await Promise.all([
        api.fetchAllOrders(), api.fetchVendors(), api.fetchServiceJobs(), api.fetchReplacements(),
      ]);
      if (dataVersion.current !== startVersion || queue.jobs.length > 0 || creatingRef.current.size > 0) return; // stale: discard
      const prev = queue.server;
      let anyChanged = false;
      const merged = orders.map(o => {
        const p = prev.get(o._id);
        if (p && JSON.stringify(p) === JSON.stringify(o)) return p;
        anyChanged = true;
        return o;
      });
      const sameSequence = orders.length === queue.sequence.length && orders.every((o, i) => queue.sequence[i] === o._id);
      if (anyChanged || !sameSequence) queue.setServerOrders(merged);
      const keepIfSame = next => prevState => (JSON.stringify(prevState) === JSON.stringify(next) ? prevState : next);
      setAllVendors(keepIfSame(vendors));
      setAllServiceJobs(keepIfSame(jobs));
      setAllReplacements(keepIfSame(replacements));
      setLastLoaded(Date.now());
      setError(null);
    } catch (err) {
      if (err && err.auth) setSessionExpired(true);
      else if (manual) showToast("Couldn't refresh: " + ((err && err.message) || "unknown error"));
      // automatic refresh failures stay silent — the data on screen is still valid
    } finally {
      refreshingRef.current = false;
      setRefreshing(false);
    }
  }

  useEffect(() => {
    if (!currentUser || !AUTO_REFRESH) return;
    const onReturn = () => {
      if (document.visibilityState !== "visible") return;
      if (Date.now() - lastRefreshAt.current < AUTO_REFRESH_MIN_GAP_MS) return;
      refreshData();
    };
    document.addEventListener("visibilitychange", onReturn);
    window.addEventListener("focus", onReturn);
    return () => {
      document.removeEventListener("visibilitychange", onReturn);
      window.removeEventListener("focus", onReturn);
    };
  }, [currentUser]);

  const role = currentUser?.role || "admin";
  const canSeeVendorPages = role === "admin" || role === "operations";

  const undecided = useMemo(() => (canSeeVendorPages ? undecidedProblems(allOrders) : 0), [canSeeVendorPages, allOrders]);

  // Own orders whose customer should hear that the date is at risk (red count on Home, panel on Home and Targets).
  const toTell = useMemo(() => (role === "admin" || role === "sales" ? customersToTell(allOrders, currentUser?.name) : []), [role, allOrders, currentUser?.name]);

  // Where Back on an order goes: the page the order was opened from (Home, Business, a vendor…),
  // which still has its filters (see sticky.js). Opened from the Orders list itself -> the list.
  const [returnTo, setReturnTo] = useState(() => window.history.state?.returnTo || null);

  function navigate(p, orderId = null, vendorId = null) {
    setReturnTo(orderId && page !== "orders" ? page : null);
    setPage(p);
    const match = orderId && allOrders.find(o => o.id === orderId || o._id === orderId);
    setSelectedOrderId(match ? match._id : orderId);
    setSelectedLeadId(null);
    if (vendorId) setSelectedVendorId(vendorId);
  }

  // Open Leads with filters already applied, e.g. { view: "table", stage: "Negotiation" }.
  function openLeads(filters) {
    openWith("leads", filters);
    navigate("pipeline");
  }
  // Open one deal in Leads (from a list of deals behind a figure).
  function openDeal(dealId) {
    navigate("pipeline");
    setSelectedLeadId(dealId);
  }
  function backFromOrder() {
    setSelectedOrderId(null);
    if (returnTo) { setPage(returnTo); setReturnTo(null); }
  }

  const selectedOrder = allOrders.find(o => o._id === selectedOrderId || o.id === selectedOrderId);

  // ── THE ADDRESS BAR (see links.jsx) ────────────────────────
  // The screen decides the address: moving to another page, order, vendor or lead adds a step to
  // the browser's history. Back / Forward go the other way: the address decides the screen.
  const replaceStep = useRef(true); // the next address change corrects this step instead of adding one
  const openId = { orders: selectedOrderId, vendors: selectedVendorId, pipeline: selectedLeadId }[page] || null;

  function showRoute({ page: p, id }) {
    replaceStep.current = true;
    setReturnTo(window.history.state?.returnTo || null);
    setPage(p);
    setSelectedOrderId(p === "orders" ? id : null);
    setSelectedVendorId(p === "vendors" ? id : null);
    setSelectedLeadId(p === "pipeline" ? id : null);
  }

  useEffect(() => {
    if (!currentUser) return;
    const to = hrefOf({ page, id: openId });
    if (to !== window.location.hash) {
      window.history[replaceStep.current ? "replaceState" : "pushState"]({ returnTo }, "", to);
    }
    replaceStep.current = false;
  }, [currentUser, page, openId]);

  useEffect(() => {
    if (!currentUser) return;
    const onStep = () => showRoute(startRoute(currentUser));
    window.addEventListener("popstate", onStep);
    return () => window.removeEventListener("popstate", onStep);
  }, [currentUser]);

  // An address may hold the order ID people know (BL-951). Switch to the internal id once the
  // orders are in, so the order stays open even if its ID is then changed.
  const realOrderId = selectedOrder?._id;
  useEffect(() => {
    if (!realOrderId || realOrderId === selectedOrderId) return;
    replaceStep.current = true;
    setSelectedOrderId(realOrderId);
  }, [realOrderId, selectedOrderId]);

  // Name the browser tab after what it shows, so several open tabs can be told apart.
  const openVendor = page === "vendors" && selectedVendorId && allVendors.find(v => String(v.id) === String(selectedVendorId));
  const tabName = !currentUser ? null : page === "orders" && selectedOrder ? selectedOrder.id : openVendor ? openVendor.name : pageLabel(page);
  useEffect(() => { document.title = tabName ? `${tabName} · Induscraft OMS` : "Induscraft OMS"; }, [tabName]);

  // ── ORDER EDITS ────────────────────────────────────────────
  // `arg` is either a full updated order object (what most call sites build), or a
  // function (currentOrder) => updatedOrder. The function form is used for things that
  // finish later (photo uploads) so they always build from the LATEST order rather
  // than a snapshot taken minutes ago. The optional `_editLogField` on the result is
  // the short label recorded in the order's edit history ("Address", "Stage advanced"…).
  //
  // Returns { accepted, saved }. `accepted` is false only when this order already has
  // an unsaved change waiting on Retry/Discard — the edit is refused (and nothing is
  // silently dropped). `saved` resolves true/false when the save finishes.
  function handleUpdateOrder(arg, forKey) {
    dataVersion.current++;
    const key = (typeof arg !== "function" && arg && arg._id) || forKey;
    const base = key ? queue.display(key) : undefined;
    if (!base) return { accepted: false, saved: Promise.resolve(false) };
    const next = typeof arg === "function" ? arg(base) : arg;
    const result = queue.enqueue(key, computePatch(base, next));
    if (result.blocked) {
      showToast("This order has a change that hasn't been saved. Press Retry or Discard in the red bar at the top before making more changes.");
    }
    return result;
  }

  async function handleDeleteOrder(orderId) {
    dataVersion.current++;
    const order = allOrders.find(o => o.id === orderId || o._id === orderId);
    try {
      await api.deleteOrder(order ? order.id : orderId);
      if (order) queue.removeOrder(order._id);
      setSelectedOrderId(null);
      navigate("orders", null);
    } catch (err) {
      console.error("Delete order error:", err);
      throw err; // let the caller show an error to the user
    }
  }

  // Creating an order either succeeds on the server or throws — it is never added
  // "locally" as a pretend success. The form stays open (with the user's data) on error.
  async function handleNewOrder(newOrder) {
    dataVersion.current++;
    // The server gives the order its ID. A second press while the first request is still out is
    // refused here; a retry after a lost reply carries the same clientRef, and the server answers
    // it with the order it already created (no duplicate, no second number used up).
    const key = newOrder.clientRef || "new-order";
    if (creatingRef.current.has(key)) {
      throw new Error("This order is already being created — please wait a moment.");
    }
    creatingRef.current.add(key);
    try {
      const saved = await api.createOrder(newOrder);
      if (!saved || !saved._id) throw new Error("The server did not confirm the new order. Please try again.");
      dataVersion.current++;
      queue.upsertServer(saved, { prepend: true });
      navigate("orders", saved._id);
      return saved;
    } finally {
      creatingRef.current.delete(key);
    }
  }

  async function handleUpdateVendor(id, data) {
    try {
      const saved = await api.updateVendor(id, data);
      setAllVendors(prev => prev.map(v => (v.id === saved.id ? saved : v)));
      return saved;
    } catch (err) {
      showToast(`The vendor's details were NOT saved: ${(err && err.message) || "unknown error"}. Please try again.`);
      return null;
    }
  }

  // Vendors: the vendor only appears once the server has saved it. (It used to be added
  // locally on failure with a made-up id; assigning that vendor to an order then made
  // the order itself unsaveable.)
  async function handleAddVendor(vendor) {
    try {
      const { id, orders, onTimeRate, flags, totalBilled, ...toSave } = vendor; // drop UI-only placeholder fields
      const saved = await api.createVendor(toSave);
      setAllVendors(prev => [...prev, saved]);
      return saved;
    } catch (err) {
      showToast(`Vendor "${vendor.name}" was NOT saved: ${(err && err.message) || "unknown error"}. Please add it again.`);
      return null;
    }
  }

  async function handleAddVendors(vendors) {
    try {
      const cleaned = vendors.map(({ id, orders, onTimeRate, flags, totalBilled, ...rest }) => rest);
      const saved = await api.importVendors(cleaned);
      setAllVendors(prev => [...prev, ...saved]);
      return saved;
    } catch (err) {
      showToast(`Vendor import was NOT saved: ${(err && err.message) || "unknown error"}. Please try the import again.`);
      return null;
    }
  }

  async function handleLogout() {
    if ((saveStatus.saving > 0 || saveStatus.held > 0) &&
        !(await confirmAsync({
          title: "Sign out with unsaved changes?",
          message: "You have changes that have not been saved. They will be lost if you sign out.",
          confirmLabel: "Sign out anyway", danger: true,
        }))) {
      return;
    }
    api.logout();
    clearSticky();
    // After an expired session the address stays, so signing in again returns to the same place.
    if (!sessionExpired) window.history.replaceState(null, "", window.location.pathname + window.location.search);
    setCurrentUser(null);
    setSessionExpired(false);
    queue.reset();
    setAllVendors([]);
    setAllServiceJobs([]);
    setAllReplacements([]);
    setPage("dashboard");
    setSelectedOrderId(null);
    setSelectedVendorId(null);
    setSelectedLeadId(null);
  }

  // First load only: nothing to show yet, so show placeholders instead of an empty table
  const showSkeleton = loading && allOrders.length === 0 && !error &&
    (page === "dashboard" || page === "orders" || page === "pastorders");

  return (
    <div style={{ minHeight: "100vh", background: "var(--color-background-tertiary)", fontFamily: "'DM Sans', sans-serif" }}>
      <ConfirmHost />
      {!currentUser ? (
        <LoginScreen onLogin={user => { setCurrentUser(user); showRoute(startRoute(user)); }} serverSlow={serverSlow} />
      ) : (
        <>
          <nav className="app-nav" style={{ display: "flex", alignItems: "center", justifyContent: "space-between", padding: "0 24px", height: 52, borderBottom: "0.5px solid var(--color-border-tertiary)", background: "var(--color-background-primary)", position: "sticky", top: 0, zIndex: 100 }}>
            <div className="app-nav-left" style={{ display: "flex", alignItems: "center", gap: 24 }}>
              <div className="app-nav-brand" style={{ fontSize: 15, fontWeight: 600, color: "var(--color-text-primary)", letterSpacing: "-0.3px" }}>
                <span style={{ color: "#C0392B", fontWeight: 600 }}>Induscraft</span> <span style={{ color: "var(--color-text-secondary)", fontWeight: 400, fontSize: 13 }}>OMS</span>
              </div>
              <NavMenu role={role} page={page} onNavigate={p => { if (p === "dailyreport") setReportChannel("all"); if (p === "vendors") setSelectedVendorId(null); navigate(p); }} badges={{ pipeline: nudgeCount, vendorproblems: undecided, dashboard: toTell.length }} />
            </div>
            <div className="app-nav-right" style={{ display: "flex", alignItems: "center", gap: 10 }}>
              {loading && <div style={{ fontSize: 11, color: "var(--color-text-secondary)" }}>Loading...</div>}
              {!loading && lastLoaded && <UpdatedAgo at={lastLoaded} />}
              {!loading && (
                <button onClick={() => refreshData({ manual: true })}
                  disabled={refreshing || saveStatus.saving > 0 || saveStatus.held > 0}
                  title={saveStatus.saving > 0 || saveStatus.held > 0 ? "Finish or discard unsaved changes before refreshing" : "Refresh data"}
                  aria-label="Refresh data"
                  style={{ width: 32, height: 32, borderRadius: "50%", border: "0.5px solid var(--color-border-secondary)", background: "var(--color-background-secondary)", color: "var(--color-text-secondary)", cursor: "pointer", display: "flex", alignItems: "center", justifyContent: "center", fontSize: 15, fontFamily: "inherit" }}>
                  <i className={refreshing ? "ti ti-refresh spin" : "ti ti-refresh"} />
                </button>
              )}

              <WhatsNew role={role} userId={currentUser.id || currentUser._id} />

              <div className="app-nav-role" style={{ fontSize: 12, padding: "5px 10px", borderRadius: 8, border: "0.5px solid var(--color-border-secondary)", background: "var(--color-background-secondary)", color: "var(--color-text-secondary)", display: "flex", alignItems: "center", gap: 5 }}>
                <i className="ti ti-shield" style={{ fontSize: 13 }} />{ROLES[role]?.label || "Admin"}
              </div>
              <div className="app-nav-me" style={{ width: 32, height: 32, borderRadius: "50%", background: "var(--color-background-info)", display: "flex", alignItems: "center", justifyContent: "center", fontSize: 11, fontWeight: 600, color: "var(--color-text-info)" }}>
                {currentUser.initials}
              </div>
              <button onClick={handleLogout} title="Sign out" style={{ width: 32, height: 32, borderRadius: "50%", border: "0.5px solid var(--color-border-secondary)", background: "var(--color-background-secondary)", color: "var(--color-text-secondary)", cursor: "pointer", display: "flex", alignItems: "center", justifyContent: "center", fontSize: 15, fontFamily: "inherit" }}>
                <i className="ti ti-logout" />
              </button>
            </div>
          </nav>

          {error && (
            <div className="banner-in" style={{ background: "#FCEBEB", borderBottom: "0.5px solid #F09595", padding: "10px 24px", fontSize: 13, color: "#791F1F", display: "flex", justifyContent: "space-between", alignItems: "center" }}>
              {error}
              <button onClick={loadAllData} style={{ fontSize: 12, padding: "4px 12px", borderRadius: 7, border: "0.5px solid #F09595", background: "white", color: "#791F1F", cursor: "pointer", fontFamily: "inherit" }}>Retry</button>
            </div>
          )}

          {/* ── SAVE / CONNECTION STATUS ───────────────────────────────
              Everything here exists so that "did it save?" always has an honest,
              visible answer. */}
          <div style={{ position: "sticky", top: 52, zIndex: 90 }}>
            {sessionExpired && (
              <div className="banner-in" style={{ background: "#FCEBEB", borderBottom: "0.5px solid #F09595", padding: "10px 24px", fontSize: 13, color: "#791F1F", display: "flex", justifyContent: "space-between", alignItems: "center", gap: 12 }}>
                <span><strong>Your session has expired.</strong> Sign in again to keep working.{(saveStatus.saving > 0 || saveStatus.held > 0) ? " Changes that were not saved will be lost." : ""}</span>
                <button onClick={handleLogout} style={{ fontSize: 12, padding: "4px 12px", borderRadius: 7, border: "0.5px solid #F09595", background: "white", color: "#791F1F", cursor: "pointer", fontFamily: "inherit" }}>Sign in again</button>
              </div>
            )}
            {saveStatus.held > 0 && (
              <div className="banner-in" style={{ background: "#FCEBEB", borderBottom: "0.5px solid #F09595", padding: "10px 24px", fontSize: 13, color: "#791F1F", display: "flex", justifyContent: "space-between", alignItems: "center", gap: 12 }}>
                <span>
                  <strong>{saveStatus.held} change{saveStatus.held > 1 ? "s" : ""} NOT saved</strong>
                  {saveStatus.heldOrderIds.length > 0 ? ` on ${saveStatus.heldOrderIds.join(", ")}` : ""}
                  {saveStatus.heldLabels.length > 0 ? ` (${saveStatus.heldLabels.join(", ")})` : ""}
                  {saveStatus.error ? ` — ${saveStatus.error}` : ""}
                </span>
                <span style={{ display: "flex", gap: 8, flexShrink: 0 }}>
                  <button onClick={() => queue.retryHeld()} style={{ fontSize: 12, padding: "4px 12px", borderRadius: 7, border: "0.5px solid #F09595", background: "white", color: "#791F1F", cursor: "pointer", fontFamily: "inherit", fontWeight: 600 }}>Retry</button>
                  <button onClick={async () => { if (await confirmAsync({ title: "Discard unsaved changes?", message: "What you typed will be lost.", confirmLabel: "Discard", danger: true })) queue.discardHeld(); }} style={{ fontSize: 12, padding: "4px 12px", borderRadius: 7, border: "0.5px solid #F09595", background: "transparent", color: "#791F1F", cursor: "pointer", fontFamily: "inherit" }}>Discard</button>
                </span>
              </div>
            )}
            {saveStatus.held === 0 && saveStatus.retrying && (
              <div style={{ background: "#FAEEDA", borderBottom: "0.5px solid #E8C98A", padding: "8px 24px", fontSize: 12, color: "#633806" }}>
                Connection problem — still trying to save. Please keep this page open.
              </div>
            )}
            {saveStatus.held === 0 && !saveStatus.retrying && serverSlow && (
              <div style={{ background: "#FAEEDA", borderBottom: "0.5px solid #E8C98A", padding: "8px 24px", fontSize: 12, color: "#633806" }}>
                The server is responding slowly — this can take up to a minute. Please keep this page open and don't click again.
              </div>
            )}
            {saveStatus.held === 0 && !saveStatus.retrying && !serverSlow && saveStatus.saving > 0 && (
              <div style={{ background: "var(--color-background-info)", borderBottom: "0.5px solid var(--color-border-tertiary)", padding: "6px 24px", fontSize: 12, color: "var(--color-text-info)" }}>
                Saving…
              </div>
            )}
            {saveStatus.held === 0 && saveStatus.saving === 0 && savedFlash && (
              <div className="banner-in" style={{ background: "#EAF3DE", borderBottom: "0.5px solid #C0DD97", padding: "6px 24px", fontSize: 12, color: "#27500A" }}>
                ✓ All changes saved
              </div>
            )}
            {toast && (
              <div className="banner-in" style={{ background: "#FCEBEB", borderBottom: "0.5px solid #F09595", padding: "8px 24px", fontSize: 12, color: "#791F1F", display: "flex", justifyContent: "space-between", alignItems: "center", gap: 12 }}>
                <span>{toast}</span>
                <button onClick={() => setToast(null)} style={{ fontSize: 12, padding: "2px 10px", borderRadius: 7, border: "0.5px solid #F09595", background: "white", color: "#791F1F", cursor: "pointer", fontFamily: "inherit" }}>Dismiss</button>
              </div>
            )}
          </div>

          <main className="app-main" style={{ padding: "20px 24px" }}>
            {showSkeleton ? (
              <>
                {slowLoad && (
                  <div className="banner-in" role="status" style={{ background: "#FAEEDA", border: "0.5px solid #E8C98A", borderRadius: 10, padding: "12px 14px", marginBottom: 16, fontSize: 13, color: "#633806", display: "flex", justifyContent: "space-between", alignItems: "center", gap: 12, flexWrap: "wrap" }}>
                    <span><strong>This is taking longer than usual.</strong> The server may be busy. Please keep this page open and avoid opening more tabs. If nothing appears within a minute or two, reload the page.</span>
                    <button onClick={() => window.location.reload()} style={{ fontSize: 12, padding: "6px 12px", borderRadius: 8, border: "0.5px solid #C9A25B", background: "#fff", color: "#633806", cursor: "pointer", fontFamily: "inherit" }}>Reload page</button>
                  </div>
                )}
                <PageSkeleton />
              </>
            ) : (
            <div key={page + (selectedOrderId ? `:${realOrderId || selectedOrderId}` : "")} className="page-fade">
            {(page === "dashboard" || page === "sales") && toTell.length > 0 && (
              <DeliveryAlerts rows={toTell} by={currentUser?.name || ""} onUpdateOrder={handleUpdateOrder} onOrderClick={id => navigate("orders", id)} />
            )}
            {page === "dashboard" && <Dashboard orders={allOrders} role={role} onOrderClick={(id) => navigate("orders", id)}
              onOpenDeal={openDeal} onOpenReport={ch => { setReportChannel(ch || "all"); navigate("dailyreport"); }} />}
            {page === "orders" && !selectedOrderId && (
              <OrdersList orders={allOrders} vendors={allVendors} role={role}
                onOrderClick={(id) => navigate("orders", id)}
                onNewOrder={handleNewOrder} prefill={prefillOrder} onPrefillUsed={() => setPrefillOrder(null)} currentUser={currentUser} />
            )}
            {page === "orders" && selectedOrderId && !selectedOrder && !loading && lastLoaded && (
              <div style={{ padding: "40px 0", textAlign: "center", fontSize: 13, color: "var(--color-text-secondary)" }}>
                This order isn't in your list. It may have been deleted, or it belongs to a store you don't have access to.
                <div style={{ marginTop: 12 }}><button onClick={backFromOrder} style={{ fontSize: 13, padding: "6px 14px", borderRadius: 8, border: "0.5px solid var(--color-border-tertiary)", background: "var(--color-background-primary)", color: "var(--color-text-primary)", cursor: "pointer", fontFamily: "inherit" }}>Back</button></div>
              </div>
            )}
            {page === "orders" && selectedOrderId && selectedOrder && (
              <OrderDetail order={selectedOrder} role={role} vendors={allVendors} orders={allOrders}
                onBack={backFromOrder}
                onUpdate={arg => handleUpdateOrder(arg, selectedOrder._id)}
                onDelete={handleDeleteOrder}
                onVendorClick={(vid) => navigate("vendors", null, vid)}
                onVendorCreated={v => setAllVendors(prev => [...prev, v])}
                onServerOrder={saved => { dataVersion.current++; queue.upsertServer(saved); }}
                currentUser={currentUser} />
            )}
            {page === "vendortoday" && canSeeVendorPages && (
              <VendorToday orders={allOrders} vendors={allVendors} role={role} currentUser={currentUser} undecided={undecided}
                onUpdateOrder={handleUpdateOrder} onUpdateVendor={handleUpdateVendor}
                onOpenProblems={() => { openWith("vendorproblems", { list: "decide" }); navigate("vendorproblems"); }}
                onOrderClick={(id) => navigate("orders", id)}
                onVendorClick={(vid) => navigate("vendors", null, vid)} />
            )}
            {page === "vendorproblems" && canSeeVendorPages && (
              <VendorProblems orders={allOrders} vendors={allVendors} role={role} currentUser={currentUser}
                onUpdateOrder={handleUpdateOrder} onUpdateVendor={handleUpdateVendor}
                onOrderClick={(id) => navigate("orders", id)} />
            )}
            {page === "vendororders" && canSeeVendorPages && (
              <VendorOrders orders={allOrders} vendors={allVendors} role={role} onUpdateVendor={handleUpdateVendor}
                onOrderClick={(id) => navigate("orders", id)}
                onVendorClick={(vid) => navigate("vendors", null, vid)} />
            )}
            {page === "vendors" && canSeeVendorPages && (
              <VendorDirectory vendors={allVendors} orders={allOrders}
                selectedVendorId={selectedVendorId}
                onVendorSelect={setSelectedVendorId}
                onOrderClick={(id) => navigate("orders", id)}
                role={role}
                onAddVendor={handleAddVendor}
                onAddVendors={handleAddVendors}
                onUpdateVendor={handleUpdateVendor} />
            )}
            {page === "aftersales" && (
              <AfterSales serviceJobs={allServiceJobs} replacements={allReplacements}
                orders={allOrders} role={role}
                onOrderClick={(id) => navigate("orders", id)} />
            )}
            {page === "reports" && (REPORTS_ENABLED
              ? <Reports orders={allOrders} role={role} />
              : (
                <div style={{ maxWidth: 420, margin: "80px auto", textAlign: "center" }}>
                  <i className="ti ti-tool" style={{ fontSize: 32, color: "var(--color-text-secondary)" }} />
                  <div style={{ fontSize: 16, fontWeight: 500, color: "var(--color-text-primary)", margin: "12px 0 6px" }}>Reports temporarily unavailable</div>
                  <div style={{ fontSize: 13, color: "var(--color-text-secondary)", marginBottom: 16 }}>We're fixing this section and will bring it back soon.</div>
                  <button onClick={() => navigate("dashboard")} style={{ fontSize: 13, padding: "6px 14px", borderRadius: 8, border: "0.5px solid var(--color-border-tertiary)", background: "var(--color-background-primary)", color: "var(--color-text-primary)", cursor: "pointer", fontFamily: "inherit" }}>Back to Dashboard</button>
                </div>
              ))}
            {page === "pastorders" && <PastOrders orders={allOrders} role={role} onOrderClick={(id) => navigate("orders", id)} onUpdate={arg => handleUpdateOrder(arg)} />}
            {page === "settings" && role === "admin" && <Settings currentUser={currentUser} />}
            {page === "sales" && (role === "admin" || role === "sales") && <MySales role={role} onOpenPipeline={() => navigate("pipeline")} onOpenLeads={openLeads} onOrderClick={id => navigate("orders", id)} />}
            {page === "overview" && role === "admin" && <Overview onOpenPayouts={() => navigate("payouts")} onOpenPipeline={() => navigate("pipeline")} onOpenLeads={openLeads} onOpenDeal={openDeal} onOrderClick={id => navigate("orders", id)} />}
            {page === "dailyreport" && (role === "admin" || role === "sales" || role === "accountant") && <DailyReport key={reportChannel} initialChannel={reportChannel} onOrderClick={id => navigate("orders", id)} />}
            {page === "payouts" && role === "admin" && <Payouts onOrderClick={id => navigate("orders", id)} />}
            {page === "visits" && (role === "admin" || role === "sales") && <Visits role={role} onOpenPipeline={() => navigate("pipeline")} />}
            {page === "quotes" && (role === "admin" || role === "sales") && <Quotes currentUser={currentUser} role={role} onOpenOrder={id => navigate("orders", id)} onCreateOrder={(prefill) => { setPrefillOrder(prefill); navigate("orders", null); }} />}
            {page === "pipeline" && (role === "admin" || role === "sales") && <Pipeline currentUser={currentUser} role={role} leadId={selectedLeadId} onOpenLead={setSelectedLeadId} onOpenSales={() => navigate("sales")} onCreateOrder={(prefill) => { setPrefillOrder(prefill); navigate("orders", null); }} />}
            </div>
            )}
          </main>
        </>
      )}
    </div>
  );
}