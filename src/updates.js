// What changed, in plain words, one log per audience. Newest entry first.
// To announce something new: add an entry at the top of the right list(s) with a new id
// (the id is what decides whether the "What's new" dot shows again). Keep sentences short.
// Roles with no list here (accountant) simply don't see a What's new button.

// Sales and admins get the same entry; admins also get the last line.
const PAYMENT_RULES = {
  id: "2026-12-25-payment-rules",
  date: "25 Dec 2026",
  title: "Full payment before delivery",
  items: [
    { icon: "ti-lock", title: "No delivery until fully paid", text: "An order can't be fully delivered while any amount is due. Some items can go earlier, but the last one can be marked Delivered to customer only after the payment is logged. Delivered orders that still have a due stay in Orders until they are paid." },
    { icon: "ti-search", title: "Search finds archived orders", text: "Searching on Home or Orders also finds orders in Archive. They are tagged Archived, Cancelled or Completed." },
  ],
};

const SALES = [
  PAYMENT_RULES,
  {
    id: "2026-12-25-date-at-risk",
    date: "25 Dec 2026",
    title: "Know early when a delivery may be late",
    items: [
      { icon: "ti-alert-triangle", title: "Deliveries that may be late", text: "Home and Targets now list your orders where the workshop date is too close to the customer's delivery date, with a red count on Home. Message the customer from there, then tap Customer told. The order comes back only if the date moves later again." },
      { icon: "ti-hand-stop", title: "Items on hold", text: "When an item has a problem, the order shows what it is and who is fixing it. It can't move on until it is fixed." },
    ],
  },
  {
    id: "2026-12-18-layout-quotes",
    date: "18 Dec 2026",
    title: "Photo cards, Quotes page and WhatsApp reminders",
    items: [
      { icon: "ti-photo", title: "Orders with big photos", text: "Home and Orders now show each order as a photo card (you can switch back to the table, and it remembers your choice). Inside an order, every line item has a large photo with the details beside it." },
      { icon: "ti-file-invoice", title: "Quotes page", text: "Sales > Quotes lists all your quotes. You can now make a quote without creating a lead first, and turn it into an order straight from the list." },
      { icon: "ti-brand-whatsapp", title: "WhatsApp from a lead", text: "Open a lead and pick a ready message to send the customer on WhatsApp. Leads > Today now has a Needs action list: quotes sent a few days ago with no reply, quotes about to expire, and lost leads worth another try. Leads shows a red count when something is waiting." },
      { icon: "ti-list-check", title: "Order page shortcuts", text: "A summary strip at the top of an order shows the stage, delivery date, what it is waiting on and the balance. On the Order tracker, Move several items together moves plain items to the next stage in one go. Dispatched and delivered messages open WhatsApp ready to send." },
      { icon: "ti-printer", title: "Better prints", text: "The customer copy now lists items with photos and measurement drawings so the customer can check sizes, and shows what has been paid. Quotes print with bigger photos." },
    ],
  },
  {
    id: "2026-12-06-clickable",
    date: "6 Dec 2026",
    title: "Tap a number to see what's behind it",
    items: [
      { icon: "ti-hand-finger", title: "Numbers you can tap", text: "On Targets, tap your commission, sold, delivered or in-progress amount to see those orders listed below. Tap In negotiation or Going cold to open Leads showing just those deals. On Walk-ins, tap Hot, Left contact or In pipeline to narrow the list." },
      { icon: "ti-filter", title: "Filters stay put", text: "Open an order or a deal from a filtered list, press Back, and the same filters are still on." },
    ],
  },
  {
    id: "2026-12-06-local-expenses",
    date: "6 Dec 2026",
    title: "Local expenses and delivery",
    items: [
      { icon: "ti-receipt", title: "Local expenses", text: "Paid for last-mile delivery, extra polishing or a local vendor for an order? Add it on the order's new Local expenses tab. Only you and admins can see the lines you add, and you can edit or remove them any time." },
      { icon: "ti-truck-delivery", title: "Mark delivery yourself", text: "Once an item is Dispatched you can mark it Delivered to warehouse, and then Delivered to customer when the customer confirms." },
    ],
  },
  {
    id: "2026-11-26-nav",
    date: "26 Nov 2026",
    title: "Tidier tabs with new names",
    items: [
      { icon: "ti-layout-navbar", title: "Tabs are now in groups", text: "The top bar has two groups: Operations and Sales. Hover over a group, or tap it on your phone, and its tabs slide open. The group you're in is underlined in red and shows the page you're on." },
      { icon: "ti-tag", title: "New names", text: "Pipeline is now Leads, Visits is now Walk-ins, My Sales is now Targets, Dashboard is now Home and Past Orders is now Archive. Nothing inside them has changed." },
    ],
  },
  {
    id: "2026-11-26-review",
    date: "26 Nov 2026",
    title: "Orders under review",
    items: [
      { icon: "ti-flag", title: "Under review", text: "Sometimes the office wants a second look at an order before its commission is paid. That order shows an Under review tag on My Sales. It still counts toward your sales and your slab, and nothing about your rate changes. Its commission is paid once the check is done." },
    ],
  },
  {
    id: "2026-11-26",
    date: "26 Nov 2026",
    title: "Your sales tools",
    items: [
      { icon: "ti-trophy", title: "My Sales: your commission meter", text: "This is where you land after signing in. It shows the commission you've earned this month, how much more you need to reach the next slab, and what a deal in negotiation would add if it closes. Slabs are 1% from ₹7.15L, 1.5% from ₹10L and 2% from ₹15.75L of your monthly sales, and the rate applies to everything you sold that month. Only you can see your numbers." },
      { icon: "ti-circle-check", title: "Earned and waiting", text: "Commission turns from waiting to earned when every item on an order is delivered. Bangalore, Pune, Jodhpur and Website orders count. Wholesale doesn't. It's paid after the month ends, and once the office records it you'll see \"paid\" on your meter." },
      { icon: "ti-walk", title: "Visits: log who walked in", text: "Log a showroom visitor in a few taps: what they looked at and how keen they were. A name and number are optional. If someone is serious, add them to your pipeline in one tap. Website enquiries have their own tab." },
      { icon: "ti-list-check", title: "Pipeline opens on Today", text: "Today lists the deals you should follow up now, biggest first. After a call, tap Called ✓ and choose Tomorrow, 3 days or 1 week, or choose Lost and give the reason. Deals that have gone quiet for a long time sit under Older so the list stays short." },
      { icon: "ti-phone", title: "Small things", text: "Phone numbers on Today are tap to call. Each deal shows where the lead came from. A strip at the top of Pipeline shows your commission and how far you are from the next slab. Tap it to open My Sales." },
    ],
  },
];

const VENDORS = {
  id: "2026-12-25-vendors",
  date: "25 Dec 2026",
  title: "Vendors has its own menu",
  items: [
    { icon: "ti-phone-call", title: "Today", text: "Which vendors to call: late, due within 2 days, or no date given. Tap what they said and the item moves off the list. When a vendor says ready, the item waits under To collect and check, and becomes Raw ready once you have checked it." },
    { icon: "ti-brand-whatsapp", title: "Messages in Hindi", text: "WhatsApp messages to vendors are ready in Hindi script, Hindi in English letters or English. Switch any message before sending, and set what each vendor gets by default." },
    { icon: "ti-alert-triangle", title: "Problems", text: "Log a problem with photos and the item is held until it is fixed. Decide who puts it right and by when, then check the fix. A failed QC now does the same: the item stays at QC. An admin can let an item through with a reason." },
    { icon: "ti-clipboard-list", title: "Orders by vendor", text: "Everything placed with every vendor on one screen. Filter by being made, late or finished, by store, or search for a vendor, order or item." },
    { icon: "ti-address-book", title: "Directory", text: "Vendor details can now be edited. Each vendor shows their on-time rate against the first date they promised, moved dates, and how many items had no problem." },
  ],
};

const OPERATIONS = [VENDORS];

const QC = [
  {
    id: "2026-12-25-qc-hold",
    date: "25 Dec 2026",
    title: "Failed items now stay at QC",
    items: [
      { icon: "ti-hand-stop", title: "Fail QC holds the item", text: "When you fail an item it no longer moves on to Packed. It stays at QC, on hold, until the problem is fixed. Your note says what is wrong, so write it clearly." },
      { icon: "ti-camera", title: "Report a problem", text: "Found something wrong at any stage? Open the order, go to Order tracker and tap Report a problem. Add photos so the vendor can see it. The item can't move on until it is fixed." },
      { icon: "ti-checks", title: "Check it again", text: "Operations or an admin decide who repairs it. When it is done, tap Checked, it's fixed, or Still wrong. An item that failed QC is then inspected again as usual." },
    ],
  },
];

const ADMIN = [
  { ...PAYMENT_RULES, items: [...PAYMENT_RULES.items,
    { icon: "ti-ban", title: "Archive and Cancel order", text: "An order with an amount due can't be archived. If it isn't going ahead, open it and press Cancel order with a reason. It moves to Archive and stops counting in revenue and commission." },
  ] },
  {
    id: "2026-12-25-late-alerts",
    date: "25 Dec 2026",
    title: "Late delivery alerts and items on hold",
    items: [
      { icon: "ti-bell", title: "Salespeople are warned early", text: "When the vendor's date leaves less than 7 days before the customer's delivery date, the salesperson sees the order at the top of Home and Targets. They message the customer and tap Customer told. You see Date at risk on Home. Changing the delivery date is still yours to do." },
      { icon: "ti-lock-open", title: "Only admins can release an item", text: "An item with an open problem, or one that failed QC, can't move on. Only an admin can let it through with a reason, or keep it with a deduction from the vendor. Use the buttons on the problem, in Vendors > Problems or on the order." },
    ],
  },
  { ...VENDORS, items: [...VENDORS.items, { icon: "ti-user-plus", title: "Operations login", text: "Settings > Users has a new Operations role: orders and the Vendors pages, without prices, costs or payments." }] },
  {
    id: "2026-12-18-store-managers",
    date: "18 Dec 2026",
    title: "Store managers, new prints and layout",
    items: [
      { icon: "ti-building-store", title: "My stores on Home", text: "People who manage a store see a card for it at the top of Home: late orders, items stuck at a step, unpaid balances after dispatch, follow-ups due and big leads (₹2L and up) that have gone quiet, each with a timer such as Late 12d. Below it is today's report with Copy and WhatsApp. Set who manages what in Settings > Users > Edit (Store manager of). Sanskar is set to Pune, Sarthak Bangalore, Mukesh Jodhpur and B2B, and Archana Website." },
      { icon: "ti-printer", title: "Prints reworked", text: "Vendor purchase orders skip in-stock items and show every photo plus large measurement drawings, with no prices. Packing slips are two per page, QC prints one page per item, and the customer copy has an item table with photos." },
      { icon: "ti-photo", title: "Photo cards and Quotes page", text: "Home and Orders show photo cards (Cards or Table, your choice is remembered). Sales > Quotes lists every quote, and a quote can be made without a lead. Order pages have a summary strip and a way to move several items to the next stage together." },
      { icon: "ti-brand-whatsapp", title: "Sales reminders and walk-ins", text: "Salespeople get WhatsApp messages from a lead and a Needs action list for quotes and lost leads. The daily report now has a Walk-ins line." },
    ],
  },
  {
    id: "2026-12-11-costing",
    date: "11 Dec 2026",
    title: "One margin, without GST",
    items: [
      { icon: "ti-receipt-tax", title: "GST is taken out first", text: "Order values include GST. The Costs tab now takes the GST on the sale out of the order value (18%, change it in Settings → Costing) and works out the margin on what's left. The old GST box is gone." },
      { icon: "ti-list-details", title: "Costs per line item", text: "Enter the vendor cost and polishing cost against each item and see each item's margin. Packing, shipping and other whole-order costs stay below. The Vendors tab now shows the same margin." },
    ],
  },
  {
    id: "2026-12-06-clickable",
    date: "6 Dec 2026",
    title: "Click any number to see what's behind it",
    items: [
      { icon: "ti-hand-finger", title: "Business and Payouts", text: "Click a tile, a channel bar, a funnel step, a source, a salesperson, a lost reason or a payout amount. A panel lists the orders, deals or visits behind it, and its total matches the number you clicked. Click a row to open it." },
      { icon: "ti-arrow-right", title: "Straight to the filtered list", text: "Where a list already exists, a number takes you there with the filter on: Going cold and Open pipeline open Leads, and the Leads summary cards filter the table below." },
      { icon: "ti-building-store", title: "Real vendor figures", text: "A vendor's orders, on-time rate, problem flags and total billed are now worked out from the orders. Click them to filter the vendor's order history." },
      { icon: "ti-filter", title: "Filters stay put", text: "Open an order from Home, Orders, Leads or a panel, press Back, and you land on the same page with the same filters." },
    ],
  },
  {
    id: "2026-12-06-local-expenses",
    date: "6 Dec 2026",
    title: "Local expenses",
    items: [
      { icon: "ti-receipt", title: "Local expenses in Costs", text: "Salespeople can now add local costs to their orders (last-mile delivery, extra polishing, local vendors). You see every line, with who added it, in the order's Costs tab, and they count towards total cost and margin. Salespeople only see their own lines." },
      { icon: "ti-truck-delivery", title: "Sales mark delivery", text: "Salespeople can now move their own stores' items from Dispatched to Delivered to warehouse and Delivered to customer." },
    ],
  },
  {
    id: "2026-11-26-nav",
    date: "26 Nov 2026",
    title: "Tidier tabs with new names",
    items: [
      { icon: "ti-layout-navbar", title: "Tabs are now in groups", text: "The top bar has three groups. Operations: Home, Orders, Archive and Vendors. Sales: Leads, Walk-ins and Targets. Admin: Business, Payouts and Settings. Hover over a group, or tap it on a phone, and its tabs slide open. QC and accountant logins still see plain tabs, since they only have one group." },
      { icon: "ti-tag", title: "New names", text: "Dashboard is now Home, Past Orders is Archive, Pipeline is Leads, Visits is Walk-ins, My Sales is Targets and Overview is Business. Nothing inside them has changed." },
      { icon: "ti-eye-off", title: "Reports and After-sales are hidden", text: "Both were unfinished: Reports was switched off, and After-sales didn't save anything, so jobs vanished on refresh. Their tabs are gone for now and will come back once they work properly." },
    ],
  },
  {
    id: "2026-11-26-review",
    date: "26 Nov 2026",
    title: "Review the orders behind each commission",
    items: [
      { icon: "ti-list-search", title: "Click a salesperson to see their orders", text: "On My Sales, Overview and Payouts, click anyone's name to see every order they earn commission from this month: the customer, order value, commission, and whether it's waiting on delivery, ready to pay, on hold or paid. Use the month stepper first to look at another month." },
      { icon: "ti-flag", title: "Flag an order", text: "If something looks wrong, press Flag for review and give a short reason. A flagged order still counts toward the person's sales and slab, but its commission is held out of payouts until you clear the flag. The person sees an Under review tag, not your reason. Payouts shows how much is on hold, and Mark paid skips held orders. Clearing a flag makes the order payable again. Every flag and clear is kept on file." },
    ],
  },
  {
    id: "2026-11-26",
    date: "26 Nov 2026",
    title: "Sales dashboard, commission and payouts",
    items: [
      { icon: "ti-chart-pie", title: "Overview tab", text: "One page for the month: revenue with the change from last month, revenue by channel (Wholesale shown separately), orders, enquiries, and commission earned, paid and unpaid. Below that are the enquiry funnel (enquiries, pipeline, negotiation, won), where deals come from, win rate by salesperson, visitor levels and why deals were lost. A Needs attention box flags deals going cold and unpaid commission." },
      { icon: "ti-trophy", title: "My Sales and commission rules", text: "Salespeople get a private commission meter. You see everyone's on the same page, with a warning when an order names a salesperson who isn't a user (nobody earns on that order until it's fixed). The rules are in Settings under Commission rules: slabs, the GST factor (0.82) and which channels count. Changes apply to every month, including past ones." },
      { icon: "ti-cash", title: "Payouts", text: "After a month ends, open Payouts and press Mark paid for each person. It pays their delivered orders at the month's final rate and records an optional reference. It doesn't move money. Orders delivered later go into the next payment at the same rate. If you record one by mistake, Void it: the record stays and the orders become payable again." },
      { icon: "ti-walk", title: "Visits and website enquiries", text: "Showroom staff log walk-ins on the Visits tab and add the serious ones to the pipeline. Website enquiries are entered on the same tab and go straight into the pipeline with their source." },
      { icon: "ti-list-check", title: "Pipeline: Today view", text: "Sales staff open Pipeline on Today, with a Called ✓ button that sets the next follow-up or marks the deal lost with a reason. Your own view still opens on Table. Deals with no follow-up date that were last contacted more than 30 days ago are archived under Older; nothing was deleted or changed in the data." },
      { icon: "ti-info-circle", title: "How commission is worked out", text: "It's based on each person's own monthly sales including GST, multiplied by 0.82. Showrooms and Website only. Earned means every item on the order is delivered. Orders that are archived and not fully delivered don't count. There is no leaderboard, and salespeople only ever see their own numbers." },
    ],
  },
];

export const LOGS = { sales: SALES, admin: ADMIN, operations: OPERATIONS, qc: QC };
export const logFor = role => LOGS[role] || null;
