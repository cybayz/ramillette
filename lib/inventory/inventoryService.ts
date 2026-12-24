import prisma from "@/lib/db/prisma";
import { Prisma, InventoryTransactionType } from "@prisma/client";

export interface StockCheckItem {
  productId: string;
  variantId?: string | null;
  quantity: number;
}

export interface StockMutationParams {
  storeId: string;
  productId: string;
  variantId?: string | null;
  quantity: number;
  referenceType?: string;
  referenceId?: string;
  performedById?: string | null;
  reason?: string | null;
}

/**
 * Ensures a StoreInventory record exists for a product/variant in a store.
 * Creates it with zero quantity if missing.
 */
export async function getOrCreateStoreInventory(
  storeId: string,
  productId: string,
  variantId?: string | null,
  tx: Prisma.TransactionClient = prisma
) {
  // If variantId is undefined or null, we look for variantId = null
  let existing = await tx.storeInventory.findFirst({
    where: {
      storeId,
      productId,
      variantId: variantId || null,
    },
  });

  if (!existing) {
    existing = await tx.storeInventory.create({
      data: {
        storeId,
        productId,
        variantId: variantId || null,
        quantity: 0,
        reservedQuantity: 0,
        availableQuantity: 0,
        damagedQuantity: 0,
        lowStockThreshold: 10,
      },
    });
  }

  return existing;
}

/**
 * Atomically reserves stock for an incoming online order at a specific store.
 * Throws an error if availableQuantity is insufficient.
 */
export async function reserveStockForOrder(
  params: StockMutationParams,
  tx: Prisma.TransactionClient = prisma
) {
  const { storeId, productId, variantId, quantity, referenceId, performedById } = params;

  const inv = await getOrCreateStoreInventory(storeId, productId, variantId, tx);

  if (inv.availableQuantity < quantity) {
    throw new Error(
      `Insufficient available stock for product ${productId} in store ${storeId}. Required: ${quantity}, Available: ${inv.availableQuantity}`
    );
  }

  const updated = await tx.storeInventory.update({
    where: { id: inv.id },
    data: {
      reservedQuantity: { increment: quantity },
      availableQuantity: { decrement: quantity },
    },
  });

  await tx.inventoryTransaction.create({
    data: {
      storeId,
      productId,
      variantId: variantId || null,
      type: InventoryTransactionType.ONLINE_ORDER_RESERVATION,
      quantity: -quantity,
      previousQuantity: inv.quantity,
      newQuantity: inv.quantity,
      referenceType: "ORDER",
      referenceId: referenceId || null,
      performedById: performedById || null,
      reason: `Reserved ${quantity} units for online order #${referenceId || "N/A"}`,
    },
  });

  return updated;
}

/**
 * Releases reserved stock if an online order is rejected or cancelled.
 */
export async function releaseStockReservation(
  params: StockMutationParams,
  tx: Prisma.TransactionClient = prisma
) {
  const { storeId, productId, variantId, quantity, referenceId, performedById, reason } = params;

  const inv = await getOrCreateStoreInventory(storeId, productId, variantId, tx);

  const releaseQty = Math.min(inv.reservedQuantity, quantity);

  const updated = await tx.storeInventory.update({
    where: { id: inv.id },
    data: {
      reservedQuantity: { decrement: releaseQty },
      availableQuantity: { increment: releaseQty },
    },
  });

  await tx.inventoryTransaction.create({
    data: {
      storeId,
      productId,
      variantId: variantId || null,
      type: InventoryTransactionType.ONLINE_ORDER_CANCELLED,
      quantity: releaseQty,
      previousQuantity: inv.quantity,
      newQuantity: inv.quantity,
      referenceType: "ORDER",
      referenceId: referenceId || null,
      performedById: performedById || null,
      reason: reason || `Released reservation of ${releaseQty} units for order #${referenceId || "N/A"}`,
    },
  });

  await syncWebsiteStockForStoreItem(storeId, productId, variantId, tx);

  return updated;
}

/**
 * Deducts physical stock when an online order is accepted.
 * If stock was already reserved during checkout (`wasReserved = true`), converts that reservation
 * into a physical deduction without reducing availableQuantity twice.
 * Otherwise deducts both physical quantity and availableQuantity atomically.
 */
export async function deductStockForOrderAcceptance(
  params: StockMutationParams & { wasReserved: boolean },
  tx: Prisma.TransactionClient = prisma
) {
  const { storeId, productId, variantId, quantity, referenceId, performedById, reason, wasReserved } = params;

  const inv = await getOrCreateStoreInventory(storeId, productId, variantId, tx);

  const releaseReserved = wasReserved ? Math.min(Math.max(0, inv.reservedQuantity), quantity) : 0;
  const directAvailDeduction = quantity - releaseReserved;

  const updated = await tx.storeInventory.update({
    where: { id: inv.id },
    data: {
      quantity: { decrement: quantity },
      ...(releaseReserved > 0 ? { reservedQuantity: { decrement: releaseReserved } } : {}),
      ...(directAvailDeduction > 0 ? { availableQuantity: { decrement: directAvailDeduction } } : {}),
    },
  });

  await tx.inventoryTransaction.create({
    data: {
      storeId,
      productId,
      variantId: variantId || null,
      type: InventoryTransactionType.ONLINE_ORDER,
      quantity: -quantity,
      previousQuantity: inv.quantity,
      newQuantity: inv.quantity - quantity,
      referenceType: "ORDER",
      referenceId: referenceId || null,
      performedById: performedById || null,
      reason: reason || `Accepted & deducted stock for online order #${referenceId || "N/A"}`,
    },
  });

  await syncWebsiteStockForStoreItem(storeId, productId, variantId, tx);

  return updated;
}

/**
 * Restores physical stock or releases reservation when an online order is cancelled.
 */
export async function restoreStockForCancelledOrder(
  params: StockMutationParams & { wasDeducted: boolean; wasReserved: boolean },
  tx: Prisma.TransactionClient = prisma
) {
  const { storeId, productId, variantId, quantity, referenceId, performedById, reason, wasDeducted, wasReserved } = params;

  if (wasDeducted) {
    const inv = await getOrCreateStoreInventory(storeId, productId, variantId, tx);
    const updated = await tx.storeInventory.update({
      where: { id: inv.id },
      data: {
        quantity: { increment: quantity },
        availableQuantity: { increment: quantity },
      },
    });

    await tx.inventoryTransaction.create({
      data: {
        storeId,
        productId,
        variantId: variantId || null,
        type: InventoryTransactionType.ONLINE_ORDER_CANCELLED,
        quantity,
        previousQuantity: inv.quantity,
        newQuantity: inv.quantity + quantity,
        referenceType: "ORDER",
        referenceId: referenceId || null,
        performedById: performedById || null,
        reason: reason || `Restored ${quantity} units from cancelled order #${referenceId || "N/A"}`,
      },
    });

    await syncWebsiteStockForStoreItem(storeId, productId, variantId, tx);

    return updated;
  }

  if (wasReserved) {
    return releaseStockReservation(params, tx);
  }

  return getOrCreateStoreInventory(storeId, productId, variantId, tx);
}

/**
 * Fulfills an order upon shipment:
 * Converts reserved quantity into a permanent physical deduction.
 */
export async function fulfillReservedStock(
  params: StockMutationParams,
  tx: Prisma.TransactionClient = prisma
) {
  const { storeId, productId, variantId, quantity, referenceId, performedById } = params;

  const inv = await getOrCreateStoreInventory(storeId, productId, variantId, tx);

  const updated = await tx.storeInventory.update({
    where: { id: inv.id },
    data: {
      quantity: { decrement: quantity },
      reservedQuantity: { decrement: quantity },
    },
  });

  await tx.inventoryTransaction.create({
    data: {
      storeId,
      productId,
      variantId: variantId || null,
      type: InventoryTransactionType.ONLINE_ORDER,
      quantity: -quantity,
      previousQuantity: inv.quantity,
      newQuantity: inv.quantity - quantity,
      referenceType: "ORDER",
      referenceId: referenceId || null,
      performedById: performedById || null,
      reason: `Shipped ${quantity} units for online order #${referenceId || "N/A"}`,
    },
  });

  return updated;
}

/**
 * Records an immediate physical sale at the in-store POS register.
 * Atomically checks available stock, decrements quantity & availableQuantity,
 * and logs a SALE transaction.
 */
export async function recordPosSale(
  params: StockMutationParams,
  tx: Prisma.TransactionClient = prisma
) {
  const { storeId, productId, variantId, quantity, referenceId, performedById } = params;

  const inv = await getOrCreateStoreInventory(storeId, productId, variantId, tx);

  if (inv.availableQuantity < quantity) {
    throw new Error(
      `Insufficient available stock for physical sale in store ${storeId}. Required: ${quantity}, Available: ${inv.availableQuantity}`
    );
  }

  const updated = await tx.storeInventory.update({
    where: { id: inv.id },
    data: {
      quantity: { decrement: quantity },
      availableQuantity: { decrement: quantity },
    },
  });

  await tx.inventoryTransaction.create({
    data: {
      storeId,
      productId,
      variantId: variantId || null,
      type: InventoryTransactionType.SALE,
      quantity: -quantity,
      previousQuantity: inv.quantity,
      newQuantity: inv.quantity - quantity,
      referenceType: "POS_SALE",
      referenceId: referenceId || null,
      performedById: performedById || null,
      reason: `POS sale receipt #${referenceId || "N/A"}`,
    },
  });

  await syncWebsiteStockForStoreItem(storeId, productId, variantId, tx);

  return updated;
}

/**
 * Manually adjusts stock (Damage, Loss, Manual Correction, or Audit).
 */
export async function adjustStock(
  params: {
    storeId: string;
    productId: string;
    variantId?: string | null;
    quantityDelta: number; // positive or negative
    type: InventoryTransactionType;
    reason: string;
    performedById?: string | null;
  },
  tx: Prisma.TransactionClient = prisma
) {
  const { storeId, productId, variantId, quantityDelta, type, reason, performedById } = params;

  const inv = await getOrCreateStoreInventory(storeId, productId, variantId, tx);

  const newPhysical = Math.max(0, inv.quantity + quantityDelta);
  const newAvailable = Math.max(0, newPhysical - inv.reservedQuantity);

  const updated = await tx.storeInventory.update({
    where: { id: inv.id },
    data: {
      quantity: newPhysical,
      availableQuantity: newAvailable,
    },
  });

  await tx.inventoryTransaction.create({
    data: {
      storeId,
      productId,
      variantId: variantId || null,
      type,
      quantity: quantityDelta,
      previousQuantity: inv.quantity,
      newQuantity: newPhysical,
      referenceType: "MANUAL_ADJUSTMENT",
      performedById: performedById || null,
      reason,
    },
  });

  await tx.auditLog.create({
    data: {
      userId: performedById || null,
      action: "STOCK_ADJUSTMENT",
      entity: "STORE_INVENTORY",
      entityId: inv.id,
      storeId,
      oldValue: { quantity: inv.quantity, available: inv.availableQuantity },
      newValue: {
        summary: `Adjusted inventory by ${quantityDelta > 0 ? `+${quantityDelta}` : quantityDelta} units (${type}: ${reason})`,
        quantityDelta,
        previousQuantity: inv.quantity,
        newQuantity: newPhysical,
        type,
        reason,
      },
    },
  });

  await syncWebsiteStockForStoreItem(storeId, productId, variantId, tx);

  return updated;
}

/**
 * Synchronizes Website & Admin catalog stock (`ProductVariantCountry`, `ProductCountry`,
 * and base `ProductVariant` / `Product` when store belongs to Qatar / primary catalog)
 * directly from summed `availableQuantity` of active non-deleted stores in that country.
 */
export async function syncWebsiteStockForStoreItem(
  storeId: string,
  productId: string,
  variantId?: string | null,
  tx: Prisma.TransactionClient = prisma
) {
  const store = await tx.store.findUnique({
    where: { id: storeId },
    select: { countryCode: true },
  });
  if (!store) return;

  const countryCode = store.countryCode.toUpperCase();

  if (variantId) {
    const varSum = await tx.storeInventory.aggregate({
      where: {
        productId,
        variantId,
        store: { countryCode, active: true, deletedAt: null },
      },
      _sum: { availableQuantity: true },
    });
    const avail = Math.max(0, varSum._sum.availableQuantity ?? 0);

    await tx.productVariantCountry.updateMany({
      where: { variantId, country: countryCode },
      data: { stock: avail },
    });
    if (countryCode === "QA") {
      await tx.productVariant.update({
        where: { id: variantId },
        data: { stock: avail },
      });
    }
  }

  const variantCount = await tx.productVariant.count({
    where: { productId, active: true },
  });

  const prodSum = await tx.storeInventory.aggregate({
    where: {
      productId,
      variantId: variantCount > 0 ? { not: null } : null,
      store: { countryCode, active: true, deletedAt: null },
    },
    _sum: { availableQuantity: true },
  });
  const totalAvail = Math.max(0, prodSum._sum.availableQuantity ?? 0);

  await tx.productCountry.updateMany({
    where: { productId, country: countryCode },
    data: { stock: totalAvail },
  });
  if (countryCode === "QA") {
    await tx.product.update({
      where: { id: productId },
      data: { stock: totalAvail },
    });
  }
}

/**
 * Smart Order Fulfillment Routing:
 * Finds the optimal store to fulfill an online order.
 * Prioritizes stores in the customer's region/city that have sufficient available stock for ALL items.
 */
export async function findOptimalFulfillmentStore(params: {
  countryCode: string;
  cityName?: string | null;
  areaName?: string | null;
  customerLat?: number | null;
  customerLng?: number | null;
  items: StockCheckItem[];
}): Promise<{ storeId: string; storeName: string } | null> {
  const { countryCode, cityName, areaName, customerLat, customerLng, items } = params;

  // 1. Fetch eligible non-deleted fulfillment stores in this country
  const stores = await prisma.store.findMany({
    where: {
      countryCode: countryCode.toUpperCase(),
      active: true,
      deletedAt: null,
      isFulfillmentCenter: true,
    },
    include: {
      region: true,
    },
    orderBy: [
      { priority: "desc" },
      { createdAt: "asc" },
    ],
  });

  if (stores.length === 0) return null;

  const normArea = areaName?.trim().toLowerCase() || "";
  const normCity = cityName?.trim().toLowerCase() || "";

  const scoreStoreLocation = (store: (typeof stores)[number]): number => {
    let score = 0;
    const zones = (store.serviceAreas || "")
      .split(/[,;\n]+/)
      .map((z) => z.trim().toLowerCase())
      .filter(Boolean);
    const region = (store.region?.name || "").toLowerCase();
    const addr = (store.address || "").toLowerCase();
    const sName = (store.name || "").toLowerCase();

    if (normArea) {
      if (zones.some((z) => z === normArea || z.includes(normArea) || normArea.includes(z))) {
        score += 100;
      } else if (region.includes(normArea) || normArea.includes(region)) {
        score += 60;
      } else if (addr.includes(normArea) || sName.includes(normArea)) {
        score += 30;
      }
    }

    if (normCity) {
      if (zones.some((z) => z === normCity || z.includes(normCity) || normCity.includes(z))) {
        score += 80;
      } else if (region.includes(normCity) || normCity.includes(region)) {
        score += 50;
      } else if (addr.includes(normCity) || sName.includes(normCity)) {
        score += 25;
      }
    }

    return score;
  };

  // Prioritize stores closest by GPS coordinates (when available), then area/city score, then priority
  const hasCustomerCoords =
    typeof customerLat === "number" &&
    typeof customerLng === "number" &&
    Number.isFinite(customerLat) &&
    Number.isFinite(customerLng);

  const haversineDeg = (s: (typeof stores)[number]) => {
    if (!hasCustomerCoords || s.latitude === null || s.longitude === null) {
      return Number.POSITIVE_INFINITY;
    }
    const dLat = ((s.latitude - customerLat!) * Math.PI) / 180;
    const dLng = ((s.longitude - customerLng!) * Math.PI) / 180;
    const a =
      Math.sin(dLat / 2) ** 2 +
      Math.cos((customerLat! * Math.PI) / 180) *
        Math.cos((s.latitude * Math.PI) / 180) *
        Math.sin(dLng / 2) ** 2;
    return 6371 * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  };

  const sortedCandidates = [...stores].sort((a, b) => {
    if (hasCustomerCoords) {
      const distDiff = haversineDeg(a) - haversineDeg(b);
      if (Number.isFinite(distDiff) && Math.abs(distDiff) > 0.25) {
        return distDiff;
      }
    }
    const scoreDiff = scoreStoreLocation(b) - scoreStoreLocation(a);
    if (scoreDiff !== 0) return scoreDiff;
    return b.priority - a.priority;
  });

  // 2. Check each candidate store for sufficient inventory of ALL items
  for (const store of sortedCandidates) {
    let allAvailable = true;

    for (const item of items) {
      const inv = await prisma.storeInventory.findFirst({
        where: {
          storeId: store.id,
          productId: item.productId,
          variantId: item.variantId || null,
        },
      });

      if (!inv || inv.availableQuantity < item.quantity) {
        allAvailable = false;
        break;
      }
    }

    if (allAvailable) {
      return {
        storeId: store.id,
        storeName: store.name,
      };
    }
  }

  // Fallback: If no single store has full stock, return the highest priority store in the country
  // (Order will be marked AWAITING_STOCK or require partial transfer)
  return {
    storeId: sortedCandidates[0].id,
    storeName: sortedCandidates[0].name,
  };
}

/**
 * Seeds or syncs StoreInventory & ProductVariantCountry records for a product and its variants
 * across active non-deleted ERP branches so POS, Store Inventory, and Online Fulfillment stay aligned.
 */
export async function seedStoreInventoryForProduct(
  params: {
    storeId?: string | null;
    productId: string;
    productName: string;
    productStock: number;
    variants: Array<{
      id: string;
      price: number;
      compareAtPrice: number | null;
      stock: number;
      active: boolean;
    }>;
    performedById?: string | null;
    syncExistingTarget?: boolean;
  },
  tx: Prisma.TransactionClient = prisma
) {
  const {
    storeId,
    productId,
    productName,
    productStock,
    variants,
    performedById,
    syncExistingTarget = false,
  } = params;

  const activeStores = await tx.store.findMany({
    where: { active: true, deletedAt: null },
    orderBy: [{ countryCode: "asc" }, { priority: "desc" }, { code: "asc" }],
  });

  if (activeStores.length === 0) return null;

  const targetStore =
    (storeId ? activeStores.find((s) => s.id === storeId) : null) ||
    activeStores.find((s) => s.countryCode === "QA") ||
    activeStores[0];

  const activeCountries = await tx.country.findMany({
    where: { active: true },
  });

  const upsertSingleTargetRow = async (variantId: string | null, desiredQty: number) => {
    const cleanQty = Math.max(0, Math.round(desiredQty));

    for (const store of activeStores) {
      const existing = await tx.storeInventory.findFirst({
        where: {
          storeId: store.id,
          productId,
          variantId,
        },
      });

      const isTarget = store.id === targetStore.id;

      if (!existing) {
        const initQty = isTarget ? cleanQty : 0;
        await tx.storeInventory.create({
          data: {
            storeId: store.id,
            productId,
            variantId,
            quantity: initQty,
            reservedQuantity: 0,
            availableQuantity: initQty,
          },
        });

        if (initQty > 0) {
          await tx.inventoryTransaction.create({
            data: {
              storeId: store.id,
              productId,
              variantId,
              type: InventoryTransactionType.STOCK_ADJUSTMENT,
              quantity: initQty,
              previousQuantity: 0,
              newQuantity: initQty,
              referenceType: "ADMIN_PRODUCT_SYNC",
              performedById: performedById || null,
              reason: `Initial Admin store stock assigned for "${productName}" (${store.code})`,
            },
          });
        }
      } else if (syncExistingTarget && isTarget && existing.quantity !== cleanQty) {
        const newAvail = Math.max(0, cleanQty - existing.reservedQuantity);
        const delta = cleanQty - existing.quantity;

        await tx.storeInventory.update({
          where: { id: existing.id },
          data: {
            quantity: cleanQty,
            availableQuantity: newAvail,
          },
        });

        await tx.inventoryTransaction.create({
          data: {
            storeId: store.id,
            productId,
            variantId,
            type: InventoryTransactionType.STOCK_ADJUSTMENT,
            quantity: delta,
            previousQuantity: existing.quantity,
            newQuantity: cleanQty,
            referenceType: "ADMIN_PRODUCT_SYNC",
            performedById: performedById || null,
            reason: `Admin product edit synced stock for "${productName}" (${store.code})`,
          },
        });
      }
    }
  };

  if (variants.length > 0) {
    for (const v of variants) {
      await upsertSingleTargetRow(v.id, v.stock);

      for (const country of activeCountries) {
        const existingPvc = await tx.productVariantCountry.findUnique({
          where: {
            variantId_country: {
              variantId: v.id,
              country: country.code,
            },
          },
        });

        if (!existingPvc) {
          const rate = Number(country.exchangeRate) || 1;
          await tx.productVariantCountry.create({
            data: {
              variantId: v.id,
              country: country.code,
              price: Math.round(v.price * rate * 100) / 100,
              compareAtPrice: v.compareAtPrice
                ? Math.round(v.compareAtPrice * rate * 100) / 100
                : null,
              stock:
                country.code === targetStore.countryCode ? Math.max(0, Math.round(v.stock)) : 0,
              active: v.active,
            },
          });
        }
      }

      await syncWebsiteStockForStoreItem(targetStore.id, productId, v.id, tx);
    }
  } else {
    await upsertSingleTargetRow(null, productStock);
    await syncWebsiteStockForStoreItem(targetStore.id, productId, null, tx);
  }

  return targetStore;
}
