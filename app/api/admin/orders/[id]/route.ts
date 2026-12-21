import { NextResponse } from "next/server";
import prisma from "@/lib/db/prisma";
import { getSession, isAdminRole } from "@/lib/auth/session";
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

export async function PATCH(request: Request, { params }: Props) {
  try {
    const session = await getSession();
    if (!session || !isAdminRole(session.role)) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 403 });
    }

    const { id } = await params;
    const existingOrder = await prisma.order.findUnique({
      where: { id },
      include: { items: true },
    });

    if (!existingOrder) {
      return NextResponse.json({ error: "Order not found" }, { status: 404 });
    }

    const body = await request.json();
    const {
      status,
      paymentStatus,
      fulfillmentStatus,
      trackingNumber,
      trackingUrl,
      carrierName,
      shippedAt,
      pickedUpAt,
      pickupDate,
      adminNotes,
    } = body;

    const dataToUpdate: any = {};
    if (status) dataToUpdate.status = status;
    if (paymentStatus) {
      if (!ALLOWED_PAYMENT_STATUSES.includes(paymentStatus)) {
        return NextResponse.json({ error: "Invalid payment status" }, { status: 400 });
      }
      dataToUpdate.paymentStatus = paymentStatus;
    }
    if (fulfillmentStatus) dataToUpdate.fulfillmentStatus = fulfillmentStatus;
    if (adminNotes !== undefined) dataToUpdate.adminNotes = adminNotes ? String(adminNotes).trim() : null;
    if (trackingNumber !== undefined) dataToUpdate.trackingNumber = trackingNumber ? trackingNumber.trim() : null;
    if (trackingUrl !== undefined) dataToUpdate.trackingUrl = trackingUrl ? trackingUrl.trim() : null;
    if (carrierName !== undefined) dataToUpdate.carrierName = carrierName ? carrierName.trim() : null;
    if (shippedAt !== undefined) {
      dataToUpdate.shippedAt = shippedAt ? new Date(shippedAt) : null;
    } else if (status === "SHIPPED") {
      dataToUpdate.shippedAt = new Date();
      dataToUpdate.fulfillmentStatus = "FULFILLED";
    }
    if (pickedUpAt !== undefined) {
      dataToUpdate.pickedUpAt = pickedUpAt ? new Date(pickedUpAt) : null;
      if (pickedUpAt) {
        dataToUpdate.status = "DELIVERED";
        dataToUpdate.fulfillmentStatus = "FULFILLED";
        dataToUpdate.deliveredAt = existingOrder.deliveredAt || new Date();
      }
    } else if (status === "DELIVERED" && !dataToUpdate.pickedUpAt) {
      // If marking as delivered and order is pickup, set pickedUpAt
      dataToUpdate.pickedUpAt = new Date();
      dataToUpdate.deliveredAt = existingOrder.deliveredAt || new Date();
    } else if (dataToUpdate.status === "DELIVERED") {
      dataToUpdate.deliveredAt = existingOrder.deliveredAt || new Date();
    }
    if (pickupDate) {
      dataToUpdate.pickupDate = new Date(pickupDate);
    }

    const targetStatus = dataToUpdate.status || existingOrder.status;
    const isAcceptingOrder =
      ["CONFIRMED", "PROCESSING", "SHIPPED", "DELIVERED"].includes(targetStatus) &&
      !existingOrder.inventoryDeductedAt &&
      existingOrder.status !== "CANCELLED";
    const isCancellingOrder =
      targetStatus === "CANCELLED" && existingOrder.status !== "CANCELLED";

    // Resolve processing store if accepting an order without an assigned store
    let resolvedStoreId = existingOrder.assignedStoreId || existingOrder.pickupStoreId || null;
    if ((isAcceptingOrder || isCancellingOrder) && !resolvedStoreId) {
      const shippingAddr: Record<string, any> =
        (existingOrder.shippingAddress as Record<string, any>) || {};
      const optimal = await findOptimalFulfillmentStore({
        countryCode: existingOrder.country || "QA",
        cityName: shippingAddr.city || null,
        areaName: shippingAddr.area || null,
        items: existingOrder.items
          .filter((it) => Boolean(it.productId))
          .map((it) => ({
            productId: it.productId!,
            variantId: it.variantId || null,
            quantity: it.quantity,
          })),
      });
      resolvedStoreId = optimal?.storeId || null;
    }

    if (isAcceptingOrder) {
      dataToUpdate.acceptedAt = existingOrder.acceptedAt || new Date();
      dataToUpdate.inventoryDeductedAt = new Date();
      if (resolvedStoreId && !existingOrder.assignedStoreId) {
        dataToUpdate.assignedStoreId = resolvedStoreId;
      }
    } else if (isCancellingOrder) {
      dataToUpdate.inventoryDeductedAt = null;
      dataToUpdate.inventoryReservedAt = null;
    }

    let updated;
    try {
      updated = await prisma.$transaction(async (tx) => {
        if (isAcceptingOrder && resolvedStoreId) {
          for (const item of existingOrder.items) {
            if (!item.productId) continue;
            await deductStockForOrderAcceptance(
              {
                storeId: resolvedStoreId,
                productId: item.productId,
                variantId: item.variantId || null,
                quantity: item.quantity,
                referenceId: existingOrder.orderNumber,
                performedById: session.userId,
                wasReserved: Boolean(existingOrder.inventoryReservedAt),
              },
              tx
            );
          }
        } else if (
          isCancellingOrder &&
          resolvedStoreId &&
          (existingOrder.inventoryDeductedAt || existingOrder.inventoryReservedAt)
        ) {
          for (const item of existingOrder.items) {
            if (!item.productId) continue;
            await restoreStockForCancelledOrder(
              {
                storeId: resolvedStoreId,
                productId: item.productId,
                variantId: item.variantId || null,
                quantity: item.quantity,
                referenceId: existingOrder.orderNumber,
                performedById: session.userId,
                wasDeducted: Boolean(existingOrder.inventoryDeductedAt),
                wasReserved: Boolean(existingOrder.inventoryReservedAt),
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
    } catch (prismaErr: any) {
      console.warn("Prisma update failed, applying raw SQL fallback:", prismaErr?.message);
      await prisma.$executeRawUnsafe(
        `UPDATE "Order" SET 
          "status" = COALESCE($1::"OrderStatus", "status"),
          "paymentStatus" = COALESCE($2::"PaymentStatus", "paymentStatus"),
          "fulfillmentStatus" = COALESCE($3::"FulfillmentStatus", "fulfillmentStatus"),
          "carrierName" = $4,
          "trackingNumber" = $5,
          "trackingUrl" = $6,
          "shippedAt" = $7,
          "adminNotes" = COALESCE($8, "adminNotes"),
          "updatedAt" = NOW()
        WHERE "id" = $9`,
        dataToUpdate.status || null,
        dataToUpdate.paymentStatus || null,
        dataToUpdate.fulfillmentStatus || null,
        dataToUpdate.carrierName || null,
        dataToUpdate.trackingNumber || null,
        dataToUpdate.trackingUrl || null,
        dataToUpdate.shippedAt || null,
        dataToUpdate.adminNotes !== undefined ? dataToUpdate.adminNotes : null,
        id
      );
      updated = await prisma.order.findUnique({
        where: { id },
        include: { items: true },
      });
    }

    if (updated) {
      await recordAuditLog({
        userId: session.userId,
        userEmail: session.email,
        userName: session.name || session.email,
        action: "ORDER_STATUS_UPDATE",
        entity: "ORDER",
        entityId: updated.id,
        summary: `Updated order #${updated.orderNumber} status to "${updated.status}" (Fulfillment: ${updated.fulfillmentStatus})`,
        newValue: {
          orderNumber: updated.orderNumber,
          status: updated.status,
          paymentStatus: updated.paymentStatus,
          fulfillmentStatus: updated.fulfillmentStatus,
          carrierName: updated.carrierName,
          trackingNumber: updated.trackingNumber,
        },
      });

      if (existingOrder.status !== "DELIVERED" && updated.status === "DELIVERED") {
        try {
          await handleOrderMarkedDelivered(updated.id, updated.deliveredAt || new Date());
        } catch (waErr) {
          console.warn("Non-blocking WhatsApp feedback trigger error:", waErr);
        }
      }
    }

    return NextResponse.json(updated);
  } catch (error) {
    console.error("Admin order update error:", error);
    return NextResponse.json(
      { error: "Failed to update order" },
      { status: 500 }
    );
  }
}

export async function GET(request: Request, { params }: Props) {
  try {
    const session = await getSession();
    if (!session || !isAdminRole(session.role)) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 403 });
    }

    const { id } = await params;
    const order = await prisma.order.findUnique({
      where: { id },
      include: {
        items: true,
      },
    });

    if (!order) {
      return NextResponse.json({ error: "Order not found" }, { status: 404 });
    }

    return NextResponse.json(order);
  } catch (error) {
    console.error("Admin order fetch error:", error);
    return NextResponse.json(
      { error: "Failed to fetch order" },
      { status: 500 }
    );
  }
}
