import { NextResponse } from "next/server";
import prisma from "@/lib/db/prisma";

export const revalidate = 0;

export async function GET() {
  try {
    const now = new Date();

    const coupons = await prisma.coupon.findMany({
      where: {
        active: true,
        autoApply: true,
        OR: [{ startsAt: null }, { startsAt: { lte: now } }],
        AND: [{ OR: [{ expiresAt: null }, { expiresAt: { gt: now } }] }],
      },
      orderBy: [{ minimumOrder: "asc" }, { value: "desc" }],
    });

    const offers = coupons
      .filter((c) => !c.usageLimit || c.usedCount < c.usageLimit)
      .map((c) => ({
        id: c.id,
        code: c.code,
        type: c.type,
        value: Number(c.value),
        minimumOrder: c.minimumOrder ? Number(c.minimumOrder) : null,
        maximumDiscount: c.maximumDiscount ? Number(c.maximumDiscount) : null,
        requiredQuantity: c.requiredQuantity ?? null,
        freeQuantity: c.freeQuantity ?? 1,
        repeatOffer: c.repeatOffer ?? true,
        includedProductIds: Array.isArray(c.includedProductIds) ? c.includedProductIds : [],
        excludedProductIds: Array.isArray(c.excludedProductIds) ? c.excludedProductIds : [],
        description: c.description || "",
      }));

    return NextResponse.json({ success: true, offers });
  } catch (error) {
    console.error("Failed to fetch auto-apply offers:", error);
    return NextResponse.json(
      { success: false, error: "Failed to fetch auto-apply offers", offers: [] },
      { status: 500 }
    );
  }
}
