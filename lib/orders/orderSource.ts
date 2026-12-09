import type { Prisma } from "@prisma/client";

/**
 * Matches orders placed directly on the public website checkout (excludes POS/ERP register bills).
 */
export const WEBSITE_ORDER_WHERE: Prisma.OrderWhereInput = {
  channel: "ONLINE",
  NOT: { orderNumber: { startsWith: "RP-" } },
  posPayments: { none: {} },
};

/**
 * Matches orders created from the POS/ERP terminal (including POS Walk-in, WhatsApp, and POS-entered online orders).
 */
export const POS_ORDER_WHERE: Prisma.OrderWhereInput = {
  OR: [
    { orderNumber: { startsWith: "RP-" } },
    { channel: { in: ["POS", "WHATSAPP"] } },
    { posPayments: { some: {} } },
  ],
};

export function isPosOrderRecord(order: {
  orderNumber: string;
  channel?: string | null;
  posPaymentsCount?: number;
}): boolean {
  return (
    order.orderNumber.startsWith("RP-") ||
    order.channel === "POS" ||
    order.channel === "WHATSAPP" ||
    (order.posPaymentsCount ?? 0) > 0
  );
}
