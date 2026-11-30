import type { Order } from "./types";

/**
 * How an order's state is shown to people.
 *
 * An order has two independent states: `status` (fulfilment) and `paymentStatus`. A
 * prepaid order is written as `processing` the moment it is placed, before the shopper
 * has paid, and stays `processing` if they never do. Showing that as "Processing" told
 * the shop (and the shopper) there was an order to pack when there was only a basket
 * whose payment was cancelled or failed.
 *
 * This is the one place that decides what to call it, so the admin list, the admin order
 * page and the customer's order history cannot disagree.
 */

export type OrderDisplayKey = Order["status"] | "awaiting-payment" | "payment-failed";

/**
 * A prepaid order that has not been paid for and has not been cancelled.
 *
 * Cash on delivery is excluded: it is unpaid by design until the courier collects, and
 * it is a real order from the moment it is placed.
 */
export function isUnpaidPrepaid(
  order: Pick<Order, "status" | "paymentMethod" | "paymentStatus">,
): boolean {
  return (
    order.status === "processing" &&
    order.paymentMethod !== "cod" &&
    order.paymentStatus !== "paid"
  );
}

/**
 * Whether the shop has anything to pack for this order.
 *
 * Used for revenue and the fulfilment queue: an unpaid prepaid order is neither money
 * received nor work to do. Cancelled orders are excluded as before.
 */
export function isFulfillable(
  order: Pick<Order, "status" | "paymentMethod" | "paymentStatus">,
): boolean {
  return order.status !== "cancelled" && !isUnpaidPrepaid(order);
}

export function orderDisplayKey(
  order: Pick<Order, "status" | "paymentMethod" | "paymentStatus">,
): OrderDisplayKey {
  if (isUnpaidPrepaid(order)) {
    return order.paymentStatus === "failed" ? "payment-failed" : "awaiting-payment";
  }
  return order.status;
}

export const ORDER_DISPLAY_LABEL: Record<OrderDisplayKey, string> = {
  processing: "Processing",
  shipped: "In transit",
  delivered: "Delivered",
  cancelled: "Cancelled",
  "awaiting-payment": "Awaiting payment",
  "payment-failed": "Payment failed",
};
