// Polish / finish of an order item.
//
// Items added from a product link used to take the variant's FIRST option as the polish.
// For products whose first option is the size (e.g. "Queen / Honey-Teak") that saved the
// size ("Queen") as the polish. Those orders are not changed in the database: polishOf()
// spots a size word and shows the finish from the item name instead.

const SIZE_WORDS = /^(single|double|twin|full|queen|king|super king|california king|cal king|small|medium|large|extra large|xs|s|m|l|xl|xxl)(\s+size)?(\s+bed)?$/i;

// True when a value is a size rather than a finish: "Queen", "King Size", "3 Seater",
// "6x4", "180 cm", "3+1+1".
export function looksLikeSize(value) {
  const s = String(value || "").trim();
  if (!s) return false;
  return SIZE_WORDS.test(s)
    || /\b\d+\s*-?\s*seat(er|s)?\b/i.test(s)
    || /^\d+(\.\d+)?\s*(x|×|\*)\s*\d+/i.test(s)
    || /^\d+(\.\d+)?\s*(cm|mm|ft|feet|inch|inches|in|")$/i.test(s)
    || /^\d+(\s*\+\s*\d+)+$/.test(s);
}

// The polish to show for an item. A saved polish that is really a size is replaced by the
// finish named in the variant part of the item name ("… — Queen / Honey-Teak" → "Honey-Teak"),
// or left blank when the name has none.
export function polishOf(item) {
  const saved = String((item && item.woodColour) || "").trim();
  if (!saved) return "";
  if (!looksLikeSize(saved)) return saved;
  const name = String((item && item.name) || "");
  const cut = name.lastIndexOf(" — ");
  if (cut < 0) return "";
  const parts = name.slice(cut + 3).split("/").map(p => p.trim()).filter(Boolean);
  return parts.find(p => !looksLikeSize(p) && p !== "Default Title") || "";
}
