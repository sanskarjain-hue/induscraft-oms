// For a salesperson: own orders where the vendor's date puts the customer's delivery date at risk.
// They tell the customer, then tick it off. It comes back if the vendor moves the date later again.
import { changeItem, itemKey, withCustomerTold } from "./vendorLogic";
import { Go, orderHref } from "./links";
import { showDate } from "./VendorParts";
import { waLink } from "./waTemplates";

export default function DeliveryAlerts({ rows, by, onUpdateOrder, onOrderClick }) {
  return (
    <section className="vn-card vn-alerts" aria-label="Deliveries that may be late">
      <div className="vn-formtitle"><i className="ti ti-alert-triangle" aria-hidden="true" /> {rows.length === 1 ? "1 of your deliveries" : `${rows.length} of your deliveries`} may be late. Tell the customer.</div>
      {rows.map(({ order, items }) => {
        const customer = order.customer || {};
        const link = waLink(customer.phone, `Dear ${customer.name || "customer"}, your order ${order.id} may take a little longer than planned. We are following up and will confirm your new delivery date soon. We are sorry for the wait. - Induscraft`);
        return (
          <div key={order._id} className="vn-item" data-testid="alert-row">
            <div className="vn-main">
              <div className="vn-name"><Go className="vn-link" to={orderHref(order._id)} onGo={() => onOrderClick(order._id)}>{order.id}</Go> · {customer.name || "No name"}</div>
              {items.map(({ item, risk }) => (
                <div key={itemKey(item)} className="vn-sub">{item.name}: customer expects {showDate(item.currentDelivery)}, {risk.due ? `workshop date ${showDate(risk.due)}` : "no workshop date yet"}</div>
              ))}
            </div>
            <div className="vn-actions">
              {link && <a className="vn-btn" href={link} target="_blank" rel="noreferrer"><i className="ti ti-brand-whatsapp" aria-hidden="true" /> Message customer</a>}
              <button className="vn-btn good" onClick={() => onUpdateOrder(changeItem(items.map(r => itemKey(r.item)), i => withCustomerTold(i, by), "Customer told: date at risk"), order._id)}>Customer told</button>
            </div>
          </div>
        );
      })}
      <div className="vn-sub">Ask an admin to change the delivery date once the new one is known.</div>
    </section>
  );
}
