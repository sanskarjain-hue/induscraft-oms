// vendorMessages.js — the WhatsApp messages to a vendor, in Hindi script, Hindi in English letters, or
// English. Only our own words are translated: item names, order numbers and typed notes go as they are.
// Never put customer names or prices in here.
import { parseDeliveryDate } from "./ui";

export const LANGS = [
  { id: "hi", label: "हिंदी" },
  { id: "hl", label: "Hindi in English letters" },
  { id: "en", label: "English" },
];
export const langOf = vendor => (vendor && LANGS.some(l => l.id === vendor.lang) ? vendor.lang : "hi");

export const MESSAGES = [
  { id: "new", label: "New order" },
  { id: "status", label: "Ask for status" },
  { id: "late", label: "Late" },
  { id: "problem", label: "Problem" },
  { id: "pickup", label: "Coming to collect" },
];

const TEXT = {
  hi: {
    hello: n => (n ? `नमस्ते ${n} जी,` : "नमस्ते,"),
    new: "यह नया ऑर्डर है। कृपया बताइए कि माल किस तारीख तक तैयार हो जाएगा।",
    status: "इस माल का काम कहाँ तक पहुँचा है? क्या यह तारीख पर तैयार हो जाएगा?",
    late: "यह माल समय पर तैयार नहीं हुआ है। कृपया आज ही बताइए कि कब तैयार होगा।",
    problem: "इस माल में दिक्कत मिली है। कृपया देखिए और बताइए कि कब तक ठीक होगा।",
    pickup: "हम यह माल देखने और लेने आ रहे हैं। कृपया तैयार रखिए।",
    qty: n => `${n} नग`, due: d => `तारीख: ${d}`, was: (d, n) => `तारीख थी: ${d} (${n} दिन लेट)`,
    by: d => `${d} तक चाहिए`, fault: "दिक्कत", note: "नोट",
    repair: "कृपया इसे ठीक कर दीजिए", remake: "कृपया इसे दोबारा बनाइए",
    types: { "Failed QC": "जाँच में पास नहीं हुआ", Quality: "क्वालिटी ठीक नहीं है", "Wrong size or design": "साइज़ या डिज़ाइन गलत है", "Wrong wood or colour": "लकड़ी या रंग गलत है", Damage: "टूट-फूट है", "Missing parts": "पार्ट कम हैं", Other: "दूसरी दिक्कत" },
  },
  hl: {
    hello: n => (n ? `Namaste ${n} ji,` : "Namaste,"),
    new: "Yeh naya order hai. Kripya bataiye ki maal kis tarikh tak taiyar ho jayega.",
    status: "Is maal ka kaam kahan tak pahuncha hai? Kya yeh tarikh par taiyar ho jayega?",
    late: "Yeh maal samay par taiyar nahi hua hai. Kripya aaj hi bataiye ki kab taiyar hoga.",
    problem: "Is maal mein dikkat mili hai. Kripya dekhiye aur bataiye ki kab tak theek hoga.",
    pickup: "Hum yeh maal dekhne aur lene aa rahe hain. Kripya taiyar rakhiye.",
    qty: n => `${n} nag`, due: d => `Tarikh: ${d}`, was: (d, n) => `Tarikh thi: ${d} (${n} din late)`,
    by: d => `${d} tak chahiye`, fault: "Dikkat", note: "Note",
    repair: "Kripya ise theek kar dijiye", remake: "Kripya ise dobara banaiye",
    types: { "Failed QC": "Jaanch mein pass nahi hua", Quality: "Quality theek nahi hai", "Wrong size or design": "Size ya design galat hai", "Wrong wood or colour": "Lakdi ya rang galat hai", Damage: "Toot-phoot hai", "Missing parts": "Part kam hain", Other: "Doosri dikkat" },
  },
  en: {
    hello: n => (n ? `Hello ${n},` : "Hello,"),
    new: "This is a new order. Please tell us the date it will be ready.",
    status: "How far along is this work? Will it be ready on the date?",
    late: "This was not ready on time. Please tell us today when it will be ready.",
    problem: "We found a problem with this. Please check and tell us when it will be fixed.",
    pickup: "We are coming to check and collect this. Please keep it ready.",
    qty: n => `${n} pcs`, due: d => `Date: ${d}`, was: (d, n) => `Date was: ${d} (${n} day${n === 1 ? "" : "s"} late)`,
    by: d => `Needed by ${d}`, fault: "Problem", note: "Note",
    repair: "Please repair it", remake: "Please make it again",
    types: {},
  },
};

const numericDate = v => {
  const d = parseDeliveryDate(v);
  return d ? `${String(d.getDate()).padStart(2, "0")}/${String(d.getMonth() + 1).padStart(2, "0")}/${d.getFullYear()}` : "";
};

/**
 * The message `kind` (see MESSAGES) in `lang` for some of a vendor's rows.
 * A row is { order, item, due, daysLate, problems }: due is "YYYY-MM-DD" or "", problems are the open ones.
 */
export function vendorMessage(kind, lang, vendor, rows) {
  const t = TEXT[lang] || TEXT.hi;
  const many = rows.length > 1;
  const blocks = rows.map((r, n) => {
    const qty = Number(r.item.qty) || 1;
    const lines = [`${many ? `${n + 1}. ` : ""}${r.order.id}: ${r.item.name || "Item"}${qty > 1 ? ` (${t.qty(qty)})` : ""}`];
    const date = numericDate(r.due);
    if (kind === "problem") {
      for (const p of r.problems || []) {
        lines.push(`${t.fault}: ${t.types[p.type] || p.type}`);
        if (p.desc) lines.push(`${t.note}: ${p.desc}`);
        if (p.action === "repair" || p.action === "remake") lines.push(t[p.action]);
        if (numericDate(p.fixBy)) lines.push(t.by(numericDate(p.fixBy)));
      }
    } else if (date && kind !== "pickup") lines.push(r.daysLate > 0 ? t.was(date, r.daysLate) : t.due(date));
    return lines.join("\n");
  });
  return `${t.hello(String((vendor && (vendor.contact || vendor.name)) || "").trim())}\n${t[kind] || t.status}\n\n${blocks.join("\n\n")}\n\n– Induscraft`;
}
