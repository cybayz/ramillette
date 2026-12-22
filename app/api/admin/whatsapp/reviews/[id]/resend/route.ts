import { NextResponse } from "next/server";
import prisma from "@/lib/db/prisma";
import { getSession, isAdminRole } from "@/lib/auth/session";
import { getWhatsAppConfig } from "@/lib/services/whatsapp";
import { dispatchFeedbackWhatsappForOrder } from "@/lib/services/whatsapp/feedback";

export const dynamic = "force-dynamic";

interface Props {
  params: Promise<{ id: string }>;
}

export async function POST(request: Request, { params }: Props) {
  try {
    const session = await getSession();
    if (!session || !isAdminRole(session.role)) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 403 });
    }

    const { id } = await params;
    const order = await prisma.order.findUnique({
      where: { id },
      select: {
        id: true,
        orderNumber: true,
        channel: true,
        country: true,
        customerName: true,
        customerPhone: true,
        deliveredAt: true,
        reviewWhatsappStatus: true,
        items: { select: { productName: true, variantName: true, quantity: true } },
        _count: { select: { posPayments: true } },
      },
    });

    if (!order) {
      return NextResponse.json({ error: "Order not found" }, { status: 404 });
    }

    const config = await getWhatsAppConfig();
    const result = await dispatchFeedbackWhatsappForOrder(order, config);

    if (!result.success) {
      return NextResponse.json(
        { success: false, error: result.error || "Meta API failed to send message" },
        { status: 400 }
      );
    }

    return NextResponse.json({
      success: true,
      messageId: result.messageId,
      message: `Review request sent to ${result.recipient}`,
    });
  } catch (error: any) {
    return NextResponse.json(
      { success: false, error: error?.message || "Failed to send review request" },
      { status: 500 }
    );
  }
}
