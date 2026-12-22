import prisma from "@/lib/db/prisma";
import { isPosOrderRecord } from "@/lib/orders/orderSource";
import {
  getWhatsAppConfig,
  normalizeWhatsAppPhone,
  sendWhatsAppTemplateMessage,
  type WhatsAppConfig,
  type WhatsAppOrderScope,
  type WhatsAppSendResult,
} from "./index";

let lastFeedbackSweepAt = 0;
let activeFeedbackSweepPromise: Promise<{
  checked: number;
  sent: number;
  failed: number;
  skipped: number;
}> | null = null;

export interface FeedbackOrderPayload {
  id: string;
  orderNumber: string;
  channel: string | null;
  country: string;
  customerName: string;
  customerPhone: string;
  deliveredAt: Date | null;
  reviewWhatsappStatus: string | null;
  items: Array<{ productName: string; variantName?: string | null; quantity?: number }>;
  _count?: { posPayments: number };
}

/**
 * Formats purchased perfume names with variants and quantities for {{items_summary}}.
 */
export function formatOrderItemsSummary(
  items: Array<{ productName: string; variantName?: string | null; quantity?: number }>
): string {
  const parts: string[] = [];
  for (const item of items) {
    const name = (item.productName || "").trim();
    if (!name) continue;
    const variant = (item.variantName || "").trim();
    const qty = Number(item.quantity) > 0 ? Number(item.quantity) : 1;
    parts.push(`• ${name}${variant ? ` (${variant})` : ""} × ${qty}`);
  }
  return parts.length > 0 ? parts.join("   ") : "• your Ramillette perfume × 1";
}

/**
 * Formats purchased perfume names for the {{product_name}} placeholder.
 */
export function formatFeedbackProductName(items: Array<{ productName: string }>): string {
  const uniqueNames: string[] = [];
  const seen = new Set<string>();
  for (const item of items) {
    const clean = (item.productName || "").trim();
    if (clean && !seen.has(clean.toLowerCase())) {
      seen.add(clean.toLowerCase());
      uniqueNames.push(clean);
    }
  }

  if (uniqueNames.length === 0) return "your Ramillette perfume";
  if (uniqueNames.length === 1) return uniqueNames[0];
  if (uniqueNames.length === 2) return `${uniqueNames[0]} & ${uniqueNames[1]}`;
  return `${uniqueNames[0]}, ${uniqueNames[1]} & more`;
}

export function isOrderWithinFeedbackScope(
  order: { orderNumber: string; channel?: string | null; posPaymentsCount?: number },
  scope: WhatsAppOrderScope
): boolean {
  const isPos = isPosOrderRecord(order);
  if (scope === "WEBSITE") return !isPos;
  if (scope === "ERP") return isPos;
  return true;
}

export interface TemplateVariableContext {
  productName?: string;
  itemsSummary?: string;
  customerName?: string;
  orderNumber?: string;
  discountPercent?: string;
  reviewUrl?: string;
  couponCode?: string;
  discountLabel?: string;
  expiryDate?: string;
}

/**
 * Shared parameter resolver for both feedback review templates and reward coupon templates.
 */
export function buildTemplateBodyParameters(
  vars: string[],
  parameterFormat: "NAMED" | "POSITIONAL",
  context: TemplateVariableContext
): Array<{ name?: string; text: string }> {
  const resolveValue = (varKey: string, idx: number): string => {
    const lower = varKey.toLowerCase();
    if (lower.includes("coupon") || lower.includes("promo") || lower === "code") {
      return context.couponCode || "";
    }
    if (lower.includes("expir") || lower.includes("valid")) {
      return context.expiryDate || "30 days";
    }
    if (lower.includes("customer") || lower === "name") {
      return context.customerName || "Valued Customer";
    }
    if (lower.includes("items_summary") || lower === "items" || lower.includes("order_items")) {
      return context.itemsSummary || context.productName || "your Ramillette perfume × 1";
    }
    if (lower.includes("product") || lower.includes("perfume") || lower.includes("item")) {
      return context.productName || "your Ramillette perfume";
    }
    if (lower.includes("discount") || lower.includes("percent") || lower.includes("offer") || lower.includes("value")) {
      return context.discountLabel || context.discountPercent || "10";
    }
    if (lower.includes("order")) {
      return context.orderNumber || "";
    }
    if (lower.includes("review") || lower.includes("link") || lower.includes("url")) {
      return context.reviewUrl || "https://ramillette.com";
    }
    if (lower === "1") return context.productName || context.customerName || "Valued Customer";
    if (lower === "2") return context.couponCode || context.discountPercent || "10";
    if (lower === "3") return context.discountLabel || context.reviewUrl || "10";
    return idx === 0
      ? context.customerName || context.productName || "Valued Customer"
      : context.couponCode || context.discountPercent || "10";
  };

  return vars.map((varKey, idx) => ({
    name: parameterFormat === "NAMED" ? varKey : undefined,
    text: resolveValue(varKey, idx),
  }));
}

/**
 * Resolves template parameter values by variable name or positional index for feedback requests.
 */
export function buildFeedbackBodyParameters(
  config: WhatsAppConfig,
  context: {
    productName: string;
    itemsSummary?: string;
    customerName: string;
    orderNumber: string;
  }
): Array<{ name?: string; text: string }> {
  return buildTemplateBodyParameters(
    config.feedbackTemplateVars,
    config.feedbackParameterFormat,
    {
      productName: context.productName,
      itemsSummary: context.itemsSummary || `${context.productName} × 1`,
      customerName: context.customerName,
      orderNumber: context.orderNumber,
      discountPercent: config.feedbackDiscountPercent || "10",
      reviewUrl: config.feedbackReviewUrl || "https://ramillette.com",
    }
  );
}

/**
 * Sends the configured feedback template message for a single order and records status on the Order row.
 */
export async function dispatchFeedbackWhatsappForOrder(
  order: FeedbackOrderPayload,
  configOverride?: WhatsAppConfig
): Promise<WhatsAppSendResult> {
  const config = configOverride || (await getWhatsAppConfig());
  const productName = formatFeedbackProductName(order.items);
  const itemsSummary = formatOrderItemsSummary(order.items);

  const result = await sendWhatsAppTemplateMessage({
    to: order.customerPhone,
    countryCode: order.country || "QA",
    templateName: config.feedbackTemplateName,
    languageCode: config.feedbackTemplateLanguage,
    parameterFormat: config.feedbackParameterFormat,
    bodyParameters: buildFeedbackBodyParameters(config, {
      productName,
      itemsSummary,
      customerName: order.customerName,
      orderNumber: order.orderNumber,
    }),
    phoneNumberId: config.phoneNumberId,
    accessToken: config.accessToken,
  });

  if (result.success) {
    await prisma.order.update({
      where: { id: order.id },
      data: {
        reviewWhatsappStatus: "SENT",
        reviewWhatsappSentAt: new Date(),
        reviewWhatsappMessageId: result.messageId || null,
        reviewWhatsappError: null,
      },
    });
  } else {
    await prisma.order.update({
      where: { id: order.id },
      data: {
        reviewWhatsappStatus: "FAILED",
        reviewWhatsappError: result.error || "Unknown WhatsApp API error",
      },
    });
  }

  return result;
}

/**
 * Called whenever an order transitions to DELIVERED (or is created as DELIVERED in POS).
 * Sends immediately if delayDays === 0, otherwise schedules reviewWhatsappScheduledFor.
 */
export async function handleOrderMarkedDelivered(
  orderId: string,
  deliveredAtInput?: Date
): Promise<{ action: "SENT" | "SCHEDULED" | "SKIPPED" | "FAILED" | "DISABLED" | "ALREADY_SENT" }> {
  const deliveredAt = deliveredAtInput || new Date();

  try {
    const [order, config] = await Promise.all([
      prisma.order.findUnique({
        where: { id: orderId },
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
      }),
      getWhatsAppConfig(),
    ]);

    if (!order) {
      return { action: "SKIPPED" };
    }

    const effectiveDeliveredAt = order.deliveredAt || deliveredAt;
    if (!order.deliveredAt) {
      await prisma.order.update({
        where: { id: order.id },
        data: { deliveredAt: effectiveDeliveredAt },
      });
    }

    // Never double-send if already sent
    if (order.reviewWhatsappStatus === "SENT") {
      return { action: "ALREADY_SENT" };
    }

    if (!config.enabled || !config.feedbackEnabled) {
      return { action: "DISABLED" };
    }

    const inScope = isOrderWithinFeedbackScope(
      {
        orderNumber: order.orderNumber,
        channel: order.channel,
        posPaymentsCount: order._count?.posPayments ?? 0,
      },
      config.feedbackOrderScope
    );

    if (!inScope) {
      await prisma.order.update({
        where: { id: order.id },
        data: {
          reviewWhatsappStatus: "SKIPPED",
          reviewWhatsappError: `Skipped: order source outside configured scope (${config.feedbackOrderScope})`,
        },
      });
      return { action: "SKIPPED" };
    }

    const validPhone = normalizeWhatsAppPhone(order.customerPhone, order.country || "QA");
    if (!validPhone) {
      await prisma.order.update({
        where: { id: order.id },
        data: {
          reviewWhatsappStatus: "SKIPPED",
          reviewWhatsappError: "Skipped: missing or placeholder customer phone number",
        },
      });
      return { action: "SKIPPED" };
    }

    if (!config.phoneNumberId || !config.accessToken) {
      // Schedule for immediate retry via cron/manual trigger once credentials are saved
      await prisma.order.update({
        where: { id: order.id },
        data: {
          reviewWhatsappStatus: "FAILED",
          reviewWhatsappScheduledFor: effectiveDeliveredAt,
          reviewWhatsappError: "WhatsApp Phone Number ID or Access Token not configured",
        },
      });
      return { action: "FAILED" };
    }

    if (config.feedbackDelayDays <= 0) {
      await prisma.order.update({
        where: { id: order.id },
        data: { reviewWhatsappScheduledFor: effectiveDeliveredAt },
      });
      const sendRes = await dispatchFeedbackWhatsappForOrder(
        { ...order, deliveredAt: effectiveDeliveredAt },
        config
      );
      return { action: sendRes.success ? "SENT" : "FAILED" };
    }

    const scheduledFor = new Date(
      effectiveDeliveredAt.getTime() + config.feedbackDelayDays * 24 * 60 * 60 * 1000
    );

    await prisma.order.update({
      where: { id: order.id },
      data: {
        reviewWhatsappStatus: "SCHEDULED",
        reviewWhatsappScheduledFor: scheduledFor,
        reviewWhatsappError: null,
      },
    });

    return { action: "SCHEDULED" };
  } catch (err) {
    console.error("[WhatsApp Feedback] Error handling delivered order:", orderId, err);
    return { action: "FAILED" };
  }
}

/**
 * Processes due scheduled feedback WhatsApp messages.
 * Throttled by default (60s) when invoked opportunistically; pass force=true for cron/manual triggers.
 */
export async function processScheduledFeedbackMessages(force = false): Promise<{
  checked: number;
  sent: number;
  failed: number;
  skipped: number;
}> {
  const now = Date.now();
  if (!force && now - lastFeedbackSweepAt < 60_000) {
    return { checked: 0, sent: 0, failed: 0, skipped: 0 };
  }
  if (activeFeedbackSweepPromise) {
    return activeFeedbackSweepPromise;
  }

  activeFeedbackSweepPromise = (async () => {
    lastFeedbackSweepAt = Date.now();
    let checked = 0;
    let sent = 0;
    let failed = 0;
    let skipped = 0;

    try {
      const config = await getWhatsAppConfig();
      if (!config.enabled || !config.feedbackEnabled || !config.phoneNumberId || !config.accessToken) {
        return { checked: 0, sent: 0, failed: 0, skipped: 0 };
      }

      const dueOrders = await prisma.order.findMany({
        where: {
          status: "DELIVERED",
          reviewWhatsappStatus: "SCHEDULED",
          reviewWhatsappSentAt: null,
          reviewWhatsappScheduledFor: { lte: new Date() },
        },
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
        orderBy: { reviewWhatsappScheduledFor: "asc" },
        take: 25,
      });

      for (const order of dueOrders) {
        checked++;
        const inScope = isOrderWithinFeedbackScope(
          {
            orderNumber: order.orderNumber,
            channel: order.channel,
            posPaymentsCount: order._count?.posPayments ?? 0,
          },
          config.feedbackOrderScope
        );

        if (!inScope) {
          await prisma.order.update({
            where: { id: order.id },
            data: {
              reviewWhatsappStatus: "SKIPPED",
              reviewWhatsappError: `Skipped: outside scope (${config.feedbackOrderScope})`,
            },
          });
          skipped++;
          continue;
        }

        const res = await dispatchFeedbackWhatsappForOrder(order, config);
        if (res.success) {
          sent++;
        } else {
          failed++;
        }
      }
    } catch (err) {
      console.error("[WhatsApp Feedback] Scheduled sweep error:", err);
    } finally {
      activeFeedbackSweepPromise = null;
    }

    return { checked, sent, failed, skipped };
  })();

  return activeFeedbackSweepPromise;
}
