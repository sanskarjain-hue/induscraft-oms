// Ready-made WhatsApp messages for a lead. The salesperson picks one, can edit the text, and it opens
// in their own WhatsApp (wa.me link). The server only notes that a message was sent (template id),
// never the text. Keep the ids in step with WA_TEMPLATES in the backend (routes/deals.js).

import { inr } from "./quoteMath";

// wa.me needs the country code: a plain 10-digit Indian mobile gets 91 in front.
// Same rule as the order page's WhatsApp links (OrderDetail.jsx).
export function waLink(phone, text) {
  let d = String(phone || "").replace(/\D/g, "");
  if (d.length === 11 && d.startsWith("0")) d = d.slice(1);
  if (d.length === 10) d = "91" + d;
  return d ? `https://wa.me/${d}?text=${encodeURIComponent(text)}` : null;
}

const firstName = n => String(n || "").trim().split(/\s+/)[0] || "there";
const clip = (t, n) => { t = String(t || "").replace(/\s+/g, " ").trim(); return t.length > n ? t.slice(0, n - 1).trimEnd() + "…" : t; };
const showroom = ch => (["Bangalore", "Pune", "Jodhpur"].includes(ch) ? ` ${ch}` : "");

// "2026-12-20" -> "20 Dec"
export function shortDate(ymd) {
  if (!/^\d{4}-\d{2}-\d{2}/.test(String(ymd || ""))) return "";
  const [y, m, d] = ymd.slice(0, 10).split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d)).toLocaleDateString("en-IN", { day: "numeric", month: "short", timeZone: "UTC" });
}

/** Last valid day of a quote (YYYY-MM-DD) or "" (same rule as the server's quoteExpiry). */
export function quoteValidTill(q) {
  const days = Number(q && q.validDays);
  if (!q || !/^\d{4}-\d{2}-\d{2}$/.test(q.date || "") || !Number.isFinite(days) || days <= 0) return "";
  const [y, m, d] = q.date.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d) + days * 86400000).toISOString().slice(0, 10);
}

export const TEMPLATES = [
  { id: "visit", label: "Thanks for visiting" },
  { id: "quote", label: "Quote sent", needsQuote: true },
  { id: "expiring", label: "Quote reminder", needsQuote: true },
  { id: "arrivals", label: "New arrivals" },
  { id: "checkin", label: "Checking in" },
];

/**
 * ctx: { name, channel, enquiry, rep, quote: { number, total, date, validDays } or { number, total, till } | null }
 * Returns the message text for a template id.
 */
export function messageFor(id, ctx) {
  const hi = `Hi ${firstName(ctx.name)},`;
  const sign = ctx.rep ? `\n\n– ${firstName(ctx.rep)}, Induscraft${showroom(ctx.channel)}` : `\n\n– Induscraft${showroom(ctx.channel)}`;
  const what = clip(ctx.enquiry, 50);
  const q = ctx.quote;
  const till = q ? shortDate(q.till || quoteValidTill(q)) : ""; // till: last valid day, when already known
  switch (id) {
    case "visit":
      return `${hi} thank you for visiting Induscraft${showroom(ctx.channel)} today. It was lovely showing you our solid wood collection.${what ? ` I've noted your interest in ${what}.` : ""}\n\nIf you'd like photos, sizes or prices of anything you saw, just reply here.${sign}`;
    case "quote":
      return q
        ? `${hi} sharing your quotation ${q.number} from Induscraft for ${inr(q.total)}${till ? `, valid till ${till}` : ""}.\n\nHappy to adjust sizes, wood or finish if you'd like. Let me know if you have any questions.${sign}`
        : `${hi} sharing your quotation from Induscraft as discussed.\n\nHappy to adjust sizes, wood or finish if you'd like. Let me know if you have any questions.${sign}`;
    case "expiring":
      return q
        ? `${hi} a gentle reminder that your Induscraft quotation ${q.number} (${inr(q.total)})${till ? ` is valid till ${till}` : " expires soon"}.\n\nWould you like to go ahead, or should I make any changes?${sign}`
        : `${hi} a gentle reminder that your Induscraft quotation expires soon.\n\nWould you like to go ahead, or should I make any changes?${sign}`;
    case "arrivals":
      return `${hi} we have new pieces in at Induscraft${showroom(ctx.channel)}${what ? ` that go well with the ${what} you were looking at` : ""}.\n\nWould you like me to send you some photos?${sign}`;
    case "checkin":
    default:
      return `${hi} hope you're doing well. You had looked at ${what || "some furniture"} with us at Induscraft a while back.\n\nAre you still planning it? We have new designs in and I'm happy to work with your budget.${sign}`;
  }
}
