import { NextResponse } from "next/server";
import prisma from "@/lib/db/prisma";
import { getSession, isAdminRole } from "@/lib/auth/session";

export async function GET() {
  try {
    const session = await getSession();
    if (!session || !isAdminRole(session.role)) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 403 });
    }

    const coupons = await prisma.coupon.findMany({
      orderBy: { createdAt: "desc" },
    });

    return NextResponse.json({ success: true, coupons });
  } catch (error) {
    console.error("Admin coupons fetch error:", error);
    return NextResponse.json(
      { error: "Failed to fetch coupons" },
      { status: 500 }
    );
  }
}

export async function POST(request: Request) {
  try {
    const session = await getSession();
    if (!session || !isAdminRole(session.role)) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 403 });
    }

    const body = await request.json();
    const {
      code,
      type,
      value = 0,
      minimumOrder,
      requiredQuantity,
      freeQuantity = 1,
      repeatOffer = true,
      includedProductIds = [],
      excludedProductIds = [],
      startsAt,
      expiresAt,
      usageLimit,
      isPublic,
      autoApply,
      description,
    } = body;

    const normalizedType =
      type === "BUY_X_GET_LOWEST_FREE"
        ? "BUY_X_GET_LOWEST_FREE"
        : type === "FIXED_AMOUNT"
        ? "FIXED_AMOUNT"
        : "PERCENTAGE";

    const isCombo = normalizedType === "BUY_X_GET_LOWEST_FREE";
    const isAutoApply = isCombo ? true : Boolean(autoApply);
    if ((!code && !isAutoApply) || (!isCombo && value === undefined)) {
      return NextResponse.json(
        { error: "Code and discount value are required" },
        { status: 400 }
      );
    }

    const parsedReqQty = isCombo ? Math.max(2, parseInt(String(requiredQuantity || 5), 10) || 5) : null;
    const parsedFreeQty = isCombo ? Math.max(1, parseInt(String(freeQuantity || 1), 10) || 1) : 1;
    if (isCombo && parsedFreeQty >= (parsedReqQty || 2)) {
      return NextResponse.json(
        { error: "Free quantity must be less than total required quantity." },
        { status: 400 }
      );
    }

    const cleanCode =
      code && code.trim()
        ? code.trim().toUpperCase()
        : isCombo
        ? `COMBO-${parsedReqQty}-${Date.now().toString().slice(-4)}`
        : `AUTO-${normalizedType === "FIXED_AMOUNT" ? "FLAT" : "PCT"}${Number(value)}-${Date.now().toString().slice(-4)}`;

    const cleanIncluded = Array.isArray(includedProductIds)
      ? includedProductIds.map((x) => String(x).trim()).filter(Boolean)
      : [];
    const cleanExcluded = Array.isArray(excludedProductIds)
      ? excludedProductIds.map((x) => String(x).trim()).filter(Boolean)
      : [];

    try {
      const coupon = await prisma.coupon.create({
        data: {
          code: cleanCode,
          type: normalizedType,
          value: isCombo ? 0 : Number(value),
          minimumOrder: minimumOrder ? Number(minimumOrder) : null,
          requiredQuantity: parsedReqQty,
          freeQuantity: parsedFreeQty,
          repeatOffer: Boolean(repeatOffer),
          includedProductIds: cleanIncluded,
          excludedProductIds: cleanExcluded,
          startsAt: startsAt ? new Date(startsAt) : null,
          expiresAt: expiresAt ? new Date(expiresAt) : null,
          usageLimit: usageLimit ? Number(usageLimit) : null,
          isPublic: isAutoApply ? false : (isPublic !== undefined ? Boolean(isPublic) : true),
          autoApply: isAutoApply,
          description: description ? description.trim() : null,
          active: true,
        },
      });
      return NextResponse.json(coupon);
    } catch (err: any) {
      // Fallback if in-memory prisma client is stale
      if (err.message?.includes("isPublic") || err.message?.includes("description")) {
        const id = `cpn_${Date.now()}`;
        await prisma.$executeRawUnsafe(
          `INSERT INTO "Coupon" ("id", "code", "type", "value", "minimumOrder", "usageLimit", "usedCount", "isPublic", "description", "active", "createdAt") 
           VALUES ($1, $2, $3::"DiscountType", $4, $5, $6, 0, $7, $8, true, NOW())`,
          id,
          cleanCode,
          type === "FIXED_AMOUNT" ? "FIXED_AMOUNT" : "PERCENTAGE",
          Number(value),
          minimumOrder ? Number(minimumOrder) : null,
          usageLimit ? Number(usageLimit) : null,
          isPublic !== undefined ? Boolean(isPublic) : true,
          description ? description.trim() : null
        );
        const created = await prisma.coupon.findUnique({ where: { id } });
        return NextResponse.json(created);
      }
      throw err;
    }
  } catch (error: any) {
    console.error("Error creating coupon:", error);
    if (error.code === "P2002") {
      return NextResponse.json(
        { error: "A coupon with this code already exists." },
        { status: 400 }
      );
    }
    return NextResponse.json(
      { error: error.message || "Failed to create coupon" },
      { status: 500 }
    );
  }
}

export async function PATCH(request: Request) {
  try {
    const session = await getSession();
    if (!session || !isAdminRole(session.role)) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 403 });
    }

    const body = await request.json();
    const {
      id,
      code,
      type,
      active,
      isPublic,
      autoApply,
      description,
      value,
      minimumOrder,
      requiredQuantity,
      freeQuantity,
      repeatOffer,
      includedProductIds,
      excludedProductIds,
      startsAt,
      expiresAt,
      usageLimit,
    } = body;

    if (!id) {
      return NextResponse.json({ error: "Coupon ID is required" }, { status: 400 });
    }

    const normalizedType =
      type === "BUY_X_GET_LOWEST_FREE"
        ? "BUY_X_GET_LOWEST_FREE"
        : type === "FIXED_AMOUNT"
        ? "FIXED_AMOUNT"
        : type !== undefined
        ? "PERCENTAGE"
        : undefined;

    if (
      normalizedType === "BUY_X_GET_LOWEST_FREE" &&
      requiredQuantity !== undefined &&
      freeQuantity !== undefined &&
      Number(freeQuantity) >= Number(requiredQuantity)
    ) {
      return NextResponse.json(
        { error: "Free quantity must be less than total required quantity." },
        { status: 400 }
      );
    }

    let updated;
    try {
      updated = await prisma.coupon.update({
        where: { id },
        data: {
          ...(code !== undefined ? { code: code.trim().toUpperCase() } : {}),
          ...(normalizedType !== undefined ? { type: normalizedType } : {}),
          ...(active !== undefined ? { active: Boolean(active) } : {}),
          ...(isPublic !== undefined ? { isPublic: Boolean(isPublic) } : {}),
          ...(autoApply !== undefined ? { autoApply: Boolean(autoApply) } : {}),
          ...(description !== undefined ? { description: description ? description.trim() : null } : {}),
          ...(value !== undefined ? { value: Number(value) } : {}),
          ...(minimumOrder !== undefined
            ? { minimumOrder: minimumOrder ? Number(minimumOrder) : null }
            : {}),
          ...(requiredQuantity !== undefined
            ? {
                requiredQuantity:
                  requiredQuantity === null || requiredQuantity === ""
                    ? null
                    : Math.max(2, parseInt(String(requiredQuantity), 10) || 2),
              }
            : {}),
          ...(freeQuantity !== undefined
            ? { freeQuantity: Math.max(1, parseInt(String(freeQuantity), 10) || 1) }
            : {}),
          ...(repeatOffer !== undefined ? { repeatOffer: Boolean(repeatOffer) } : {}),
          ...(includedProductIds !== undefined
            ? {
                includedProductIds: Array.isArray(includedProductIds)
                  ? includedProductIds.map((x) => String(x).trim()).filter(Boolean)
                  : [],
              }
            : {}),
          ...(excludedProductIds !== undefined
            ? {
                excludedProductIds: Array.isArray(excludedProductIds)
                  ? excludedProductIds.map((x) => String(x).trim()).filter(Boolean)
                  : [],
              }
            : {}),
          ...(startsAt !== undefined
            ? { startsAt: startsAt ? new Date(startsAt) : null }
            : {}),
          ...(expiresAt !== undefined
            ? { expiresAt: expiresAt ? new Date(expiresAt) : null }
            : {}),
          ...(usageLimit !== undefined
            ? { usageLimit: usageLimit ? Number(usageLimit) : null }
            : {}),
        },
      });
    } catch (err: any) {
      console.warn("Standard prisma update failed, using raw SQL fallback:", err?.message);
      // Raw SQL fallback for updating database directly
      if (isPublic !== undefined) {
        await prisma.$executeRawUnsafe(
          `UPDATE "Coupon" SET "isPublic" = $1 WHERE id = $2`,
          Boolean(isPublic),
          id
        );
      }
      if (active !== undefined) {
        await prisma.$executeRawUnsafe(
          `UPDATE "Coupon" SET "active" = $1 WHERE id = $2`,
          Boolean(active),
          id
        );
      }
      if (description !== undefined) {
        await prisma.$executeRawUnsafe(
          `UPDATE "Coupon" SET "description" = $1 WHERE id = $2`,
          description ? description.trim() : null,
          id
        );
      }
      if (code !== undefined) {
        await prisma.$executeRawUnsafe(
          `UPDATE "Coupon" SET "code" = $1 WHERE id = $2`,
          code.trim().toUpperCase(),
          id
        );
      }
      if (value !== undefined) {
        await prisma.$executeRawUnsafe(
          `UPDATE "Coupon" SET "value" = $1 WHERE id = $2`,
          Number(value),
          id
        );
      }
      if (minimumOrder !== undefined) {
        await prisma.$executeRawUnsafe(
          `UPDATE "Coupon" SET "minimumOrder" = $1 WHERE id = $2`,
          minimumOrder ? Number(minimumOrder) : null,
          id
        );
      }
      if (usageLimit !== undefined) {
        await prisma.$executeRawUnsafe(
          `UPDATE "Coupon" SET "usageLimit" = $1 WHERE id = $2`,
          usageLimit ? Number(usageLimit) : null,
          id
        );
      }

      updated = await prisma.coupon.findUnique({ where: { id } });
    }

    return NextResponse.json({ success: true, coupon: updated });
  } catch (error: any) {
    console.error("Admin coupon update error:", error);
    return NextResponse.json(
      { error: error.message || "Failed to update coupon" },
      { status: 500 }
    );
  }
}

export async function DELETE(request: Request) {
  try {
    const session = await getSession();
    if (!session || !isAdminRole(session.role)) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 403 });
    }

    const { searchParams } = new URL(request.url);
    const id = searchParams.get("id");

    if (!id) {
      return NextResponse.json({ error: "Coupon ID is required" }, { status: 400 });
    }

    await prisma.coupon.delete({ where: { id } });

    return NextResponse.json({ success: true, message: "Coupon deleted successfully" });
  } catch (error) {
    console.error("Admin coupon delete error:", error);
    return NextResponse.json(
      { error: "Failed to delete coupon" },
      { status: 500 }
    );
  }
}
