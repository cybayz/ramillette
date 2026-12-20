import { NextRequest, NextResponse } from "next/server";
import prisma from "@/lib/db/prisma";
import { checkPayLaterPaymentStatus } from "@/lib/services/paylater";
import { cancelUnpaidPayLaterOrder } from "@/lib/services/paylater/cleanup";

export async function POST(req: NextRequest) {
  try {
    const body = await req.json().catch(() => ({}));
    const orderNumber = String(body?.orderNumber || "").trim();

    if (!orderNumber) {
      return NextResponse.json({ error: "orderNumber is required" }, { status: 400 });
    }

    const order = await prisma.order.findUnique({
      where: { orderNumber },
      select: { id: true, orderNumber: true, paymentMethod: true, paymentStatus: true, status: true },
    });

    if (!order || order.paymentMethod !== "PAYLATER") {
      return NextResponse.json({ cancelled: false });
    }

    if (order.paymentStatus === "PAID" || order.status !== "PENDING") {
      return NextResponse.json({ cancelled: false, status: order.status, paymentStatus: order.paymentStatus });
    }

    // Verify with PayLater first so a paid order is never accidentally cancelled
    try {
      const plStatus = await checkPayLaterPaymentStatus(order.orderNumber);
      if (plStatus.status === 2) {
        await prisma.order.update({
          where: { id: order.id },
          data: { paymentStatus: "PAID", status: "CONFIRMED" },
        });
        return NextResponse.json({ cancelled: false, paid: true });
      }
    } catch {
      // Proceed to cancel unpaid order if PayLater check fails or was never initiated
    }

    const result = await cancelUnpaidPayLaterOrder(
      order.id,
      "Cancelled by shopper / returned from PayLater payment page"
    );

    return NextResponse.json({ cancelled: result.cancelled });
  } catch (error) {
    console.error("[PayLater Cancel] Error:", error);
    return NextResponse.json({ error: "Failed to cancel unpaid PayLater order" }, { status: 500 });
  }
}
