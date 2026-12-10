import prisma from "@/lib/db/prisma";

export interface CentralStoreStock {
  storeId: string;
  storeCode: string;
  storeName: string;
  countryCode: string;
  regionName: string;
  active: boolean;
  quantity: number;
  reservedQuantity: number;
  availableQuantity: number;
  lowStockThreshold: number;
}

export interface CentralInventoryItem {
  key: string;
  productId: string;
  variantId: string | null;
  productName: string;
  variantName: string | null;
  sku: string;
  category: string;
  imageUrl: string | null;
  totalPhysical: number;
  totalReserved: number;
  totalAvailable: number;
  byCountry: Record<
    string,
    {
      quantity: number;
      reservedQuantity: number;
      availableQuantity: number;
    }
  >;
  byStore: CentralStoreStock[];
}

export interface CentralCountrySummary {
  code: string;
  name: string;
  flag: string;
  currency: string;
  storeCount: number;
  activeStoreCount: number;
  totalPhysical: number;
  totalReserved: number;
  totalAvailable: number;
  lowStockCount: number;
  outOfStockCount: number;
}

export interface CentralStoreSummary {
  id: string;
  code: string;
  name: string;
  countryCode: string;
  countryName: string;
  regionName: string;
  active: boolean;
  isFulfillmentCenter: boolean;
  serviceAreas: string;
  totalPhysical: number;
  totalReserved: number;
  totalAvailable: number;
  lowStockCount: number;
}

export async function getCentralizedInventoryData(filters?: {
  countryCode?: string | null;
  storeId?: string | null;
  search?: string | null;
}) {
  const countryFilter = filters?.countryCode?.trim().toUpperCase() || null;
  const storeFilter = filters?.storeId?.trim() || null;
  const search = filters?.search?.trim().toLowerCase() || "";

  const [countries, stores, inventoryRows] = await Promise.all([
    prisma.country.findMany({
      where: { active: true },
      orderBy: { sortOrder: "asc" },
    }),
    prisma.store.findMany({
      where: { deletedAt: null },
      include: {
        country: true,
        region: true,
      },
      orderBy: [{ countryCode: "asc" }, { priority: "desc" }, { code: "asc" }],
    }),
    prisma.storeInventory.findMany({
      where: {
        store: { deletedAt: null },
      },
      include: {
        product: {
          select: {
            id: true,
            name: true,
            sku: true,
            category: { select: { name: true } },
            images: { select: { url: true }, orderBy: { sortOrder: "asc" }, take: 1 },
            active: true,
            variants: { select: { id: true } },
          },
        },
        variant: {
          select: {
            id: true,
            name: true,
            sku: true,
          },
        },
        store: {
          select: {
            id: true,
            code: true,
            name: true,
            countryCode: true,
            active: true,
            region: { select: { name: true } },
          },
        },
      },
      orderBy: [{ product: { name: "asc" } }, { variant: { name: "asc" } }],
    }),
  ]);

  // Filter out obsolete base rows where a product actually has variants
  const validRows = inventoryRows.filter((row) => {
    if (!row.product || !row.product.active) return false;
    if (row.variantId === null && row.product.variants.length > 0) return false;
    return true;
  });

  // Aggregate country & store KPIs across all valid rows
  const countryMap = new Map<string, CentralCountrySummary>();
  for (const c of countries) {
    countryMap.set(c.code, {
      code: c.code,
      name: c.name,
      flag: c.flag,
      currency: c.currency,
      storeCount: 0,
      activeStoreCount: 0,
      totalPhysical: 0,
      totalReserved: 0,
      totalAvailable: 0,
      lowStockCount: 0,
      outOfStockCount: 0,
    });
  }

  const storeMap = new Map<string, CentralStoreSummary>();
  for (const s of stores) {
    storeMap.set(s.id, {
      id: s.id,
      code: s.code,
      name: s.name,
      countryCode: s.countryCode,
      countryName: s.country.name,
      regionName: s.region.name,
      active: s.active,
      isFulfillmentCenter: s.isFulfillmentCenter,
      serviceAreas: s.serviceAreas || "",
      totalPhysical: 0,
      totalReserved: 0,
      totalAvailable: 0,
      lowStockCount: 0,
    });

    const cs = countryMap.get(s.countryCode);
    if (cs) {
      cs.storeCount += 1;
      if (s.active) cs.activeStoreCount += 1;
    }
  }

  for (const row of validRows) {
    const cs = countryMap.get(row.store.countryCode);
    if (cs) {
      cs.totalPhysical += row.quantity;
      cs.totalReserved += row.reservedQuantity;
      cs.totalAvailable += row.availableQuantity;
      if (row.availableQuantity <= 0) cs.outOfStockCount += 1;
      else if (row.availableQuantity <= row.lowStockThreshold) cs.lowStockCount += 1;
    }

    const ss = storeMap.get(row.storeId);
    if (ss) {
      ss.totalPhysical += row.quantity;
      ss.totalReserved += row.reservedQuantity;
      ss.totalAvailable += row.availableQuantity;
      if (row.availableQuantity <= row.lowStockThreshold) ss.lowStockCount += 1;
    }
  }

  // Group items by product + variant, applying active drill-down filters
  const itemMap = new Map<string, CentralInventoryItem>();

  for (const row of validRows) {
    if (countryFilter && row.store.countryCode !== countryFilter) continue;
    if (storeFilter && row.storeId !== storeFilter) continue;

    const sku = row.variant?.sku || row.product.sku || "";
    const categoryName = row.product.category?.name || "Perfumes";
    const itemKey = `${row.productId}:${row.variantId || "base"}`;

    if (search) {
      const hay = `${row.product.name} ${row.variant?.name || ""} ${sku} ${categoryName} ${row.store.name} ${row.store.code}`.toLowerCase();
      if (!hay.includes(search)) continue;
    }

    let existingEntry = itemMap.get(itemKey);
    const entry: CentralInventoryItem = existingEntry ?? {
      key: itemKey,
      productId: row.productId,
      variantId: row.variantId,
      productName: row.product.name,
      variantName: row.variant?.name || null,
      sku,
      category: categoryName,
      imageUrl: row.product.images?.[0]?.url || null,
      totalPhysical: 0,
      totalReserved: 0,
      totalAvailable: 0,
      byCountry: {},
      byStore: [],
    };
    if (!existingEntry) {
      itemMap.set(itemKey, entry);
    }

    entry.totalPhysical += row.quantity;
    entry.totalReserved += row.reservedQuantity;
    entry.totalAvailable += row.availableQuantity;

    if (!entry.byCountry[row.store.countryCode]) {
      entry.byCountry[row.store.countryCode] = {
        quantity: 0,
        reservedQuantity: 0,
        availableQuantity: 0,
      };
    }
    entry.byCountry[row.store.countryCode].quantity += row.quantity;
    entry.byCountry[row.store.countryCode].reservedQuantity += row.reservedQuantity;
    entry.byCountry[row.store.countryCode].availableQuantity += row.availableQuantity;

    entry.byStore.push({
      storeId: row.store.id,
      storeCode: row.store.code,
      storeName: row.store.name,
      countryCode: row.store.countryCode,
      regionName: row.store.region.name,
      active: row.store.active,
      quantity: row.quantity,
      reservedQuantity: row.reservedQuantity,
      availableQuantity: row.availableQuantity,
      lowStockThreshold: row.lowStockThreshold,
    });
  }

  return {
    countries: Array.from(countryMap.values()),
    stores: Array.from(storeMap.values()),
    items: Array.from(itemMap.values()),
  };
}
