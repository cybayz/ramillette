import { NextResponse } from "next/server";
import prisma from "@/lib/db/prisma";
import { getErpUser, canAccessPos } from "@/lib/erp/context";

function normalizeDigits(value: string | null | undefined): string {
  return (value || "").replace(/\D/g, "");
}

function phonesMatch(candidate: string | null | undefined, queryDigits: string): boolean {
  const candDigits = normalizeDigits(candidate);
  if (!candDigits || !queryDigits) return false;
  if (candDigits === queryDigits) return true;
  // Match GCC local vs country-prefixed numbers (e.g. 55001234 vs +97455001234)
  if (queryDigits.length >= 7 && candDigits.length >= 7) {
    return candDigits.slice(-8) === queryDigits.slice(-8) || candDigits.endsWith(queryDigits) || queryDigits.endsWith(candDigits);
  }
  return candDigits.endsWith(queryDigits);
}

const GENERIC_NAMES = new Set(["walk-in customer", "online order", "whatsapp order", ""]);

export async function GET(request: Request) {
  try {
    const user = await getErpUser();
    if (!user || !canAccessPos(user)) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 403 });
    }

    const { searchParams } = new URL(request.url);
    const rawPhone = (searchParams.get("phone") || "").trim();
    const digits = normalizeDigits(rawPhone);

    if (digits.length < 4) {
      return NextResponse.json({ success: true, found: false, customer: null });
    }

    const searchTail = digits.length >= 7 ? digits.slice(-8) : digits;

    const [candidateUsers, candidateOrders] = await Promise.all([
      prisma.user.findMany({
        where: {
          role: "CUSTOMER",
          phone: { contains: searchTail },
        },
        include: {
          addresses: { where: { isDefault: true }, take: 1 },
          orders: {
            select: {
              id: true,
              orderNumber: true,
              total: true,
              currency: true,
              channel: true,
              status: true,
              customerName: true,
              customerPhone: true,
              createdAt: true,
              items: {
                select: { productName: true, quantity: true },
              },
            },
            orderBy: { createdAt: "desc" },
            take: 25,
          },
        },
        take: 10,
      }),
      prisma.order.findMany({
        where: {
          customerPhone: { contains: searchTail },
        },
        select: {
          id: true,
          userId: true,
          orderNumber: true,
          customerName: true,
          customerEmail: true,
          customerPhone: true,
          total: true,
          currency: true,
          channel: true,
          status: true,
          createdAt: true,
          items: {
            select: { productName: true, quantity: true },
          },
        },
        orderBy: { createdAt: "desc" },
        take: 30,
      }),
    ]);

    const matchedUser =
      candidateUsers.find((u) => phonesMatch(u.phone, digits)) || null;

    const matchedOrdersByPhone = candidateOrders.filter((o) =>
      phonesMatch(o.customerPhone, digits)
    );

    // Combine deduplicated orders from matched user and matched phone orders
    const orderMap = new Map<string, (typeof matchedOrdersByPhone)[number]>();
    for (const o of matchedOrdersByPhone) {
      orderMap.set(o.id, o);
    }
    if (matchedUser) {
      for (const o of matchedUser.orders) {
        if (!orderMap.has(o.id)) {
          orderMap.set(o.id, {
            ...o,
            userId: matchedUser.id,
            customerEmail: matchedUser.email,
          });
        }
      }
    }

    const allOrders = Array.from(orderMap.values()).sort(
      (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
    );

    if (!matchedUser && allOrders.length === 0) {
      return NextResponse.json({ success: true, found: false, customer: null });
    }

    const userFullName = matchedUser
      ? `${matchedUser.firstName || ""} ${matchedUser.lastName || ""}`.trim()
      : "";

    const namedOrder = allOrders.find(
      (o) => !GENERIC_NAMES.has((o.customerName || "").trim().toLowerCase())
    );

    const resolvedName =
      (!GENERIC_NAMES.has(userFullName.toLowerCase()) ? userFullName : "") ||
      namedOrder?.customerName?.trim() ||
      allOrders[0]?.customerName?.trim() ||
      "";

    const rawEmail =
      matchedUser?.email ||
      allOrders.find((o) => o.customerEmail && !o.customerEmail.endsWith(".ramillette.internal"))
        ?.customerEmail ||
      null;

    const cleanEmail =
      rawEmail && !rawEmail.endsWith(".ramillette.internal") ? rawEmail : null;

    const resolvedPhone =
      matchedUser?.phone || allOrders[0]?.customerPhone || rawPhone;

    const validOrders = allOrders.filter(
      (o) => o.status !== "CANCELLED" && o.status !== "REFUNDED"
    );
    const totalSpent = validOrders.reduce((sum, o) => sum + Number(o.total || 0), 0);
    const lastOrder = allOrders[0] || null;

    return NextResponse.json({
      success: true,
      found: true,
      customer: {
        userId: matchedUser?.id || null,
        name: resolvedName,
        phone: resolvedPhone,
        email: cleanEmail,
        city: matchedUser?.addresses?.[0]?.city || null,
        ordersCount: allOrders.length,
        posOrdersCount: allOrders.filter((o) => o.channel === "POS").length,
        onlineOrdersCount: allOrders.filter((o) => o.channel !== "POS").length,
        totalSpent,
        currency: lastOrder?.currency || "QAR",
        rewardPoints: matchedUser?.rewardPoints || 0,
        lastOrder: lastOrder
          ? {
              orderNumber: lastOrder.orderNumber,
              total: Number(lastOrder.total),
              currency: lastOrder.currency || "QAR",
              channel: lastOrder.channel,
              createdAt: lastOrder.createdAt,
              itemsSummary: lastOrder.items
                .map((it) => `${it.productName} (${it.quantity})`)
                .join(", "),
            }
          : null,
      },
    });
  } catch (error) {
    console.error("POS customer lookup error:", error);
    return NextResponse.json(
      { error: "Failed to lookup customer" },
      { status: 500 }
    );
  }
}
