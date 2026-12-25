import React from "react";
import prisma from "@/lib/db/prisma";
import { CouponsManager } from "@/components/admin/CouponsManager";

export const revalidate = 0;

export default async function AdminCouponsPage() {
  const [couponsRaw, productsRaw] = await Promise.all([
    prisma.coupon.findMany({
      orderBy: { createdAt: "desc" },
    }),
    prisma.product.findMany({
      where: { deletedAt: null },
      select: {
        id: true,
        name: true,
        brand: true,
        basePrice: true,
        active: true,
      },
      orderBy: { name: "asc" },
    }),
  ]);

  const coupons = couponsRaw.map((c) => ({
    id: c.id,
    code: c.code,
    type: c.type,
    value: Number(c.value),
    minimumOrder: c.minimumOrder ? Number(c.minimumOrder) : null,
    requiredQuantity: c.requiredQuantity ?? null,
    freeQuantity: c.freeQuantity ?? 1,
    repeatOffer: c.repeatOffer ?? true,
    includedProductIds: Array.isArray(c.includedProductIds) ? c.includedProductIds : [],
    excludedProductIds: Array.isArray(c.excludedProductIds) ? c.excludedProductIds : [],
    startsAt: c.startsAt ? c.startsAt.toISOString() : null,
    expiresAt: c.expiresAt ? c.expiresAt.toISOString() : null,
    usageLimit: c.usageLimit,
    usedCount: c.usedCount,
    isPublic: c.isPublic,
    autoApply: c.autoApply,
    description: c.description || "",
    active: c.active,
  }));

  const products = productsRaw.map((p) => ({
    id: p.id,
    name: p.name,
    brand: p.brand,
    basePrice: Number(p.basePrice),
    active: p.active,
  }));

  return <CouponsManager initialCoupons={coupons} products={products} />;
}
