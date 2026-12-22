import { NextResponse } from "next/server";
import { getSession, isAdminRole } from "@/lib/auth/session";
import {
  getWhatsAppConfig,
  sendWhatsAppTemplateMessage,
  type WhatsAppParameterFormat,
} from "@/lib/services/whatsapp";
import { buildFeedbackBodyParameters } from "@/lib/services/whatsapp/feedback";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  try {
    const session = await getSession();
    if (!session || !isAdminRole(session.role)) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 403 });
    }

    const body = await request.json();
    const to = String(body.to || "").trim();
    if (!to) {
      return NextResponse.json({ success: false, error: "Recipient phone number is required" }, { status: 400 });
    }

    const saved = await getWhatsAppConfig();
    const mergedConfig = {
      ...saved,
      phoneNumberId: (body.phoneNumberId ?? saved.phoneNumberId).trim(),
      accessToken: (body.accessToken ?? saved.accessToken).trim(),
      feedbackTemplateName: (body.templateName ?? saved.feedbackTemplateName).trim() || "feedback",
      feedbackTemplateLanguage: (body.languageCode ?? saved.feedbackTemplateLanguage).trim() || "en",
      feedbackParameterFormat:
        ((body.parameterFormat || saved.feedbackParameterFormat).toUpperCase() === "POSITIONAL"
          ? "POSITIONAL"
          : "NAMED") as WhatsAppParameterFormat,
      feedbackTemplateVars:
        Array.isArray(body.templateVars) && body.templateVars.length > 0
          ? body.templateVars.map((v: any) => String(v).trim()).filter(Boolean)
          : saved.feedbackTemplateVars,
      feedbackDiscountPercent: String(body.discountPercent ?? saved.feedbackDiscountPercent ?? "10").trim(),
      feedbackReviewUrl: String(body.reviewUrl ?? saved.feedbackReviewUrl ?? "").trim(),
    };

    const productName = String(body.sampleProductName || "Amber Code").trim();
    const result = await sendWhatsAppTemplateMessage({
      to,
      countryCode: String(body.countryCode || "QA"),
      templateName: mergedConfig.feedbackTemplateName,
      languageCode: mergedConfig.feedbackTemplateLanguage,
      parameterFormat: mergedConfig.feedbackParameterFormat,
      bodyParameters: buildFeedbackBodyParameters(mergedConfig, {
        productName,
        itemsSummary: `${productName} × 1`,
        customerName: "Test Customer",
        orderNumber: "RAM-QA-2612-TEST",
      }),
      phoneNumberId: mergedConfig.phoneNumberId,
      accessToken: mergedConfig.accessToken,
    });

    if (!result.success) {
      return NextResponse.json(
        {
          success: false,
          error: result.error || "Meta API rejected test message",
          recipient: result.recipient,
        },
        { status: 400 }
      );
    }

    return NextResponse.json({
      success: true,
      messageId: result.messageId,
      recipient: result.recipient,
      message: `Test feedback WhatsApp sent to ${result.recipient}${result.messageId ? ` (ID: ${result.messageId})` : ""}`,
    });
  } catch (error: any) {
    return NextResponse.json(
      { success: false, error: error?.message || "Failed to send test WhatsApp message" },
      { status: 500 }
    );
  }
}
