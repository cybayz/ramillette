import { NextResponse } from "next/server";
import prisma from "@/lib/db/prisma";
import {
  getErpUser,
  getActiveErpStore,
  canManageWebsiteOrders,
} from "@/lib/erp/context";
import { recordAuditLog } from "@/lib/audit/auditLogger";
import {
  deductStockForOrderAcceptance,
  restoreStockForCancelledOrder,
  findOptimalFulfillmentStore,
} from "@/lib/inventory/inventoryService";
import { handleOrderMarkedDelivered } from "@/lib/services/whatsapp/feedback";
import { ALLOWED_PAYMENT_STATUSES } from "@/lib/orders/paymentCollection";

interface Props {
  params: Promise<{ id: string }>;
}

const ALLOWED_STATUSES = [
  "PENDING",
  "CONFIRMED",
  "PROCESSING",
  "SHIPPED",
  "DELIVERED",
  "CANCELLED",
] as const;

export async function PATCH(request: Request, { params }: Props) {
  try {
    const user = await getErpUser();
    if (!user || !canManageWebsiteOrders(user)) {
      return NextResponse.json(
        { error: "Unauthorized: Website order update permission required" },
        { status: 403 }
      );
    }

    const storeContext = await getActiveErpStore();
    const { id } = await params;
    const body = await request.json();
    const { status, paymentStatus, carrierName, trackingNumber, trackingUrl } = body;

    if (status && !ALLOWED_STATUSES.includes(status)) {
      return NextResponse.json({ error: "Invalid order status" }, { status: 400 });
    }
    if (paymentStatus && !ALLOWED_PAYMENT_STATUSES.includes(paymentStatus)) {
      return NextResponse.json({ error: "Invalid payment status" }, { status: 400 });
    }

    const existing = await prisma.order.findUnique({
      where: { id },
      include: { items: true },
    });

    if (!existing) {
      return NextResponse.json({ error: "Order not found" }, { status: 404 });
    }

    const targetStatus = status || existing.status;
    const isAcceptingOrder =
      ["CONFIRMED", "PROCESSING", "SHIPPED", "DELIVERED"].includes(targetStatus) &&
      !existing.inventoryDeductedAt &&
      existing.status !== "CANCELLED";
    const isCancellingOrder =
      targetStatus === "CANCELLED" && existing.status !== "CANCELLED";

    let targetStoreId =
      existing.assignedStoreId || existing.pickupStoreId || storeContext?.store.id || null;

    if ((isAcceptingOrder || isCancellingOrder) && !targetStoreId) {
      const shippingAddr: Record<string, any> =
        (existing.shippingAddress as Record<string, any>) || {};
      const optimal = await findOptimalFulfillmentStore({
        countryCode: existing.country || "QA",
        cityName: shippingAddr.city || null,
        areaName: shippingAddr.area || null,
        items: existing.items
          .filter((it) => Boolean(it.productId))
          .map((it) => ({
            productId: it.productId!,
            variantId: it.variantId || null,
            quantity: it.quantity,
          })),
      });
      targetStoreId = optimal?.storeId || null;
    }

    const dataToUpdate: Record<string, any> = {
      ...(status ? { status } : {}),
      ...(paymentStatus ? { paymentStatus } : {}),
      ...(carrierName !== undefined
        ? { carrierName: carrierName ? String(carrierName).trim() : null }
        : {}),
      ...(trackingNumber !== undefined
        ? { trackingNumber: trackingNumber ? String(trackingNumber).trim() : null }
        : {}),
      ...(trackingUrl !== undefined
        ? { trackingUrl: trackingUrl ? String(trackingUrl).trim() : null }
        : {}),
    };

    if (isAcceptingOrder) {
      dataToUpdate.acceptedAt = existing.acceptedAt || new Date();
      dataToUpdate.inventoryDeductedAt = new Date();
      if (targetStoreId && !existing.assignedStoreId) {
        dataToUpdate.assignedStoreId = targetStoreId;
      }
    } else if (isCancellingOrder) {
      dataToUpdate.inventoryDeductedAt = null;
      dataToUpdate.inventoryReservedAt = null;
    }

    if (targetStatus === "SHIPPED") {
      dataToUpdate.shippedAt = existing.shippedAt || new Date();
      dataToUpdate.fulfillmentStatus = "FULFILLED";
    } else if (targetStatus === "DELIVERED") {
      dataToUpdate.fulfillmentStatus = "FULFILLED";
      dataToUpdate.deliveredAt = existing.deliveredAt || new Date();
      if (existing.orderType === "PICKUP") {
        dataToUpdate.pickedUpAt = existing.pickedUpAt || new Date();
      }
    }

    const updated = await prisma.$transaction(async (tx) => {
      if (isAcceptingOrder && targetStoreId) {
        for (const item of existing.items) {
          if (!item.productId) continue;
          await deductStockForOrderAcceptance(
            {
              storeId: targetStoreId,
              productId: item.productId,
              variantId: item.variantId || null,
              quantity: item.quantity,
              referenceId: existing.orderNumber,
              performedById: user.id,
              wasReserved: Boolean(existing.inventoryReservedAt),
            },
            tx
          );
        }
      } else if (
        isCancellingOrder &&
        targetStoreId &&
        (existing.inventoryDeductedAt || existing.inventoryReservedAt)
      ) {
        for (const item of existing.items) {
          if (!item.productId) continue;
          await restoreStockForCancelledOrder(
            {
              storeId: targetStoreId,
              productId: item.productId,
              variantId: item.variantId || null,
              quantity: item.quantity,
              referenceId: existing.orderNumber,
              performedById: user.id,
              wasDeducted: Boolean(existing.inventoryDeductedAt),
              wasReserved: Boolean(existing.inventoryReservedAt),
            },
            tx
          );
        }
      }

      return tx.order.update({
        where: { id },
        data: dataToUpdate,
        include: { items: true },
      });
    });

    await recordAuditLog({
      userId: user.id,
      userEmail: user.email,
      userName: `${user.firstName || ""} ${user.lastName || ""}`.trim() || user.email,
      action: "WEBSITE_ORDER_STATUS_UPDATE",
      entity: "ORDER",
      entityId: updated.id,
      storeId: targetStoreId || undefined,
      summary: `Updated website order #${updated.orderNumber} status to ${updated.status}`,
      oldValue: { status: existing.status, paymentStatus: existing.paymentStatus },
      newValue: { status: updated.status, paymentStatus: updated.paymentStatus },
    });

    if (existing.status !== "DELIVERED" && updated.status === "DELIVERED") {
      try {
        await handleOrderMarkedDelivered(updated.id, updated.deliveredAt || new Date());
      } catch (waErr) {
        console.warn("Non-blocking ERP WhatsApp feedback trigger error:", waErr);
      }
    }

    return NextResponse.json({
      success: true,
      order: updated,
    });
  } catch (error: any) {
    console.error("ERP website order update error:", error);
    return NextResponse.json(
      { error: error?.message || "Failed to update website order" },
      { status: 500 }
    );
  }
}
