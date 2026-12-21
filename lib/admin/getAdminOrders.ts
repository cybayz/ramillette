import prisma from "@/lib/db/prisma";
import type { AdminOrder } from "@/components/admin/OrdersTable";
import { WEBSITE_ORDER_WHERE, POS_ORDER_WHERE } from "@/lib/orders/orderSource";
import { expireStalePayLaterOrders } from "@/lib/services/paylater/cleanup";
import { processScheduledFeedbackMessages } from "@/lib/services/whatsapp/feedback";

export type AdminOrderSource = "WEBSITE" | "POS" | "ALL";

/**
 * Loads orders and active countries for the Admin order management views,
 * filtered cleanly by Website checkout vs POS/ERP register source.
 */
export async function getAdminOrders(source: AdminOrderSource = "ALL") {
  await expireStalePayLaterOrders();
  void processScheduledFeedbackMessages();

  const where =
    source === "WEBSITE"
      ? WEBSITE_ORDER_WHERE
      : source === "POS"
      ? POS_ORDER_WHERE
      : undefined;

  const [ordersRaw, dbCountries] = await Promise.all([
    prisma.order.findMany({
      where,
      orderBy: { createdAt: "desc" },
      include: {
        items: true,
        assignedStore: {
          select: { name: true, code: true },
        },
        pickupStore: {
          include: { region: true },
        },
      },
    }),
    prisma.country.findMany({
      select: { code: true, name: true, flag: true },
      orderBy: { sortOrder: "asc" },
    }),
  ]);

  const orders: AdminOrder[] = ordersRaw.map((o) => {
    const shipping: Record<string, any> = (o.shippingAddress as Record<string, any>) || {};
    return {
      id: o.id,
      orderNumber: o.orderNumber,
      channel: o.channel,
      orderType: o.orderType,
      assignedStoreName: o.assignedStore?.name || shipping.storeName || null,
      assignedStoreCode: o.assignedStore?.code || shipping.storeCode || null,
      pickupStoreId: o.pickupStoreId,
      pickupStoreName: o.pickupStore?.name || shipping.storeName || null,
      pickupStoreAddress: o.pickupStore?.address || shipping.addressLine1 || null,
      pickupStoreCode: o.pickupStore?.code || shipping.storeCode || null,
      pickupDate: o.pickupDate ? o.pickupDate.toISOString() : null,
      pickupTimeSlot: o.pickupTimeSlot,
      pickupCode: o.pickupCode,
      pickedUpAt: o.pickedUpAt ? o.pickedUpAt.toISOString() : null,
      customerName: o.customerName,
      customerPhone: o.customerPhone,
      customerEmail: o.customerEmail,
      status: o.status,
      paymentStatus: o.paymentStatus,
      paymentMethod: o.paymentMethod,
      total: Number(o.total),
      subtotal: Number(o.subtotal),
      shippingFee: Number(o.shipping),
      discount: Number(o.discount),
      tax: Number(o.tax),
      currency: o.currency || "QAR",
      country: o.country || "QA",
      city: shipping.city || "",
      addressLine1: shipping.addressLine1 || shipping.address || "",
      area: shipping.area,
      deliveryNotes: o.deliveryNotes,
      adminNotes: o.adminNotes,
      isGift: o.isGift,
      giftMessage: o.giftMessage,
      hasGiftWrap: o.hasGiftWrap,
      giftWrapOptionId: o.giftWrapOptionId,
      giftWrapName: o.giftWrapName,
      giftWrapFee: Number(o.giftWrapFee || 0),
      paymentGatewayRef: o.paymentGatewayRef,
      carrierName: o.carrierName,
      trackingNumber: o.trackingNumber,
      trackingUrl: o.trackingUrl,
      shippedAt: o.shippedAt ? o.shippedAt.toISOString() : null,
      itemsCount: o.items.length,
      items: o.items.map((it) => ({
        id: it.id,
        productName: it.productName,
        variantName: it.variantName,
        sku: it.sku,
        quantity: it.quantity,
        unitPrice: Number(it.unitPrice),
        total: Number(it.total),
      })),
      createdAt: o.createdAt.toISOString(),
    };
  });

  return { orders, countries: dbCountries };
}
