// LocalExpenses.jsx — costs a salesperson paid locally for an order (last-mile delivery, extra
// polishing, a local vendor building a fabric sofa, ...).
//
// Who sees what is decided by the server, not here: a sales user only ever receives the lines they
// added themselves, so this panel simply shows whatever the order carries. Admin receives every line
// (with who added it); accountant sees them read-only; QC never receives them.
// Orders saved before this feature have no `localExpenses` field — treated as an empty list.
import { useState } from "react";
import { formatCurrency, confirmAsync } from "./ui";

export const LOCAL_EXPENSE_CATEGORIES = [
  { key: "lastMile", label: "Last-mile delivery" },
  { key: "polishing", label: "Extra polishing" },
  { key: "localVendor", label: "Local vendor (e.g. fabric sofa)" },
  { key: "other", label: "Other" },
];

const categoryLabel = k => (LOCAL_EXPENSE_CATEGORIES.find(c => c.key === k) || { label: k || "—" }).label;
const itemKey = item => item.id || item._id;
const expenseKey = e => e.id || e._id;

export function localExpenseTotal(order) {
  return ((order && order.localExpenses) || []).reduce((s, e) => s + (Number(e.amount) || 0), 0);
}

const INPUT = { width: "100%", fontSize: 13, padding: "7px 10px", borderRadius: 8, border: "0.5px solid var(--color-border-secondary)", background: "var(--color-background-primary)", color: "var(--color-text-primary)", fontFamily: "inherit" };
const LABEL = { fontSize: 11, color: "var(--color-text-secondary)", marginBottom: 5 };
const TH = { textAlign: "left", fontSize: 10, color: "var(--color-text-secondary)", padding: "8px 12px", borderBottom: "0.5px solid var(--color-border-tertiary)", fontWeight: 500, textTransform: "uppercase", letterSpacing: "0.4px" };
const TD = { padding: "10px 12px", borderBottom: "0.5px solid var(--color-border-tertiary)" };
const SMALL_BTN = { fontSize: 11, padding: "3px 9px", borderRadius: 7, border: "0.5px solid var(--color-border-secondary)", background: "transparent", color: "var(--color-text-secondary)", cursor: "pointer", fontFamily: "inherit" };

const EMPTY = { category: "lastMile", itemId: "", note: "", amount: "" };

function formatDate(d) {
  if (!d) return "—";
  const dt = new Date(d);
  return isNaN(dt) ? "—" : dt.toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "numeric" });
}

function ExpenseFields({ value, onChange, items }) {
  return (
    <div style={{ display: "grid", gridTemplateColumns: "1.2fr 1.2fr 2fr 1fr", gap: 10 }}>
      <div>
        <div style={LABEL}>Type</div>
        <select value={value.category} onChange={e => onChange({ ...value, category: e.target.value })} style={INPUT}>
          {LOCAL_EXPENSE_CATEGORIES.map(c => <option key={c.key} value={c.key}>{c.label}</option>)}
        </select>
      </div>
      <div>
        <div style={LABEL}>For</div>
        <select value={value.itemId} onChange={e => onChange({ ...value, itemId: e.target.value })} style={INPUT}>
          <option value="">Whole order</option>
          {items.map(i => <option key={itemKey(i)} value={itemKey(i)}>{i.name}</option>)}
        </select>
      </div>
      <div>
        <div style={LABEL}>Note</div>
        <input value={value.note} maxLength={300} onChange={e => onChange({ ...value, note: e.target.value })} placeholder="e.g. Tempo from warehouse to customer" style={INPUT} />
      </div>
      <div>
        <div style={LABEL}>Amount (₹)</div>
        <input type="number" min="0" value={value.amount} onChange={e => onChange({ ...value, amount: e.target.value })} placeholder="0" style={INPUT} />
      </div>
    </div>
  );
}

export default function LocalExpensesPanel({ order, role, onUpdate }) {
  const [draft, setDraft] = useState(EMPTY);
  const [editingKey, setEditingKey] = useState(null);
  const [editDraft, setEditDraft] = useState(EMPTY);
  const [error, setError] = useState("");

  const expenses = order.localExpenses || [];
  const items = order.items || [];
  const canEdit = role === "admin" || role === "sales";
  const showWho = role === "admin" || role === "accountant";
  const total = localExpenseTotal(order);

  const itemName = id => {
    if (!id) return "Whole order";
    const it = items.find(i => String(itemKey(i)) === String(id));
    return it ? it.name : "—";
  };

  function validAmount(v) {
    const n = Number(v);
    return v !== "" && Number.isFinite(n) && n >= 0;
  }

  function add() {
    if (!validAmount(draft.amount) || Number(draft.amount) === 0) { setError("Enter an amount."); return; }
    setError("");
    const line = { id: `le_${Date.now()}`, category: draft.category, itemId: draft.itemId, note: draft.note.trim(), amount: Number(draft.amount) };
    onUpdate({ ...order, localExpenses: [...expenses, line], _editLogField: "Local expense added" });
    setDraft(EMPTY);
  }

  function startEdit(e) {
    setEditingKey(expenseKey(e));
    setEditDraft({ category: e.category, itemId: e.itemId || "", note: e.note || "", amount: String(e.amount ?? "") });
    setError("");
  }

  function saveEdit() {
    if (!validAmount(editDraft.amount)) { setError("Enter a valid amount."); return; }
    setError("");
    const next = expenses.map(e => expenseKey(e) === editingKey
      ? { ...e, category: editDraft.category, itemId: editDraft.itemId, note: editDraft.note.trim(), amount: Number(editDraft.amount) }
      : e);
    onUpdate({ ...order, localExpenses: next, _editLogField: "Local expense edited" });
    setEditingKey(null);
  }

  async function remove(e) {
    const ok = await confirmAsync({
      title: "Remove this expense?",
      message: `Remove ${categoryLabel(e.category)} — ${formatCurrency(Number(e.amount) || 0)}?`,
      confirmLabel: "Remove", danger: true,
    });
    if (!ok) return;
    onUpdate({ ...order, localExpenses: expenses.filter(x => expenseKey(x) !== expenseKey(e)), _editLogField: "Local expense removed" });
  }

  const headers = ["Type", "For", "Note", ...(showWho ? ["Added by", "Date"] : []), "Amount", ...(canEdit ? [""] : [])];

  return (
    <div>
      <div style={{ marginBottom: 12 }}>
        <div style={{ fontSize: 14, fontWeight: 500, color: "var(--color-text-primary)" }}>Local expenses</div>
        <div style={{ fontSize: 12, color: "var(--color-text-secondary)", marginTop: 2 }}>
          {role === "sales"
            ? "Costs you paid locally for this order — last-mile delivery, extra polishing, a local vendor, anything else. Only you and admins can see these."
            : "Costs added by salespeople for this order (last-mile delivery, extra polishing, local vendors). They count towards the order's total cost."}
        </div>
      </div>

      <div style={{ background: "var(--color-background-primary)", border: "0.5px solid var(--color-border-tertiary)", borderRadius: 12, overflow: "hidden", marginBottom: 16 }}>
        <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 13 }}>
          <thead>
            <tr style={{ background: "var(--color-background-secondary)" }}>
              {headers.map((h, i) => <th key={h || `h${i}`} style={TH}>{h}</th>)}
            </tr>
          </thead>
          <tbody>
            {expenses.length === 0 && (
              <tr><td colSpan={headers.length} style={{ padding: 20, textAlign: "center", color: "var(--color-text-secondary)", fontSize: 13 }}>No local expenses yet</td></tr>
            )}
            {expenses.map(e => expenseKey(e) === editingKey ? (
              <tr key={expenseKey(e)}>
                <td colSpan={headers.length} style={{ ...TD, background: "var(--color-background-secondary)" }}>
                  <ExpenseFields value={editDraft} onChange={setEditDraft} items={items} />
                  <div style={{ display: "flex", gap: 8, justifyContent: "flex-end", marginTop: 10 }}>
                    <button onClick={() => { setEditingKey(null); setError(""); }} style={SMALL_BTN}>Cancel</button>
                    <button onClick={saveEdit} style={{ ...SMALL_BTN, border: "none", background: "#0C447C", color: "white" }}>Save</button>
                  </div>
                </td>
              </tr>
            ) : (
              <tr key={expenseKey(e)}>
                <td style={TD}>{categoryLabel(e.category)}</td>
                <td style={{ ...TD, color: "var(--color-text-secondary)" }}>{itemName(e.itemId)}</td>
                <td style={{ ...TD, fontSize: 12, color: "var(--color-text-secondary)" }}>{e.note || "—"}</td>
                {showWho && <td style={{ ...TD, color: "var(--color-text-secondary)" }}>{e.addedByName || "—"}</td>}
                {showWho && <td style={{ ...TD, fontSize: 12, color: "var(--color-text-secondary)" }}>{formatDate(e.addedAt)}</td>}
                <td style={{ ...TD, fontWeight: 500 }}>{formatCurrency(Number(e.amount) || 0)}</td>
                {canEdit && (
                  <td style={{ ...TD, textAlign: "right", whiteSpace: "nowrap" }}>
                    <button onClick={() => startEdit(e)} style={{ ...SMALL_BTN, marginRight: 6 }}>Edit</button>
                    <button onClick={() => remove(e)} style={{ ...SMALL_BTN, color: "#A32D2D", borderColor: "#F09595" }}>Remove</button>
                  </td>
                )}
              </tr>
            ))}
            {expenses.length > 0 && (
              <tr style={{ background: "var(--color-background-secondary)" }}>
                <td colSpan={headers.length - (canEdit ? 2 : 1)} style={{ ...TD, fontWeight: 500 }}>Total</td>
                <td style={{ ...TD, fontWeight: 600 }}>{formatCurrency(total)}</td>
                {canEdit && <td style={TD} />}
              </tr>
            )}
          </tbody>
        </table>
      </div>

      {canEdit && (
        <div style={{ border: "0.5px solid var(--color-border-tertiary)", borderRadius: 12, padding: "14px 16px" }}>
          <div style={{ fontSize: 13, fontWeight: 500, marginBottom: 12 }}>Add an expense</div>
          <ExpenseFields value={draft} onChange={setDraft} items={items} />
          <div style={{ display: "flex", justifyContent: "flex-end", alignItems: "center", gap: 10, marginTop: 10 }}>
            {error && <span style={{ fontSize: 12, color: "#A32D2D" }}>{error}</span>}
            <button onClick={add} style={{ fontSize: 12, padding: "8px 16px", borderRadius: 8, border: "0.5px solid var(--color-border-secondary)", background: "var(--color-background-primary)", color: "var(--color-text-primary)", cursor: "pointer", display: "flex", alignItems: "center", gap: 5, fontFamily: "inherit", whiteSpace: "nowrap" }}>
              <i className="ti ti-plus" style={{ fontSize: 13 }} /> Add expense
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
