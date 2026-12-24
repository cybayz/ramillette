import { NextResponse } from "next/server";
import prisma from "@/lib/db/prisma";
import { getErpUser, hasPermission } from "@/lib/erp/context";
import { Role } from "@prisma/client";

export async function GET() {
  try {
    const user = await getErpUser();
    if (!user) {
      return NextResponse.json({ error: "Unauthorized access to ERP" }, { status: 403 });
    }

    const [countries, regions, stores] = await Promise.all([
      prisma.country.findMany({
        where: { active: true },
        orderBy: { sortOrder: "asc" },
      }),
      prisma.region.findMany({
        where: { active: true },
        include: { country: true },
        orderBy: [{ countryCode: "asc" }, { name: "asc" }],
      }),
      prisma.store.findMany({
        where: { deletedAt: null },
        include: {
          region: true,
          country: true,
          _count: { select: { orders: true, pickupOrders: true } },
        },
        orderBy: [{ countryCode: "asc" }, { priority: "desc" }, { code: "asc" }],
      }),
    ]);

    return NextResponse.json({
      success: true,
      countries: countries.map((c) => ({
        code: c.code,
        name: c.name,
        currency: c.currency,
        flag: c.flag,
        taxRate: Number(c.taxRate),
      })),
      regions: regions.map((r) => ({
        id: r.id,
        countryCode: r.countryCode,
        countryName: r.country.name,
        name: r.name,
        code: r.code,
      })),
      stores: stores.map((s) => ({
        id: s.id,
        code: s.code,
        name: s.name,
        nameAr: s.nameAr,
        countryCode: s.countryCode,
        countryName: s.country.name,
        regionName: s.region.name,
        address: s.address,
        latitude: s.latitude,
        longitude: s.longitude,
        email: s.email,
        phone: s.phone,
        currency: s.currency,
        taxRate: s.taxRate !== null ? Number(s.taxRate) : Number(s.country.taxRate),
        serviceAreas: s.serviceAreas || "",
        priority: s.priority,
        isFulfillmentCenter: s.isFulfillmentCenter,
        active: s.active,
        ordersCount: s._count.orders + s._count.pickupOrders,
      })),
    });
  } catch (error) {
    console.error("Setup data fetch error:", error);
    return NextResponse.json({ error: "Failed to fetch setup data" }, { status: 500 });
  }
}

export async function POST(request: Request) {
  try {
    const user = await getErpUser();
    if (
      !user ||
      (user.role !== Role.SUPER_ADMIN &&
        user.role !== Role.ADMIN &&
        !hasPermission(user, "setup:manage"))
    ) {
      return NextResponse.json(
        { error: "Unauthorized: Admin permissions required to create stores" },
        { status: 403 }
      );
    }

    const body = await request.json();
    const {
      countryCode,
      regionName,
      storeName,
      storeNameAr,
      storeCode,
      address,
      latitude,
      longitude,
      phone,
      email,
      currency,
      taxRate,
      serviceAreas,
      isFulfillmentCenter = true,
      priority = 5,
    } = body;

    if (!countryCode || !regionName || !storeName || !storeCode) {
      return NextResponse.json(
        { error: "Country, Region, Store Name, and Store Code are required" },
        { status: 400 }
      );
    }

    // 1. Ensure Region exists under Country
    let region = await prisma.region.findFirst({
      where: {
        countryCode: countryCode.toUpperCase(),
        name: { equals: regionName.trim(), mode: "insensitive" },
      },
    });

    if (!region) {
      region = await prisma.region.create({
        data: {
          countryCode: countryCode.toUpperCase(),
          name: regionName.trim(),
          code: regionName.trim().slice(0, 3).toUpperCase(),
        },
      });
    }

    // 2. Create Store
    const createdStore = await prisma.store.create({
      data: {
        code: storeCode.trim().toUpperCase(),
        name: storeName.trim(),
        nameAr: storeNameAr?.trim() || null,
        regionId: region.id,
        countryCode: countryCode.toUpperCase(),
        address: address?.trim() || null,
        latitude:
          latitude !== undefined && latitude !== null && latitude !== "" && Number.isFinite(Number(latitude))
            ? Number(latitude)
            : null,
        longitude:
          longitude !== undefined && longitude !== null && longitude !== "" && Number.isFinite(Number(longitude))
            ? Number(longitude)
            : null,
        phone: phone?.trim() || null,
        email: email?.trim() || null,
        serviceAreas: serviceAreas?.trim() || regionName.trim(),
        currency:
          currency?.trim().toUpperCase() ||
          (countryCode === "AE" ? "AED" : countryCode === "BH" ? "BHD" : "QAR"),
        taxRate: taxRate !== undefined ? Number(taxRate) : null,
        isFulfillmentCenter: Boolean(isFulfillmentCenter),
        priority: Number(priority) || 5,
        active: true,
      },
      include: { region: true, country: true },
    });

    // 3. Initialize store inventory for all active products
    const products = await prisma.product.findMany({
      include: { variants: true },
    });

    const invRows: Array<{
      storeId: string;
      productId: string;
      variantId: string | null;
      quantity: number;
      reservedQuantity: number;
      availableQuantity: number;
      lowStockThreshold: number;
    }> = [];

    for (const p of products) {
      if (p.variants.length === 0) {
        invRows.push({
          storeId: createdStore.id,
          productId: p.id,
          variantId: null,
          quantity: 20,
          reservedQuantity: 0,
          availableQuantity: 20,
          lowStockThreshold: 5,
        });
      } else {
        for (const v of p.variants) {
          invRows.push({
            storeId: createdStore.id,
            productId: p.id,
            variantId: v.id,
            quantity: 15,
            reservedQuantity: 0,
            availableQuantity: 15,
            lowStockThreshold: 5,
          });
        }
      }
    }

    const CHUNK = 200;
    for (let i = 0; i < invRows.length; i += CHUNK) {
      await prisma.storeInventory.createMany({
        data: invRows.slice(i, i + CHUNK),
        skipDuplicates: true,
      });
    }

    return NextResponse.json({
      success: true,
      message: `Store ${createdStore.name} (${createdStore.code}) initialized successfully`,
      store: createdStore,
    });
  } catch (error: any) {
    console.error("Store initialization error:", error);
    if (error.code === "P2002") {
      return NextResponse.json(
        { error: "A store with this store code already exists" },
        { status: 400 }
      );
    }
    return NextResponse.json(
      { error: error?.message || "Failed to initialize store" },
      { status: 500 }
    );
  }
}
