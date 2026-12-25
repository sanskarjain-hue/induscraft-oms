// Every page, order, vendor and lead has its own address, so it can be opened in a new tab,
// refreshed, bookmarked or sent to someone:
//   #/orders            a page (the ids in NavMenu.jsx)
//   #/orders/<order>    one order   (its _id, or its order ID)
//   #/vendors/<vendor>  one vendor's profile
//   #/pipeline/<lead>   one lead
// The part after "#" never reaches the server, so no hosting rules are needed for these.
//
// App.jsx keeps the address and the screen in step. Screens only need the two helpers below:
//   <Go to={orderHref(id)} onGo={() => ...}>   a real link; a normal click calls onGo in this tab
//   <tr {...rowLink(orderHref(id), () => ...)}> a table row, which can't itself be a link

export const pageHref = page => `#/${page}`;
const itemHref = page => id => `#/${page}/${encodeURIComponent(id)}`; // encoded: old order IDs can hold a "/"
export const orderHref = itemHref("orders");
export const vendorHref = itemHref("vendors");
export const leadHref = itemHref("pipeline");

const HAS_ITEMS = ["orders", "vendors", "pipeline"];

/** "#/orders/BL-0942%2F936" -> { page: "orders", id: "BL-0942/936" }; null if it isn't one of ours. */
export function parseHref(hash) {
  const [, page, rest] = /^#\/([a-z]+)(?:\/([^/]+))?\/?$/.exec(hash || "") || [];
  if (!page) return null;
  if (!rest || !HAS_ITEMS.includes(page)) return { page, id: null };
  try { return { page, id: decodeURIComponent(rest) }; } catch { return { page, id: null }; }
}

export const hrefOf = ({ page, id }) => (id ? itemHref(page)(id) : pageHref(page));

// Ctrl / Cmd / Shift + click: the browser opens a new tab or window.
const wantsNewTab = e => e.ctrlKey || e.metaKey || e.shiftKey;
const stop = e => e.stopPropagation(); // so a row around the link doesn't act on the same click

export function Go({ to, onGo, className, children, ...rest }) {
  return (
    <a {...rest} href={to} className={className ? `golink ${className}` : "golink"} onAuxClick={stop}
      onClick={e => {
        e.stopPropagation();
        if (wantsNewTab(e)) return;
        e.preventDefault();
        onGo();
      }}>
      {children}
    </a>
  );
}

const openTab = to => window.open(to, "_blank", "noopener");

export function rowLink(to, open) {
  return {
    onClick: e => (wantsNewTab(e) ? openTab(to) : open()),
    onMouseDown: e => { if (e.button === 1) e.preventDefault(); }, // no scroll cursor on middle-click
    onAuxClick: e => { if (e.button === 1 && !e.target.closest("a, button")) openTab(to); },
  };
}
