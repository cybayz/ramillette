import prisma from "@/lib/db/prisma";
import { restoreStockForCancelledOrder } from "@/lib/inventory/inventoryService";
import { checkPayLaterPaymentStatus } from "@/lib/services/paylater";

let lastSweepAt = 0;
let activeSweepPromise: Promise<{ checked: number; cancelled: number; confirmed: number }> | null = null;

/**
 * Atomically cancels an unpaid PENDING PayLater order, restoring any reserved/deducted
 * inventory and reversing loyalty points earned/redeemed on that order.
 */
export async function cancelUnpaidPayLaterOrder(
  orderIdOrNumber: string,
  reason: string
): Promise<{ cancelled: boolean; reason?: string }> {
  const existing = await prisma.order.findFirst({
    where: {
      OR: [{ id: orderIdOrNumber }, { orderNumber: orderIdOrNumber }],
    },
    include: { items: true },
  });

  if (!existing) {
    return { cancelled: false, reason: "Order not found" };
  }

  if (existing.paymentMethod !== "PAYLATER") {
    return { cancelled: false, reason: "Not a PayLater order" };
  }

  if (existing.paymentStatus === "PAID") {
    return { cancelled: false, reason: "Order is already paid" };
  }

  if (existing.status !== "PENDING") {
    return { cancelled: false, reason: `Order status is ${existing.status}` };
  }

  const resolvedStoreId = existing.pickupStoreId || existing.assignedStoreId;

  await prisma.$transaction(async (tx) => {
    // Re-read inside transaction to avoid double-cancellation races
    const fresh = await tx.order.findUnique({
      where: { id: existing.id },
      include: { items: true },
    });

    if (!fresh || fresh.status !== "PENDING" || fresh.paymentStatus === "PAID") {
      return;
    }

    // 1. Restore store reservations / deducted inventory, or fallback product/country stock
    if (resolvedStoreId && (fresh.inventoryDeductedAt || fresh.inventoryReservedAt)) {
      for (const item of fresh.items) {
        if (!item.productId) continue;
        await restoreStockForCancelledOrder(
          {
            storeId: resolvedStoreId,
            productId: item.productId,
            variantId: item.variantId || null,
            quantity: item.quantity,
            referenceId: fresh.orderNumber,
            performedById: fresh.userId || null,
            reason,
            wasDeducted: Boolean(fresh.inventoryDeductedAt),
            wasReserved: Boolean(fresh.inventoryReservedAt),
          },
          tx
        );
      }
    } else if (!resolvedStoreId) {
      for (const item of fresh.items) {
        if (!item.productId) continue;
        if (item.variantId) {
          const vc = await tx.productVariantCountry.findUnique({
            where: {
              variantId_country: {
                variantId: item.variantId,
                country: fresh.country,
              },
            },
          });
          if (vc) {
            await tx.productVariantCountry.update({
              where: { id: vc.id },
              data: { stock: { increment: item.quantity } },
            });
          } else {
            await tx.productVariant.update({
              where: { id: item.variantId },
              data: { stock: { increment: item.quantity } },
            });
          }
        }

        const pc = await tx.productCountry.findUnique({
          where: {
            productId_country: {
              productId: item.productId,
              country: fresh.country,
            },
          },
        });
        if (pc) {
          await tx.productCountry.update({
            where: { id: pc.id },
            data: { stock: { increment: item.quantity } },
          });
        } else {
          await tx.product.update({
            where: { id: item.productId },
            data: { stock: { increment: item.quantity } },
          });
        }
      }
    }

    // 2. Reverse loyalty points redeemed or earned on this order
    if (fresh.userId && (fresh.pointsUsed > 0 || fresh.pointsEarned > 0)) {
      const userRecord = await tx.user.findUnique({
        where: { id: fresh.userId },
        select: { id: true, rewardPoints: true },
      });

      if (userRecord) {
        const netDelta = (fresh.pointsUsed || 0) - (fresh.pointsEarned || 0);
        const nextBalance = Math.max(0, userRecord.rewardPoints + netDelta);

        if (nextBalance !== userRecord.rewardPoints) {
          await tx.user.update({
            where: { id: userRecord.id },
            data: { rewardPoints: nextBalance },
          });

          if (fresh.pointsUsed > 0) {
            await tx.rewardPointTransaction.create({
              data: {
                userId: userRecord.id,
                orderId: fresh.id,
                points: fresh.pointsUsed,
                balanceAfter: nextBalance,
                type: "REFUNDED",
                description: `Restored ${fresh.pointsUsed} points from cancelled PayLater order ${fresh.orderNumber}`,
                country: fresh.country,
              },
            });
          }

          if (fresh.pointsEarned > 0) {
            await tx.rewardPointTransaction.create({
              data: {
                userId: userRecord.id,
                orderId: fresh.id,
                points: -fresh.pointsEarned,
                balanceAfter: nextBalance,
                type: "ADJUSTMENT",
                description: `Reversed ${fresh.pointsEarned} pending points from cancelled PayLater order ${fresh.orderNumber}`,
                country: fresh.country,
              },
            });
          }
        }
      }
    }

    // 3. Cancel order and mark payment failed
    const updatedNotes = [fresh.adminNotes, reason].filter(Boolean).join(" | ");
    await tx.order.update({
      where: { id: fresh.id },
      data: {
        status: "CANCELLED",
        paymentStatus: "FAILED",
        adminNotes: updatedNotes,
      },
    });
  });

  return { cancelled: true };
}

/**
 * Checks unpaid PENDING PayLater orders older than `maxAgeMinutes` (default 65m,
 * matching PayLater's 60m payment link expiry) and either confirms paid ones or
 * auto-cancels & restores inventory for expired ones.
 */
export async function expireStalePayLaterOrders(
  maxAgeMinutes = 65,
  force = false
): Promise<{ checked: number; cancelled: number; confirmed: number }> {
  const now = Date.now();
  if (!force && now - lastSweepAt < 120_000) {
    return { checked: 0, cancelled: 0, confirmed: 0 };
  }
  if (activeSweepPromise) {
    return activeSweepPromise;
  }

  activeSweepPromise = (async () => {
    lastSweepAt = Date.now();
    let checked = 0;
    let cancelled = 0;
    let confirmed = 0;

    try {
      const cutoff = new Date(Date.now() - maxAgeMinutes * 60 * 1000);
      const staleOrders = await prisma.order.findMany({
        where: {
          paymentMethod: "PAYLATER",
          paymentStatus: "PENDING",
          status: "PENDING",
          createdAt: { lte: cutoff },
        },
        select: { id: true, orderNumber: true },
        orderBy: { createdAt: "asc" },
        take: 20,
      });

      for (const ord of staleOrders) {
        checked++;
        let isPaid = false;
        try {
          const plStatus = await checkPayLaterPaymentStatus(ord.orderNumber);
          if (plStatus.status === 2) {
            isPaid = true;
            await prisma.order.update({
              where: { id: ord.id },
              data: { paymentStatus: "PAID", status: "CONFIRMED" },
            });
            confirmed++;
          }
        } catch {
          // If PayLater lookup fails or order was never initiated, proceed to expire
        }

        if (!isPaid) {
          const res = await cancelUnpaidPayLaterOrder(
            ord.id,
            `Auto-cancelled: PayLater payment expired without completion (>${maxAgeMinutes} mins)`
          );
          if (res.cancelled) cancelled++;
        }
      }
    } catch (err) {
      console.warn("[PayLater Cleanup] Failed expiring stale orders:", err);
    } finally {
      activeSweepPromise = null;
    }

    return { checked, cancelled, confirmed };
  })();

  return activeSweepPromise;
}
