import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import prisma from "@/lib/db/prisma";
import { getErpUser, hasPermission, ERP_STORE_COOKIE } from "@/lib/erp/context";
import { recordAuditLog } from "@/lib/audit/auditLogger";
import { Role } from "@prisma/client";

interface Props {
  params: Promise<{ id: string }>;
}

function canManageSetup(user: any): boolean {
  if (!user) return false;
  return (
    user.role === Role.SUPER_ADMIN ||
    user.role === Role.ADMIN ||
    hasPermission(user, "setup:manage")
  );
}

export async function PATCH(request: Request, { params }: Props) {
  try {
    const user = await getErpUser();
    if (!canManageSetup(user)) {
      return NextResponse.json(
        { error: "Unauthorized: Branch setup permission required" },
        { status: 403 }
      );
    }

    const { id } = await params;
    const existing = await prisma.store.findUnique({
      where: { id },
      include: { region: true },
    });

    if (!existing || existing.deletedAt) {
      return NextResponse.json({ error: "Branch not found" }, { status: 404 });
    }

    const body = await request.json();
    const {
      name,
      nameAr,
      regionName,
      address,
      latitude,
      longitude,
      phone,
      email,
      serviceAreas,
      taxRate,
      currency,
      priority,
      isFulfillmentCenter,
      active,
    } = body;

    let regionId = existing.regionId;
    if (regionName && String(regionName).trim()) {
      const trimmedRegion = String(regionName).trim();
      let region = await prisma.region.findFirst({
        where: {
          countryCode: existing.countryCode,
          name: { equals: trimmedRegion, mode: "insensitive" },
        },
      });
      if (!region) {
        region = await prisma.region.create({
          data: {
            countryCode: existing.countryCode,
            name: trimmedRegion,
            code: trimmedRegion.slice(0, 3).toUpperCase(),
          },
        });
      }
      regionId = region.id;
    }

    const updated = await prisma.store.update({
      where: { id },
      data: {
        ...(name !== undefined ? { name: String(name).trim() } : {}),
        ...(nameAr !== undefined ? { nameAr: nameAr ? String(nameAr).trim() : null } : {}),
        regionId,
        ...(address !== undefined ? { address: address ? String(address).trim() : null } : {}),
        ...(latitude !== undefined
          ? {
              latitude:
                latitude === null || latitude === "" || !Number.isFinite(Number(latitude))
                  ? null
                  : Number(latitude),
            }
          : {}),
        ...(longitude !== undefined
          ? {
              longitude:
                longitude === null || longitude === "" || !Number.isFinite(Number(longitude))
                  ? null
                  : Number(longitude),
            }
          : {}),
        ...(phone !== undefined ? { phone: phone ? String(phone).trim() : null } : {}),
        ...(email !== undefined ? { email: email ? String(email).trim() : null } : {}),
        ...(serviceAreas !== undefined
          ? { serviceAreas: serviceAreas ? String(serviceAreas).trim() : null }
          : {}),
        ...(taxRate !== undefined
          ? { taxRate: taxRate === null || taxRate === "" ? null : Number(taxRate) }
          : {}),
        ...(currency !== undefined ? { currency: String(currency).trim().toUpperCase() } : {}),
        ...(priority !== undefined ? { priority: Number(priority) || 0 } : {}),
        ...(isFulfillmentCenter !== undefined
          ? { isFulfillmentCenter: Boolean(isFulfillmentCenter) }
          : {}),
        ...(active !== undefined ? { active: Boolean(active) } : {}),
      },
      include: { region: true, country: true },
    });

    await recordAuditLog({
      userId: user!.id,
      userEmail: user!.email,
      userName: `${user!.firstName || ""} ${user!.lastName || ""}`.trim() || user!.email,
      action: "BRANCH_UPDATE",
      entity: "STORE",
      entityId: updated.id,
      storeId: updated.id,
      summary: `Updated branch ${updated.name} (${updated.code})`,
      oldValue: {
        name: existing.name,
        active: existing.active,
        serviceAreas: existing.serviceAreas,
        priority: existing.priority,
      },
      newValue: {
        name: updated.name,
        active: updated.active,
        serviceAreas: updated.serviceAreas,
        priority: updated.priority,
      },
    });

    return NextResponse.json({
      success: true,
      message: `Branch ${updated.name} (${updated.code}) updated`,
      store: {
        id: updated.id,
        code: updated.code,
        name: updated.name,
        nameAr: updated.nameAr,
        countryCode: updated.countryCode,
        countryName: updated.country.name,
        regionName: updated.region.name,
        address: updated.address,
        latitude: updated.latitude,
        longitude: updated.longitude,
        email: updated.email,
        phone: updated.phone,
        currency: updated.currency,
        taxRate: updated.taxRate !== null ? Number(updated.taxRate) : Number(updated.country.taxRate),
        serviceAreas: updated.serviceAreas || "",
        priority: updated.priority,
        isFulfillmentCenter: updated.isFulfillmentCenter,
        active: updated.active,
      },
    });
  } catch (error: any) {
    console.error("Branch update error:", error);
    return NextResponse.json(
      { error: error?.message || "Failed to update branch" },
      { status: 500 }
    );
  }
}

export async function DELETE(_request: Request, { params }: Props) {
  try {
    const user = await getErpUser();
    if (!canManageSetup(user)) {
      return NextResponse.json(
        { error: "Unauthorized: Branch setup permission required" },
        { status: 403 }
      );
    }

    const { id } = await params;
    const existing = await prisma.store.findUnique({ where: { id } });

    if (!existing || existing.deletedAt) {
      return NextResponse.json({ error: "Branch not found" }, { status: 404 });
    }

    // Ensure at least one active non-deleted branch remains so ERP retains a valid store context
    const remainingActive = await prisma.store.count({
      where: {
        id: { not: id },
        deletedAt: null,
        active: true,
      },
    });

    if (remainingActive === 0) {
      return NextResponse.json(
        {
          error:
            "Cannot remove the last active branch. Keep at least one active branch for ERP & orders.",
        },
        { status: 400 }
      );
    }

    // Soft delete: preserves all past orders, reports, transfers, and inventory logs
    await prisma.store.update({
      where: { id },
      data: {
        active: false,
        deletedAt: new Date(),
      },
    });

    // Clear active store cookie if it was pointing to this archived branch
    const cookieStore = await cookies();
    if (cookieStore.get(ERP_STORE_COOKIE)?.value === id) {
      cookieStore.delete(ERP_STORE_COOKIE);
    }

    await recordAuditLog({
      userId: user!.id,
      userEmail: user!.email,
      userName: `${user!.firstName || ""} ${user!.lastName || ""}`.trim() || user!.email,
      action: "BRANCH_SOFT_DELETE",
      entity: "STORE",
      entityId: existing.id,
      storeId: existing.id,
      summary: `Archived (soft-deleted) branch ${existing.name} (${existing.code}) while preserving historical orders and reports`,
    });

    return NextResponse.json({
      success: true,
      message: `Branch ${existing.name} (${existing.code}) archived. All past orders & reports are preserved.`,
    });
  } catch (error: any) {
    console.error("Branch soft-delete error:", error);
    return NextResponse.json(
      { error: error?.message || "Failed to archive branch" },
      { status: 500 }
    );
  }
}
