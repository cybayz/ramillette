export const ALLOWED_PAYMENT_STATUSES = [
  "PENDING",
  "PAID",
  "FAILED",
  "REFUNDED",
] as const;

export type OrderPaymentStatus = (typeof ALLOWED_PAYMENT_STATUSES)[number];

const PAY_ON_DELIVERY_METHODS = new Set(["COD", "CARD_ON_DELIVERY"]);

/**
 * Returns true if the order uses Cash on Delivery or Card on Delivery
 * and still has paymentStatus === "PENDING".
 */
export function isPayOnDeliveryPending(order: {
  paymentMethod?: string | null;
  paymentStatus?: string | null;
}): boolean {
  const method = (order.paymentMethod || "").trim().toUpperCase();
  const status = (order.paymentStatus || "").trim().toUpperCase();
  return PAY_ON_DELIVERY_METHODS.has(method) && status === "PENDING";
}

export function getPaymentMethodLabel(paymentMethod?: string | null): string {
  const method = (paymentMethod || "").trim().toUpperCase();
  if (method === "COD") return "Cash on Delivery";
  if (method === "CARD_ON_DELIVERY") return "Card on Delivery";
  if (method === "PAYLATER") return "PayLater";
  return paymentMethod || "Payment";
}
