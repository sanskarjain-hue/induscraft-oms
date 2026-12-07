// Filters that survive leaving a page and coming back.
//
// A page keeps its filters in useSticky(scope, key, initial) instead of useState. The values
// live in sessionStorage (this tab only, cleared when the tab closes or on sign-out), so after
// opening an order from a filtered list and pressing Back, the same filters are still on.
//
// Another page can send someone to a filtered list with openWith(scope, values): it replaces
// that page's saved filters before navigating, so the list opens already filtered. Any filter
// not named goes back to its default.
import { useCallback, useState } from "react";

const PREFIX = "oms:sticky:";

function read(scope) {
  try { return JSON.parse(sessionStorage.getItem(PREFIX + scope) || "{}") || {}; } catch { return {}; }
}
function write(scope, obj) {
  try { sessionStorage.setItem(PREFIX + scope, JSON.stringify(obj)); } catch { /* storage full or blocked: filters just won't persist */ }
}

export function useSticky(scope, key, initial) {
  const [value, setValue] = useState(() => {
    const saved = read(scope);
    return Object.prototype.hasOwnProperty.call(saved, key) ? saved[key] : initial;
  });
  const set = useCallback(next => {
    setValue(prev => {
      const v = typeof next === "function" ? next(prev) : next;
      const saved = read(scope);
      saved[key] = v;
      write(scope, saved);
      return v;
    });
  }, [scope, key]);
  return [value, set];
}

/** Replace a page's saved filters (used to open a list already filtered). */
export function openWith(scope, values) {
  write(scope, { ...values });
}

/** Read and remove a one-time value, e.g. a deal to open as soon as Leads has loaded. */
export function takeOnce(scope, key) {
  const saved = read(scope);
  if (!Object.prototype.hasOwnProperty.call(saved, key)) return undefined;
  const v = saved[key];
  delete saved[key];
  write(scope, saved);
  return v;
}

export function putOnce(scope, key, value) {
  const saved = read(scope);
  saved[key] = value;
  write(scope, saved);
}

/** Forget every saved filter (on sign-out, so the next person starts clean). */
export function clearSticky() {
  try {
    for (let i = sessionStorage.length - 1; i >= 0; i--) {
      const k = sessionStorage.key(i);
      if (k && k.startsWith(PREFIX)) sessionStorage.removeItem(k);
    }
  } catch { /* ignore */ }
}
