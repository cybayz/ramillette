import { NextResponse } from "next/server";
import prisma from "@/lib/db/prisma";
import { getWhatsAppConfig } from "@/lib/services/whatsapp";

export const dynamic = "force-dynamic";

/**
 * Meta WhatsApp Cloud API Webhook Verification (GET).
 */
export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const mode = searchParams.get("hub.mode");
  const token = searchParams.get("hub.verify_token");
  const challenge = searchParams.get("hub.challenge");

  const config = await getWhatsAppConfig();
  if (mode === "subscribe" && token && token === config.webhookVerifyToken) {
    return new NextResponse(challenge || "", { status: 200 });
  }

  return NextResponse.json({ error: "Verification failed" }, { status: 403 });
}

function formatMetaWebhookError(errors: any[]): string {
  if (!Array.isArray(errors) || errors.length === 0) {
    return "Meta reported message delivery failure";
  }
  return errors
    .map((e) => {
      const code = e?.code ? `#${e.code}` : "Error";
      const title = e?.title || e?.message || "Delivery failed";
      const detail = e?.error_data?.details ? ` — ${e.error_data.details}` : "";
      return `${code}: ${title}${detail}`;
    })
    .join("; ");
}

/**
 * Meta WhatsApp Cloud API Delivery Status Webhook (POST).
 * Updates Order review/coupon WhatsApp status when Meta delivers, reads, or fails a message.
 */
export async function POST(request: Request) {
  try {
    const body = await request.json().catch(() => null);
    if (!body || !Array.isArray(body.entry)) {
      return NextResponse.json({ received: true });
    }

    for (const entry of body.entry) {
      const changes = Array.isArray(entry?.changes) ? entry.changes : [];
      for (const change of changes) {
        const statuses = Array.isArray(change?.value?.statuses) ? change.value.statuses : [];
        for (const st of statuses) {
          const messageId = st?.id ? String(st.id) : "";
          const rawStatus = String(st?.status || "").toUpperCase();
          if (!messageId || !rawStatus) continue;

          const mappedStatus =
            rawStatus === "SENT" ||
            rawStatus === "DELIVERED" ||
            rawStatus === "READ" ||
            rawStatus === "FAILED"
              ? rawStatus
              : null;
          if (!mappedStatus) continue;

          const errorText =
            mappedStatus === "FAILED" ? formatMetaWebhookError(st?.errors) : null;

          console.log("[WhatsApp Webhook Status]", {
            messageId,
            status: mappedStatus,
            recipient: st?.recipient_id || null,
            error: errorText,
          });

          // Update matching review feedback message
          const reviewOrder = await prisma.order.findFirst({
            where: { reviewWhatsappMessageId: messageId },
            select: { id: true, reviewWhatsappDeliveredAt: true },
          });
          if (reviewOrder) {
            await prisma.order.update({
              where: { id: reviewOrder.id },
              data: {
                reviewWhatsappStatus: mappedStatus,
                ...(mappedStatus === "DELIVERED" || mappedStatus === "READ"
                  ? {
                      reviewWhatsappDeliveredAt:
                        reviewOrder.reviewWhatsappDeliveredAt || new Date(),
                      reviewWhatsappError: null,
                    }
                  : {}),
                ...(mappedStatus === "FAILED" ? { reviewWhatsappError: errorText } : {}),
              },
            });
          }

          // Update matching reward coupon message
          const couponOrder = await prisma.order.findFirst({
            where: { reviewCouponMessageId: messageId },
            select: { id: true },
          });
          if (couponOrder) {
            await prisma.order.update({
              where: { id: couponOrder.id },
              data: {
                reviewCouponWhatsappStatus: mappedStatus,
                ...(mappedStatus === "FAILED"
                  ? { reviewCouponWhatsappError: errorText }
                  : mappedStatus === "DELIVERED" || mappedStatus === "READ"
                  ? { reviewCouponWhatsappError: null }
                  : {}),
              },
            });
          }
        }
      }
    }

    return NextResponse.json({ received: true });
  } catch (err) {
    console.error("[WhatsApp Webhook] Processing error:", err);
    return NextResponse.json({ received: true });
  }
}
