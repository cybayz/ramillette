import { NextResponse } from "next/server";
import prisma from "@/lib/db/prisma";
import { getSession, isAdminRole } from "@/lib/auth/session";
import { getWhatsAppConfig } from "@/lib/services/whatsapp";
import {
  formatFeedbackProductName,
  processScheduledFeedbackMessages,
} from "@/lib/services/whatsapp/feedback";
import { isPosOrderRecord } from "@/lib/orders/orderSource";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  try {
    const session = await getSession();
    if (!session || !isAdminRole(session.role)) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 403 });
    }

    void processScheduledFeedbackMessages();

    const { searchParams } = new URL(request.url);
    const statusFilter = (searchParams.get("status") || "ALL").toUpperCase();
    const query = (searchParams.get("q") || "").trim();
    const includeUntrackedDelivered = searchParams.get("scope") === "all_delivered";

    const [ordersRaw, config] = await Promise.all([
      prisma.order.findMany({
        where: includeUntrackedDelivered
          ? { status: "DELIVERED" }
          : { reviewWhatsappStatus: { not: null } },
        orderBy: [
          { reviewWhatsappSentAt: "desc" },
          { deliveredAt: "desc" },
          { createdAt: "desc" },
        ],
        take: 250,
        select: {
          id: true,
          orderNumber: true,
          channel: true,
          country: true,
          currency: true,
          total: true,
          customerName: true,
          customerPhone: true,
          customerEmail: true,
          deliveredAt: true,
          createdAt: true,
          reviewWhatsappStatus: true,
          reviewWhatsappScheduledFor: true,
          reviewWhatsappSentAt: true,
          reviewWhatsappDeliveredAt: true,
          reviewWhatsappMessageId: true,
          reviewWhatsappError: true,
          reviewCouponCode: true,
          reviewCouponWhatsappStatus: true,
          reviewCouponSentAt: true,
          reviewCouponMessageId: true,
          reviewCouponWhatsappError: true,
          items: { select: { productName: true } },
          _count: { select: { posPayments: true } },
        },
      }),
      getWhatsAppConfig(),
    ]);

    const mapped = ordersRaw.map((o) => ({
      id: o.id,
      orderNumber: o.orderNumber,
      source: isPosOrderRecord({
        orderNumber: o.orderNumber,
        channel: o.channel,
        posPaymentsCount: o._count.posPayments,
      })
        ? "POS"
        : "WEBSITE",
      country: o.country,
      currency: o.currency,
      total: Number(o.total),
      customerName: o.customerName,
      customerPhone: o.customerPhone,
      customerEmail: o.customerEmail,
      productSummary: formatFeedbackProductName(o.items),
      deliveredAt: o.deliveredAt ? o.deliveredAt.toISOString() : null,
      createdAt: o.createdAt.toISOString(),
      reviewWhatsappStatus: o.reviewWhatsappStatus,
      reviewWhatsappScheduledFor: o.reviewWhatsappScheduledFor
        ? o.reviewWhatsappScheduledFor.toISOString()
        : null,
      reviewWhatsappSentAt: o.reviewWhatsappSentAt
        ? o.reviewWhatsappSentAt.toISOString()
        : null,
      reviewWhatsappDeliveredAt: o.reviewWhatsappDeliveredAt
        ? o.reviewWhatsappDeliveredAt.toISOString()
        : null,
      reviewWhatsappMessageId: o.reviewWhatsappMessageId,
      reviewWhatsappError: o.reviewWhatsappError,
      reviewCouponCode: o.reviewCouponCode,
      reviewCouponWhatsappStatus: o.reviewCouponWhatsappStatus,
      reviewCouponSentAt: o.reviewCouponSentAt ? o.reviewCouponSentAt.toISOString() : null,
      reviewCouponMessageId: o.reviewCouponMessageId,
      reviewCouponWhatsappError: o.reviewCouponWhatsappError,
    }));

    const counts = {
      total: mapped.length,
      scheduled: mapped.filter((o) => o.reviewWhatsappStatus === "SCHEDULED").length,
      sent: mapped.filter((o) => o.reviewWhatsappStatus === "SENT").length,
      delivered: mapped.filter((o) =>
        o.reviewWhatsappStatus === "DELIVERED" || o.reviewWhatsappStatus === "READ"
      ).length,
      failed: mapped.filter((o) => o.reviewWhatsappStatus === "FAILED").length,
      skipped: mapped.filter((o) => o.reviewWhatsappStatus === "SKIPPED").length,
      couponsSent: mapped.filter((o) =>
        Boolean(o.reviewCouponCode && o.reviewCouponWhatsappStatus !== "FAILED")
      ).length,
    };

    const filtered = mapped.filter((row) => {
      if (statusFilter === "COUPON_SENT") {
        if (!row.reviewCouponCode) return false;
      } else if (statusFilter === "COUPON_PENDING") {
        if (row.reviewCouponCode) return false;
      } else if (statusFilter === "DELIVERED") {
        if (
          row.reviewWhatsappStatus !== "DELIVERED" &&
          row.reviewWhatsappStatus !== "READ"
        ) {
          return false;
        }
      } else if (statusFilter !== "ALL") {
        if (row.reviewWhatsappStatus !== statusFilter) return false;
      }

      if (query) {
        const q = query.toLowerCase();
        const hay = `${row.orderNumber} ${row.customerName} ${row.customerPhone} ${row.customerEmail} ${row.productSummary} ${row.reviewCouponCode || ""}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }

      return true;
    });

    return NextResponse.json({
      success: true,
      orders: filtered,
      counts,
      couponConfig: {
        templateName: config.couponTemplateName,
        languageCode: config.couponTemplateLanguage,
        parameterFormat: config.couponParameterFormat,
        templateVars: config.couponTemplateVars,
        defaultDiscountPercent: config.feedbackDiscountPercent || "10",
        hasCredentials: Boolean(config.phoneNumberId && config.accessToken),
        wabaId: config.wabaId,
      },
    });
  } catch (error: any) {
    console.error("[WhatsApp Reviews API] GET error:", error);
    return NextResponse.json(
      { error: error?.message || "Failed to load WhatsApp review logs" },
      { status: 500 }
    );
  }
}
