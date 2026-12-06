// Quotation totals and the quote -> order conversion.
// Same totals rules as the backend (utils/quoteMath.js), so the editor shows what the server saves:
//   line amount = qty x rate, less the line's discount %
//   subtotal    = sum of line amounts
//   discount    = overall discount, a flat amount or a % of subtotal (never more than subtotal)
//   total       = subtotal - discount
// Rates already include GST and shipping unless the quote's "Tax included" / "Shipping included"
// boxes are unticked; then the printed quote says they are extra. No tax lines are added.

export const round2 = n => Math.round((Number(n) || 0) * 100) / 100;
const num = (v, min = 0, max = Infinity) => {
  const n = Number(v);
  if (!Number.isFinite(n)) return min;
  return Math.min(max, Math.max(min, n));
};

export function lineAmount(item) {
  const qty = num(item && item.qty, 0);
  const rate = num(item && item.rate, 0);
  const disc = num(item && item.discountPct, 0, 100);
  return round2(qty * rate * (1 - disc / 100));
}

export function quoteTotals(quote) {
  const items = Array.isArray(quote && quote.items) ? quote.items : [];
  const subtotal = round2(items.reduce((s, it) => s + lineAmount(it), 0));
  const value = num(quote && quote.discountValue, 0);
  let discount = (quote && quote.discountType) === "percent"
    ? round2(subtotal * Math.min(value, 100) / 100)
    : round2(value);
  if (discount > subtotal) discount = subtotal;
  return { subtotal, discount, total: round2(subtotal - discount) };
}

// Full rupees with Indian grouping, for the quote itself (formatCurrency rounds to K / L).
export function inr(n, decimals = 0) {
  const v = Number(n) || 0;
  return "₹" + v.toLocaleString("en-IN", { minimumFractionDigits: decimals, maximumFractionDigits: decimals });
}

export function addDays(ymd, days) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(ymd || ""))) return "";
  const d = new Date(ymd + "T00:00:00Z");
  d.setUTCDate(d.getUTCDate() + (Number(days) || 0));
  return d.toISOString().slice(0, 10);
}

/**
 * Turns a quote into New Order form items.
 *   picks:  [{ include: bool, qty: number }] in the same order as quote.items
 *   extra:  { type: "percent" | "amount", value } extra discount agreed at conversion
 * The order form has a unit price per item and no discount field, so the line discounts, the
 * quote's overall discount (applied in the same proportion to the items kept) and the extra
 * discount are all folded into each item's unit price. Unit prices are rounded to paise, so the
 * order total can differ from the shown total by a few paise; `total` is the sum of the rounded prices.
 */
export function convertQuote(quote, picks, extra) {
  const items = (quote && quote.items) || [];
  const kept = [];
  items.forEach((it, i) => {
    const p = (picks && picks[i]) || { include: true, qty: it.qty };
    if (!p.include) return;
    const qty = Math.max(0, Math.round(num(p.qty, 0)));
    if (!qty) return;
    const unitNet = num(it.rate, 0) * (1 - num(it.discountPct, 0, 100) / 100);
    kept.push({ it, qty, unitNet });
  });
  const keptSubtotal = round2(kept.reduce((s, k) => s + k.unitNet * k.qty, 0));
  const t = quoteTotals(quote);
  const quoteRatio = t.subtotal > 0 ? t.discount / t.subtotal : 0;
  const quoteDiscount = round2(keptSubtotal * quoteRatio);
  const afterQuote = round2(keptSubtotal - quoteDiscount);
  const ev = num(extra && extra.value, 0);
  let extraDiscount = (extra && extra.type) === "percent" ? round2(afterQuote * Math.min(ev, 100) / 100) : round2(ev);
  if (extraDiscount > afterQuote) extraDiscount = afterQuote;
  const target = round2(afterQuote - extraDiscount);
  const factor = keptSubtotal > 0 ? target / keptSubtotal : 0;

  const orderItems = kept.map(({ it, qty, unitNet }) => ({
    name: it.name || "",
    qty,
    price: round2(unitNet * factor),
    wood: it.wood || "",
    remarks: [it.size ? `Size: ${it.size}` : "", it.notes || ""].filter(Boolean).join(". "),
    // The quote keeps its own photo: copy the link only (no publicId), so removing
    // a photo from the order can never delete the quote's image.
    images: it.photo && it.photo.url ? [{ name: it.photo.name || "photo", type: it.photo.type || "image/jpeg", url: it.photo.url }] : [],
  }));
  const total = round2(orderItems.reduce((s, o) => s + o.price * o.qty, 0));
  return { items: orderItems, keptSubtotal, quoteDiscount, extraDiscount, target, total };
}

/** The New Order form prefill for a converted quote. */
export function orderPrefillFromQuote(quote, deal, conv) {
  const notes = [`From quotation ${quote.number}.`];
  if (quote.taxIncluded === false) notes.push("Quoted prices were without GST (GST extra).");
  if (quote.shippingIncluded === false) notes.push("Quoted prices were without shipping (shipping extra).");
  if (conv.extraDiscount > 0) notes.push(`Extra discount at order: ₹${conv.extraDiscount.toLocaleString("en-IN")}.`);
  return {
    custName: (quote.customer && quote.customer.name) || (deal && deal.customerName) || "",
    custPhone: (quote.customer && quote.customer.phone) || (deal && deal.customerPhone) || "",
    custAddress: (quote.customer && quote.customer.address) || "",
    salesperson: (deal && deal.salesperson) || quote.salesperson || "",
    channel: quote.channel || (deal && deal.channel) || "Jodhpur",
    notes: notes.join(" "),
    items: conv.items,
    quoteId: quote._id,
    dealId: deal ? deal._id : quote.dealId,
  };
}
