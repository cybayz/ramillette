import { NextResponse } from "next/server";
import prisma from "@/lib/db/prisma";
import {
  getErpUser,
  getActiveErpStore,
  canViewWebsiteOrders,
} from "@/lib/erp/context";
import { WEBSITE_ORDER_WHERE } from "@/lib/orders/orderSource";
import { expireStalePayLaterOrders } from "@/lib/services/paylater/cleanup";
import { processScheduledFeedbackMessages } from "@/lib/services/whatsapp/feedback";
import type { Prisma } from "@prisma/client";

export async function GET(request: Request) {
  try {
    const user = await getErpUser();
    if (!user || !canViewWebsiteOrders(user)) {
      return NextResponse.json({ error: "Unauthorized access to website orders" }, { status: 403 });
    }

    const storeContext = await getActiveErpStore();
    if (!storeContext) {
      return NextResponse.json({ error: "No active store context found" }, { status: 400 });
    }

    await expireStalePayLaterOrders();
    void processScheduledFeedbackMessages();

    const { searchParams } = new URL(request.url);
    const scope = searchParams.get("scope") || "all"; // "all" | "store"
    const status = searchParams.get("status") || "ALL";
    const orderType = searchParams.get("type") || "ALL";
    const query = searchParams.get("q")?.trim() || "";

    const storeId = storeContext.store.id;
    const countryCode = storeContext.store.countryCode;

    const conditions: Prisma.OrderWhereInput[] = [WEBSITE_ORDER_WHERE];

    if (scope === "store") {
      conditions.push({
        OR: [
          { assignedStoreId: storeId },
          { pickupStoreId: storeId },
          {
            assignedStoreId: null,
            country: countryCode,
          },
        ],
      });
    }

    if (status && status !== "ALL") {
      conditions.push({ status: status as any });
    }

    if (orderType === "DELIVERY" || orderType === "PICKUP") {
      conditions.push({ orderType });
    }

    if (query) {
      conditions.push({
        OR: [
          { orderNumber: { contains: query, mode: "insensitive" } },
          { customerName: { contains: query, mode: "insensitive" } },
          { customerPhone: { contains: query, mode: "insensitive" } },
          { customerEmail: { contains: query, mode: "insensitive" } },
        ],
      });
    }

    const ordersRaw = await prisma.order.findMany({
      where: { AND: conditions },
      include: {
        items: true,
        assignedStore: {
          select: { id: true, code: true, name: true },
        },
        pickupStore: {
          select: { id: true, code: true, name: true },
        },
      },
      orderBy: { createdAt: "desc" },
      take: 150,
    });

    const orders = ordersRaw.map((o) => {
      const addr: Record<string, any> = (o.shippingAddress as Record<string, any>) || {};
      return {
        id: o.id,
        orderNumber: o.orderNumber,
        orderType: o.orderType,
        status: o.status,
        paymentStatus: o.paymentStatus,
        fulfillmentStatus: o.fulfillmentStatus,
        paymentMethod: o.paymentMethod,
        customerName: o.customerName,
        customerPhone: o.customerPhone,
        customerEmail: o.customerEmail,
        country: o.country || "QA",
        currency: o.currency || "QAR",
        subtotal: Number(o.subtotal),
        discount: Number(o.discount),
        shipping: Number(o.shipping),
        tax: Number(o.tax),
        total: Number(o.total),
        city: addr.city || addr.area || "",
        area: addr.area || null,
        addressLine1: addr.addressLine1 || "",
        deliveryNotes: o.deliveryNotes,
        assignedStoreCode: o.assignedStore?.code || null,
        assignedStoreName: o.assignedStore?.name || null,
        pickupStoreName: o.pickupStore?.name || addr.storeName || null,
        pickupCode: o.pickupCode,
        carrierName: o.carrierName,
        trackingNumber: o.trackingNumber,
        acceptedAt: o.acceptedAt ? o.acceptedAt.toISOString() : null,
        inventoryDeductedAt: o.inventoryDeductedAt ? o.inventoryDeductedAt.toISOString() : null,
        isGift: o.isGift,
        giftMessage: o.giftMessage,
        hasGiftWrap: o.hasGiftWrap,
        giftWrapName: o.giftWrapName,
        createdAt: o.createdAt.toISOString(),
        itemsCount: o.items.reduce((sum, it) => sum + it.quantity, 0),
        items: o.items.map((it) => ({
          id: it.id,
          productName: it.productName,
          variantName: it.variantName,
          sku: it.sku,
          quantity: it.quantity,
          unitPrice: Number(it.unitPrice),
          total: Number(it.total),
        })),
      };
    });

    const summary = {
      totalCount: orders.length,
      pendingCount: orders.filter((o) =>
        ["PENDING", "CONFIRMED", "PROCESSING"].includes(o.status)
      ).length,
      completedCount: orders.filter((o) =>
        ["SHIPPED", "DELIVERED"].includes(o.status)
      ).length,
      totalRevenue: orders
        .filter((o) => o.status !== "CANCELLED" && o.status !== "REFUNDED")
        .reduce((sum, o) => sum + o.total, 0),
    };

    return NextResponse.json({
      success: true,
      store: storeContext.context,
      summary,
      orders,
    });
  } catch (error) {
    console.error("Failed to load ERP website orders:", error);
    return NextResponse.json(
      { error: "Failed to load website orders" },
      { status: 500 }
    );
  }
}
