// Vendors > Directory: the vendor list, and each vendor's profile (details, orders, problems).
import { useMemo, useRef, useState } from "react";
import { StatCard, SectionTitle } from "./ui";
import { Drill, inr } from "./DetailPanel";
import { Go, orderHref, pageHref, vendorHref } from "./links";
import { useSticky } from "./sticky";
import { isOpenRow, vendorProblems, vendorStats } from "./vendorLogic";
import { CallVendor, MessageVendor, showDate } from "./VendorParts";
import { LANGS, langOf } from "./vendorMessages";
import { PlacedTable } from "./VendorOrders";

const initialsOf = name => name.trim().split(/\s+/).map(w => w[0]).join("").toUpperCase().slice(0, 2);
const COLORS = ["purple", "teal", "coral", "blue"];
const AVATAR = { purple: ["#EEEDFE", "#3C3489"], teal: ["#E1F5EE", "#085041"], coral: ["#FAECE7", "#712B13"], blue: ["#E6F1FB", "#0C447C"] };
const RATING = { Good: ["#EAF3DE", "#27500A"], Average: ["#FAEEDA", "#633806"], Poor: ["#FCEBEB", "#791F1F"], New: ["#F1EFE8", "#444441"] };

// New = nothing finished with both dates yet and no problems, so there is nothing to rate.
function rating(s) {
  if (s.onTimeRate === null && s.problems === 0) return "New";
  const rate = s.onTimeRate === null ? 100 : s.onTimeRate;
  if (rate >= 85 && s.problems <= 3) return "Good";
  if (rate < 70 || s.problems > 8) return "Poor";
  return "Average";
}
const rateText = r => (r === null ? "—" : `${r}%`);

function Initials({ vendor, size = 40 }) {
  const [bg, fg] = AVATAR[vendor.color] || AVATAR.blue;
  return <div className="vn-avatar" style={{ width: size, height: size, background: bg, color: fg }}>{vendor.initials || initialsOf(vendor.name || "?")}</div>;
}
function Rating({ stats }) {
  const r = rating(stats);
  return <span className="vn-pill" style={{ background: RATING[r][0], color: RATING[r][1] }}>{r}</span>;
}

const FIELDS = [["name", "Name *", "Vendor or company name"], ["contact", "Contact person", "Who you speak to"], ["phone", "Phone *", "+91 XXXXX XXXXX"], ["location", "Location", "City"], ["email", "Email", "email@example.com"], ["makes", "What they make", "Beds, dining tables"]];

function VendorForm({ vendor, onSave, onClose }) {
  const [form, setForm] = useState(() => Object.fromEntries([...FIELDS.map(f => f[0]), "notes"].map(k => [k, (vendor && vendor[k]) || ""]).concat([["lang", langOf(vendor)]])));
  const [saving, setSaving] = useState(false);
  const set = (k, v) => setForm(f => ({ ...f, [k]: v }));
  // An older vendor saved without a phone number can still be edited.
  const ok = form.name.trim() && (form.phone.trim() || (vendor && !vendor.phone));
  async function submit(e) {
    e.preventDefault();
    if (!ok || saving) return;
    setSaving(true);
    const data = Object.fromEntries(Object.entries(form).map(([k, v]) => [k, v.trim()]));
    if (!vendor || vendor.name !== data.name) data.initials = initialsOf(data.name);
    const saved = await onSave(data);
    setSaving(false);
    if (saved) onClose();
  }
  return (
    <form className="vn-card" onSubmit={submit}>
      <div className="vn-formtitle">{vendor ? "Edit vendor" : "New vendor"}</div>
      <div className="vn-grid">
        {FIELDS.map(([k, label, ph]) => <label key={k}>{label}<input className="vn-input" value={form[k]} onChange={e => set(k, e.target.value)} placeholder={ph} /></label>)}
        <label>WhatsApp messages in<select className="vn-input" value={form.lang} onChange={e => set("lang", e.target.value)}>{LANGS.map(l => <option key={l.id} value={l.id}>{l.label}</option>)}</select></label>
        <label className="wide">Notes<textarea className="vn-input" rows={2} value={form.notes} onChange={e => set("notes", e.target.value)} /></label>
      </div>
      <div className="vn-formend">
        <button type="button" className="vn-btn" onClick={onClose}>Cancel</button>
        <button type="submit" className="vn-btn primary" disabled={!ok || saving}>{saving ? "Saving…" : "Save vendor"}</button>
      </div>
    </form>
  );
}

function ImportForm({ onImport, onClose }) {
  const [rows, setRows] = useState([]);
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  function read(e) {
    const file = e.target.files[0];
    e.target.value = "";
    setError(""); setRows([]);
    if (!file) return;
    const reader = new FileReader();
    reader.onload = ev => {
      const lines = String(ev.target.result).split("\n").map(l => l.trim()).filter(Boolean);
      if (lines.length < 2) { setError("The file needs a header row and at least one vendor."); return; }
      const heads = lines[0].split(",").map(h => h.trim().toLowerCase().replace(/[^a-z]/g, ""));
      const col = (...words) => heads.findIndex(h => words.some(w => h.includes(w)));
      const at = { name: col("name"), phone: col("phone", "mobile", "contact"), location: col("location", "city", "place"), email: col("mail") };
      if (at.name === -1) { setError("Couldn't find a Name column. Check the column headings."); return; }
      setRows(lines.slice(1).map(line => {
        const cols = line.split(",").map(c => c.trim().replace(/^"|"$/g, ""));
        return Object.fromEntries(Object.entries(at).map(([k, i]) => [k, i >= 0 ? cols[i] || "" : ""]));
      }).filter(r => r.name));
    };
    reader.onerror = () => setError("Couldn't read the file. Save it as CSV and try again.");
    reader.readAsText(file);
  }
  async function save() {
    setSaving(true);
    const saved = await onImport(rows.map((r, i) => ({ ...r, initials: initialsOf(r.name), color: COLORS[i % COLORS.length] })));
    setSaving(false);
    if (saved) onClose();
  }
  return (
    <div className="vn-card">
      <div className="vn-formtitle">Import vendors from CSV</div>
      <div className="vn-sub">Columns: Name, Phone, Location, Email. Save your Excel file as CSV first.</div>
      <input type="file" accept=".csv,.txt" aria-label="CSV file" onChange={read} style={{ margin: "12px 0", fontSize: 12 }} />
      {error && <div className="vn-error" role="alert">{error}</div>}
      {rows.length > 0 && <div className="vn-sub">{rows.length} found: {rows.slice(0, 5).map(r => r.name).join(", ")}{rows.length > 5 && ` and ${rows.length - 5} more`}</div>}
      <div className="vn-formend">
        <button className="vn-btn" onClick={onClose}>Cancel</button>
        <button className="vn-btn primary" disabled={!rows.length || saving} onClick={save}>{saving ? "Importing…" : `Import ${rows.length || ""} vendors`}</button>
      </div>
    </div>
  );
}

const HISTORY = {
  all: { label: "All", match: () => true },
  open: { label: "Being made", match: isOpenRow },
  rated: { label: "Finished with dates", match: r => r.status.key === "doneOnTime" || r.status.key === "doneLate" },
  late: { label: "Late", match: r => r.status.key === "doneLate" || (isOpenRow(r) && r.status.key === "late") },
  moved: { label: "Date moved", match: r => (r.item.dateMoves || []).length > 0 },
};

function Profile({ vendor, orders, role, onBack, onOrderClick, onSave }) {
  const [editing, setEditing] = useState(false);
  const [filter, setFilter] = useSticky("vendors", "historyFilter", "all");
  const tableRef = useRef(null), problemsRef = useRef(null);
  const s = useMemo(() => vendorStats(orders, vendor.id), [orders, vendor.id]);
  const problems = useMemo(() => vendorProblems(orders, vendor.id), [orders, vendor.id]);
  const showCost = role === "admin";
  const goTo = ref => setTimeout(() => ref.current && ref.current.scrollIntoView({ behavior: "smooth", block: "start" }), 0);
  const show = f => { setFilter(f); goTo(tableRef); };
  const current = HISTORY[filter] || HISTORY.all;
  const rows = s.rows.filter(current.match);
  const facts = [vendor.contact, vendor.phone, vendor.location, vendor.email].filter(Boolean);
  return (
    <div>
      <Go className="vn-link vn-back" to={pageHref("vendors")} onGo={onBack}><i className="ti ti-arrow-left" aria-hidden="true" /> All vendors</Go>
      {editing ? <VendorForm vendor={vendor} onSave={data => onSave(vendor.id, data)} onClose={() => setEditing(false)} /> : (
        <div className="vn-card vn-profile">
          <Initials vendor={vendor} size={48} />
          <div className="vn-main">
            <h1>{vendor.name} <Rating stats={s} /></h1>
            <div className="vn-sub">{facts.join(" · ") || "No contact details yet"}</div>
            {vendor.makes && <div className="vn-sub">Makes: {vendor.makes}</div>}
            {vendor.notes && <div className="vn-sub" style={{ whiteSpace: "pre-wrap" }}>{vendor.notes}</div>}
          </div>
          <div className="vn-actions">
            <CallVendor vendor={vendor} />
            <MessageVendor vendor={vendor} rows={s.rows.filter(isOpenRow)} label="Ask for status" onSaveLang={onSave} />
            <button className="vn-btn" onClick={() => setEditing(true)}><i className="ti ti-edit" aria-hidden="true" /> Edit</button>
          </div>
        </div>
      )}
      <div className="vn-stats">
        <Drill block onClick={() => show("open")} label="Show items being made"><StatCard label="Being made" value={s.open} sub={s.lateNow ? `${s.lateNow} late` : "None late"} valueColor={s.lateNow ? "#791F1F" : undefined} /></Drill>
        <Drill block onClick={() => show("rated")} label="Show finished items, on time and late"><StatCard label="On-time rate" value={rateText(s.onTimeRate)} sub={s.onTimeRate === null ? "Nothing to rate yet" : `${s.onTime} of ${s.onTime + s.late} finished on time`} /></Drill>
        <Drill block onClick={() => show("moved")} label="Show items whose date was moved"><StatCard label="Dates moved" value={s.dateMoves} /></Drill>
        <Drill block onClick={() => goTo(problemsRef)} label="Show problems"><StatCard label="Problems" value={s.problems} sub={[s.openProblems > 0 && `${s.openProblems} open`, showCost && s.faultCost > 0 && `${inr(s.faultCost)} repairs and deductions`].filter(Boolean).join(" · ") || undefined} /></Drill>
        <Drill block onClick={() => goTo(problemsRef)} label="Show problems"><StatCard label="No problems" value={rateText(s.cleanRate)} sub={s.finished ? `of ${s.finished} finished items` : "Nothing finished yet"} /></Drill>
        <Drill block onClick={() => show("all")} label="Show every item placed"><StatCard label={showCost ? "Total cost" : "Items placed"} value={showCost ? inr(s.billed) : s.items} sub={showCost ? `${s.items} items on ${s.orders} orders` : `on ${s.orders} orders`} /></Drill>
      </div>
      <div ref={tableRef}><SectionTitle>Orders</SectionTitle></div>
      <div className="vn-chips" role="group" aria-label="Filter orders">
        {Object.entries(HISTORY).map(([id, f]) => <button key={id} aria-pressed={current === f} onClick={() => setFilter(id)}>{f.label} <b>{s.rows.filter(f.match).length}</b></button>)}
      </div>
      <section className="vn-group">{rows.length ? <PlacedTable rows={rows} showCost={showCost} onOrderClick={onOrderClick} /> : <div className="vn-empty">No items here.</div>}</section>
      <div ref={problemsRef}><SectionTitle>Problems</SectionTitle></div>
      {problems.length === 0 ? <div className="vn-sub">No problems logged.</div> : problems.map(({ order, item, flag }, n) => (
        <div key={n} className="vn-problem">
          <span className="vn-pill" style={{ background: "#FCEBEB", color: "#791F1F" }}>{flag.type || "Problem"}</span>
          <div>{flag.desc}{flag.status && <b> · {flag.status === "open" ? "Open" : "Closed"}</b>}{showCost && Number(flag.amount) > 0 && ` · ${inr(flag.amount)}`}<div className="vn-sub"><Go className="vn-link" to={orderHref(order._id)} onGo={() => onOrderClick(order._id)}>{order.id}</Go> · {item.name} · {[flag.stage, showDate(flag.date), flag.by].filter(x => x && x !== "—").join(" · ")}</div></div>
        </div>
      ))}
    </div>
  );
}

export default function VendorDirectory({ vendors, orders, role, selectedVendorId, onVendorSelect, onOrderClick, onAddVendor, onAddVendors, onUpdateVendor }) {
  const [search, setSearch] = useSticky("vendors", "search", "");
  const [perf, setPerf] = useSticky("vendors", "perfFilter", "All");
  const [form, setForm] = useState(null); // "new" | "import"
  const list = useMemo(() => vendors.map(v => ({ v, s: vendorStats(orders, v.id) })), [vendors, orders]);

  const selected = vendors.find(v => String(v.id) === String(selectedVendorId));
  if (selected) return <Profile key={selected.id} vendor={selected} orders={orders} role={role} onBack={() => onVendorSelect(null)} onOrderClick={onOrderClick} onSave={onUpdateVendor} />;

  const q = search.trim().toLowerCase();
  const shown = list.filter(({ v, s }) => (!q || [v.name, v.contact, v.phone, v.location, v.makes].some(t => String(t || "").toLowerCase().includes(q))) && (perf === "All" || rating(s) === perf));
  return (
    <div>
      <div className="vn-head"><h1>Vendor directory</h1>
        <div className="vn-filters">
          {role === "admin" && <button className="vn-btn" onClick={() => setForm("import")}><i className="ti ti-upload" aria-hidden="true" /> Import CSV</button>}
          <button className="vn-btn primary" onClick={() => setForm("new")}><i className="ti ti-plus" aria-hidden="true" /> Add vendor</button>
        </div>
      </div>
      {form === "new" && <VendorForm onSave={data => onAddVendor({ ...data, color: COLORS[vendors.length % COLORS.length] })} onClose={() => setForm(null)} />}
      {form === "import" && <ImportForm onImport={onAddVendors} onClose={() => setForm(null)} />}
      <div className="vn-chips">
        <input className="vn-input" type="search" aria-label="Search vendors" placeholder="Name, city or what they make" value={search} onChange={e => setSearch(e.target.value)} />
        {["All", "Good", "Average", "Poor", "New"].map(p => <button key={p} aria-pressed={perf === p} onClick={() => setPerf(p)}>{p}</button>)}
      </div>
      <div className="vn-list">
        {shown.map(({ v, s }) => (
          <Go key={v.id} className="vn-row vn-vendor" to={vendorHref(v.id)} onGo={() => onVendorSelect(v.id)}>
            <Initials vendor={v} />
            <div className="vn-main">
              <div className="vn-name">{v.name} <Rating stats={s} /></div>
              <div className="vn-sub">{[v.phone, v.location, v.makes].filter(Boolean).join(" · ")}</div>
            </div>
            <div className="vn-nums">
              <span><small>Being made</small>{s.open}</span>
              <span><small>Late</small><span style={{ color: s.lateNow ? "#A32D2D" : undefined }}>{s.lateNow}</span></span>
              <span><small>On time</small>{rateText(s.onTimeRate)}</span>
              <span><small>Problems</small>{s.problems}</span>
              {role === "admin" && <span><small>Total cost</small>{inr(s.billed)}</span>}
            </div>
          </Go>
        ))}
        {shown.length === 0 && <div className="vn-empty">{vendors.length ? "No vendor matches." : "No vendors yet."}</div>}
      </div>
    </div>
  );
}
