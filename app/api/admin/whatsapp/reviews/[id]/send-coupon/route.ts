import { NextResponse } from "next/server";
import prisma from "@/lib/db/prisma";
import { getSession, isAdminRole } from "@/lib/auth/session";
import { recordAuditLog } from "@/lib/audit/auditLogger";
import {
  getWhatsAppConfig,
  sendWhatsAppTemplateMessage,
  sendWhatsAppTextMessage,
  type WhatsAppParameterFormat,
} from "@/lib/services/whatsapp";
import {
  buildTemplateBodyParameters,
  formatFeedbackProductName,
  formatOrderItemsSummary,
} from "@/lib/services/whatsapp/feedback";

export const dynamic = "force-dynamic";

interface Props {
  params: Promise<{ id: string }>;
}

function generateReviewCouponCode(orderNumber: string): string {
  const cleanSuffix = orderNumber.replace(/[^A-Z0-9]/gi, "").slice(-4).toUpperCase() || "QA";
  const rand = Math.random().toString(36).substring(2, 6).toUpperCase();
  return `REV-${cleanSuffix}-${rand}`;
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
      include: { items: { select: { productName: true, variantName: true, quantity: true } } },
    });

    if (!order) {
      return NextResponse.json({ error: "Order not found" }, { status: 404 });
    }

    const body = await request.json().catch(() => ({}));
    const config = await getWhatsAppConfig();

    const discountType =
      String(body.discountType || "PERCENTAGE").toUpperCase() === "FIXED_AMOUNT"
        ? "FIXED_AMOUNT"
        : "PERCENTAGE";
    const discountValue = Number(body.discountValue ?? config.feedbackDiscountPercent ?? 10);
    if (!Number.isFinite(discountValue) || discountValue <= 0) {
      return NextResponse.json(
        { error: "Discount value must be greater than 0" },
        { status: 400 }
      );
    }

    const minimumOrder =
      body.minimumOrder !== undefined && body.minimumOrder !== "" && Number(body.minimumOrder) > 0
        ? Number(body.minimumOrder)
        : null;
    const usageLimit =
      body.usageLimit !== undefined && body.usageLimit !== "" && Number(body.usageLimit) > 0
        ? Math.floor(Number(body.usageLimit))
        : 1;
    const expiryDays =
      body.expiryDays !== undefined && body.expiryDays !== "" && Number(body.expiryDays) > 0
        ? Math.floor(Number(body.expiryDays))
        : 30;

    const requestedCode = String(body.couponCode || order.reviewCouponCode || "")
      .trim()
      .toUpperCase()
      .replace(/[^A-Z0-9_-]/g, "");
    const couponCode = requestedCode || generateReviewCouponCode(order.orderNumber);

    const templateName = String(body.templateName || config.couponTemplateName || "").trim();
    const languageCode = String(body.languageCode || config.couponTemplateLanguage || "en").trim();
    const parameterFormat: WhatsAppParameterFormat =
      String(body.parameterFormat || config.couponParameterFormat).toUpperCase() === "POSITIONAL"
        ? "POSITIONAL"
        : "NAMED";
    const templateVars: string[] = Array.isArray(body.templateVars)
      ? body.templateVars.map((v: any) => String(v).trim()).filter(Boolean)
      : typeof body.templateVars === "string" && body.templateVars.trim()
      ? body.templateVars
          .split(",")
          .map((v: string) => v.trim())
          .filter(Boolean)
      : config.couponTemplateVars;

    const deliveryMode =
      String(body.deliveryMode || "TEMPLATE").toUpperCase() === "SERVICE_WINDOW_TEXT"
        ? "SERVICE_WINDOW_TEXT"
        : "TEMPLATE";

    if (deliveryMode === "TEMPLATE" && !templateName) {
      return NextResponse.json(
        { error: "Please select or enter a WhatsApp coupon template name before sending." },
        { status: 400 }
      );
    }

    const now = new Date();
    const expiresAt = new Date(now.getTime() + expiryDays * 24 * 60 * 60 * 1000);

    // Ensure coupon exists or reuse the one already issued for this order (for retries)
    let coupon = await prisma.coupon.findUnique({ where: { code: couponCode } });
    if (coupon) {
      if (order.reviewCouponCode !== couponCode) {
        return NextResponse.json(
          { error: `Coupon code "${couponCode}" already exists. Please use a unique code.` },
          { status: 400 }
        );
      }
    } else {
      coupon = await prisma.coupon.create({
        data: {
          code: couponCode,
          type: discountType,
          value: discountValue,
          minimumOrder,
          usageLimit,
          startsAt: now,
          expiresAt,
          description: `Google Review reward for Order #${order.orderNumber} (${order.customerName})`,
          isPublic: false,
          autoApply: false,
          active: true,
        },
      });
    }

    const expiryLabel = expiresAt.toLocaleDateString("en-GB", {
      day: "2-digit",
      month: "short",
      year: "numeric",
    });
    const discountLabel =
      discountType === "FIXED_AMOUNT"
        ? `${discountValue} ${order.currency || "QAR"}`
        : `${discountValue}%`;

    const bodyParameters = buildTemplateBodyParameters(templateVars, parameterFormat, {
      customerName: order.customerName,
      productName: formatFeedbackProductName(order.items),
      itemsSummary: formatOrderItemsSummary(order.items),
      orderNumber: order.orderNumber,
      couponCode: coupon.code,
      discountPercent: String(discountValue),
      discountLabel,
      expiryDate: expiryLabel,
      reviewUrl: config.feedbackReviewUrl || "https://ramillette.com",
    });

    let waResult;
    if (deliveryMode === "SERVICE_WINDOW_TEXT") {
      const customText =
        typeof body.customMessage === "string" && body.customMessage.trim()
          ? body.customMessage.trim()
          : `Hi ${order.customerName || "Valued Customer"}, thank you so much for sharing your valuable review for Ramillette Perfumes! ✨\n\nUse your exclusive coupon code *${coupon.code}* at checkout to enjoy *${discountLabel} off* on your next order (valid until ${expiryLabel}).\n\nShop now: https://ramillette.com/shop`;

      waResult = await sendWhatsAppTextMessage({
        to: order.customerPhone,
        countryCode: order.country || "QA",
        text: customText,
        phoneNumberId: config.phoneNumberId,
        accessToken: config.accessToken,
      });
    } else {
      waResult = await sendWhatsAppTemplateMessage({
        to: order.customerPhone,
        countryCode: order.country || "QA",
        templateName,
        languageCode,
        parameterFormat,
        bodyParameters,
        phoneNumberId: config.phoneNumberId,
        accessToken: config.accessToken,
      });
    }

    const updatedOrder = await prisma.order.update({
      where: { id: order.id },
      data: {
        reviewCouponCode: coupon.code,
        reviewCouponWhatsappStatus: waResult.success ? "SENT" : "FAILED",
        reviewCouponSentAt: waResult.success ? new Date() : order.reviewCouponSentAt,
        reviewCouponMessageId: waResult.messageId || order.reviewCouponMessageId,
        reviewCouponWhatsappError: waResult.success ? null : waResult.error || "Failed to send",
      },
    });

    // Save selected coupon template settings for convenience next time
    if (body.saveAsDefaultTemplate && deliveryMode === "TEMPLATE" && templateName) {
      await prisma.$transaction([
        prisma.siteSetting.upsert({
          where: { key: "whatsappCouponTemplateName" },
          create: { key: "whatsappCouponTemplateName", value: templateName },
          update: { value: templateName },
        }),
        prisma.siteSetting.upsert({
          where: { key: "whatsappCouponTemplateLanguage" },
          create: { key: "whatsappCouponTemplateLanguage", value: languageCode },
          update: { value: languageCode },
        }),
        prisma.siteSetting.upsert({
          where: { key: "whatsappCouponParameterFormat" },
          create: { key: "whatsappCouponParameterFormat", value: parameterFormat },
          update: { value: parameterFormat },
        }),
        prisma.siteSetting.upsert({
          where: { key: "whatsappCouponTemplateVars" },
          create: { key: "whatsappCouponTemplateVars", value: templateVars.join(", ") },
          update: { value: templateVars.join(", ") },
        }),
      ]);
    }

    await recordAuditLog({
      userId: session.userId,
      userEmail: session.email,
      userName: session.name || session.email,
      action: "WHATSAPP_REVIEW_COUPON_SEND",
      entity: "ORDER",
      entityId: order.id,
      summary: `Created coupon ${coupon.code} (${discountLabel}) for #${order.orderNumber} and ${
        waResult.success ? "sent via WhatsApp" : "failed WhatsApp delivery"
      }`,
      newValue: {
        couponCode: coupon.code,
        discountType,
        discountValue,
        whatsappStatus: updatedOrder.reviewCouponWhatsappStatus,
        messageId: waResult.messageId || null,
        error: waResult.error || null,
      },
    });

    if (!waResult.success) {
      return NextResponse.json(
        {
          success: false,
          couponCreated: true,
          couponCode: coupon.code,
          error: `Coupon ${coupon.code} was created, but WhatsApp failed: ${waResult.error}`,
        },
        { status: 400 }
      );
    }

    return NextResponse.json({
      success: true,
      couponCode: coupon.code,
      messageId: waResult.messageId,
      message: `Coupon ${coupon.code} (${discountLabel}) created & sent to ${waResult.recipient}!`,
    });
  } catch (error: any) {
    console.error("[WhatsApp Review Coupon] Error:", error);
    return NextResponse.json(
      { error: error?.message || "Failed to create & send review coupon" },
      { status: 500 }
    );
  }
}
