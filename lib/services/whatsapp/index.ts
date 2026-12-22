import prisma from "@/lib/db/prisma";
import { cleanPhoneNumber } from "@/lib/admin/invoiceUtils";

const GRAPH_API_VERSION = "v21.0";
const GRAPH_API_BASE = `https://graph.facebook.com/${GRAPH_API_VERSION}`;

export type WhatsAppOrderScope = "WEBSITE" | "ERP" | "BOTH";
export type WhatsAppParameterFormat = "NAMED" | "POSITIONAL";

export interface WhatsAppConfig {
  enabled: boolean;
  phoneNumberId: string;
  wabaId: string;
  accessToken: string;
  webhookVerifyToken: string;
  feedbackEnabled: boolean;
  feedbackOrderScope: WhatsAppOrderScope;
  feedbackDelayDays: number;
  feedbackTemplateName: string;
  feedbackTemplateLanguage: string;
  feedbackParameterFormat: WhatsAppParameterFormat;
  feedbackTemplateVars: string[];
  feedbackDiscountPercent: string;
  feedbackReviewUrl: string;
  couponTemplateName: string;
  couponTemplateLanguage: string;
  couponParameterFormat: WhatsAppParameterFormat;
  couponTemplateVars: string[];
}

export interface MetaTemplateSummary {
  id: string;
  name: string;
  status: string;
  category: string;
  language: string;
  parameterFormat: WhatsAppParameterFormat;
  bodyText: string;
  headerText: string;
  variables: string[];
  hasDynamicUrlButton: boolean;
}

export interface WhatsAppSendResult {
  success: boolean;
  messageId?: string;
  recipient: string;
  error?: string;
  raw?: unknown;
}

function parseTemplateVars(
  raw?: string | null,
  fallback: string[] = ["product_name", "discount_percent"]
): string[] {
  if (!raw || !raw.trim()) {
    return fallback;
  }
  const list = raw
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
  return list.length > 0 ? list : fallback;
}

/**
 * Loads WhatsApp Cloud API & feedback automation settings from SiteSetting,
 * falling back to environment variables where appropriate.
 */
export async function getWhatsAppConfig(): Promise<WhatsAppConfig> {
  const keys = [
    "whatsappEnabled",
    "whatsappPhoneNumberId",
    "whatsappWabaId",
    "whatsappAccessToken",
    "whatsappWebhookVerifyToken",
    "whatsappFeedbackEnabled",
    "whatsappFeedbackOrderScope",
    "whatsappFeedbackDelayDays",
    "whatsappFeedbackTemplateName",
    "whatsappFeedbackTemplateLanguage",
    "whatsappFeedbackParameterFormat",
    "whatsappFeedbackTemplateVars",
    "whatsappFeedbackDiscountPercent",
    "whatsappFeedbackReviewUrl",
    "whatsappCouponTemplateName",
    "whatsappCouponTemplateLanguage",
    "whatsappCouponParameterFormat",
    "whatsappCouponTemplateVars",
  ];

  const rows = await prisma.siteSetting.findMany({
    where: { key: { in: keys } },
  });

  const map: Record<string, string> = {};
  for (const row of rows) {
    map[row.key] = row.value;
  }

  const rawScope = (map.whatsappFeedbackOrderScope || "WEBSITE").toUpperCase();
  const feedbackOrderScope: WhatsAppOrderScope =
    rawScope === "ERP" || rawScope === "BOTH" ? rawScope : "WEBSITE";

  const rawFormat = (map.whatsappFeedbackParameterFormat || "NAMED").toUpperCase();
  const feedbackParameterFormat: WhatsAppParameterFormat =
    rawFormat === "POSITIONAL" ? "POSITIONAL" : "NAMED";

  const rawCouponFormat = (map.whatsappCouponParameterFormat || "NAMED").toUpperCase();
  const couponParameterFormat: WhatsAppParameterFormat =
    rawCouponFormat === "POSITIONAL" ? "POSITIONAL" : "NAMED";

  const parsedDelay = Number.parseInt(map.whatsappFeedbackDelayDays || "0", 10);
  const feedbackDelayDays = Number.isFinite(parsedDelay) && parsedDelay >= 0 ? parsedDelay : 0;

  return {
    enabled: map.whatsappEnabled === "true",
    phoneNumberId: (map.whatsappPhoneNumberId || process.env.WHATSAPP_PHONE_NUMBER_ID || "").trim(),
    wabaId: (map.whatsappWabaId || process.env.WHATSAPP_BUSINESS_ACCOUNT_ID || "888702550919137").trim(),
    accessToken: (map.whatsappAccessToken || process.env.WHATSAPP_ACCESS_TOKEN || "").trim(),
    webhookVerifyToken: (
      map.whatsappWebhookVerifyToken ||
      process.env.WHATSAPP_WEBHOOK_VERIFY_TOKEN ||
      "ramillette_wa_verify_2026"
    ).trim(),
    feedbackEnabled: map.whatsappFeedbackEnabled !== "false",
    feedbackOrderScope,
    feedbackDelayDays,
    feedbackTemplateName: (map.whatsappFeedbackTemplateName || "feedback").trim(),
    feedbackTemplateLanguage: (map.whatsappFeedbackTemplateLanguage || "en").trim(),
    feedbackParameterFormat,
    feedbackTemplateVars: parseTemplateVars(map.whatsappFeedbackTemplateVars, [
      "product_name",
      "discount_percent",
    ]),
    feedbackDiscountPercent: (map.whatsappFeedbackDiscountPercent || "10").trim(),
    feedbackReviewUrl: (map.whatsappFeedbackReviewUrl || "").trim(),
    couponTemplateName: (map.whatsappCouponTemplateName || "").trim(),
    couponTemplateLanguage: (map.whatsappCouponTemplateLanguage || "en").trim(),
    couponParameterFormat,
    couponTemplateVars: parseTemplateVars(map.whatsappCouponTemplateVars, [
      "customer_name",
      "coupon_code",
      "discount_percent",
    ]),
  };
}

/**
 * Normalizes a customer phone number to E.164 digits (without leading +)
 * for Meta Cloud API, rejecting empty or placeholder numbers like 00000000.
 */
export function normalizeWhatsAppPhone(phone: string | null | undefined, countryCode: string = "QA"): string | null {
  if (!phone) return null;
  const trimmed = phone.trim();
  if (!trimmed) return null;

  const digits = cleanPhoneNumber(trimmed, countryCode).replace(/\D/g, "");
  if (digits.length < 8 || digits.length > 15) return null;

  // Reject repeated dummy digits (e.g. 00000000, 97400000000, 97411111111)
  const localTail = digits.length > 8 ? digits.slice(-8) : digits;
  if (/^(\d)\1+$/.test(localTail)) return null;

  return digits;
}

/**
 * Sanitizes parameter text to comply with Meta Cloud API constraints
 * (no newlines, tabs, or >4 consecutive spaces).
 */
export function sanitizeTemplateParamText(value: string): string {
  return value
    .replace(/[\r\n\t]+/g, " ")
    .replace(/\s{2,}/g, " ")
    .trim()
    .slice(0, 1024);
}

/**
 * Extracts placeholder variables like {{product_name}} or {{1}} in order of appearance.
 */
function extractTemplateVariables(text: string): string[] {
  const matches = text.match(/\{\{([a-zA-Z0-9_]+)\}\}/g) || [];
  const seen = new Set<string>();
  const vars: string[] = [];
  for (const m of matches) {
    const key = m.slice(2, -2).trim();
    if (key && !seen.has(key)) {
      seen.add(key);
      vars.push(key);
    }
  }
  return vars;
}

/**
 * Fetches approved/pending WhatsApp message templates from Meta Graph API for a WABA.
 */
export async function fetchMetaWhatsAppTemplates(overrides?: {
  wabaId?: string;
  accessToken?: string;
}): Promise<MetaTemplateSummary[]> {
  const config = await getWhatsAppConfig();
  const wabaId = (overrides?.wabaId ?? config.wabaId).trim();
  const accessToken = (overrides?.accessToken ?? config.accessToken).trim();

  if (!wabaId) {
    throw new Error("WhatsApp Business Account ID (WABA ID) is required");
  }
  if (!accessToken) {
    throw new Error("WhatsApp Permanent Access Token is required");
  }

  const url = `${GRAPH_API_BASE}/${encodeURIComponent(wabaId)}/message_templates?fields=id,name,status,category,language,parameter_format,components&limit=100`;
  const res = await fetch(url, {
    method: "GET",
    headers: {
      Authorization: `Bearer ${accessToken}`,
    },
    cache: "no-store",
  });

  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const msg = data?.error?.message || `Meta Graph API returned HTTP ${res.status}`;
    throw new Error(msg);
  }

  const items: any[] = Array.isArray(data?.data) ? data.data : [];
  return items.map((tpl) => {
    const components: any[] = Array.isArray(tpl.components) ? tpl.components : [];
    const bodyComp = components.find((c) => c.type === "BODY");
    const headerComp = components.find((c) => c.type === "HEADER");
    const buttonsComp = components.find((c) => c.type === "BUTTONS");

    const bodyText = typeof bodyComp?.text === "string" ? bodyComp.text : "";
    const headerText = typeof headerComp?.text === "string" ? headerComp.text : "";
    const variables = extractTemplateVariables(bodyText);

    const apiFormat = String(tpl.parameter_format || "").toUpperCase();
    const detectedPositional = variables.length > 0 && variables.every((v) => /^\d+$/.test(v));
    const parameterFormat: WhatsAppParameterFormat =
      apiFormat === "POSITIONAL" || detectedPositional ? "POSITIONAL" : "NAMED";

    const hasDynamicUrlButton = Boolean(
      Array.isArray(buttonsComp?.buttons) &&
        buttonsComp.buttons.some(
          (b: any) => b.type === "URL" && typeof b.url === "string" && b.url.includes("{{")
        )
    );

    return {
      id: String(tpl.id || `${tpl.name}_${tpl.language}`),
      name: String(tpl.name || ""),
      status: String(tpl.status || "UNKNOWN"),
      category: String(tpl.category || "MARKETING"),
      language: String(tpl.language || "en"),
      parameterFormat,
      bodyText,
      headerText,
      variables,
      hasDynamicUrlButton,
    };
  });
}

export interface SendTemplateMessageOptions {
  to: string;
  countryCode?: string;
  templateName: string;
  languageCode: string;
  parameterFormat: WhatsAppParameterFormat;
  bodyParameters: Array<{ name?: string; text: string }>;
  phoneNumberId?: string;
  accessToken?: string;
}

/**
 * Shared low-level Graph API dispatcher for WhatsApp messages.
 */
async function postWhatsAppGraphMessage(
  to: string,
  countryCode: string,
  payloadBuilder: (normalizedPhone: string) => Record<string, any>,
  overrides?: { phoneNumberId?: string; accessToken?: string }
): Promise<WhatsAppSendResult> {
  const config = await getWhatsAppConfig();
  const phoneNumberId = (overrides?.phoneNumberId ?? config.phoneNumberId).trim();
  const accessToken = (overrides?.accessToken ?? config.accessToken).trim();

  const normalizedPhone = normalizeWhatsAppPhone(to, countryCode || "QA");
  if (!normalizedPhone) {
    return {
      success: false,
      recipient: to,
      error: "Invalid or missing recipient phone number",
    };
  }

  if (!phoneNumberId || !accessToken) {
    return {
      success: false,
      recipient: normalizedPhone,
      error: "WhatsApp Phone Number ID or Access Token is not configured",
    };
  }

  try {
    const res = await fetch(`${GRAPH_API_BASE}/${encodeURIComponent(phoneNumberId)}/messages`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${accessToken}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify(payloadBuilder(normalizedPhone)),
    });

    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      const errDetail =
        data?.error?.error_data?.details ||
        data?.error?.message ||
        `Meta Cloud API HTTP ${res.status}`;
      return {
        success: false,
        recipient: normalizedPhone,
        error: errDetail,
        raw: data,
      };
    }

    const messageId = data?.messages?.[0]?.id;
    return {
      success: true,
      messageId,
      recipient: normalizedPhone,
      raw: data,
    };
  } catch (err: any) {
    return {
      success: false,
      recipient: normalizedPhone,
      error: err?.message || "Network error sending WhatsApp message",
    };
  }
}

/**
 * Dispatches a template message via Meta WhatsApp Cloud API.
 */
export async function sendWhatsAppTemplateMessage(
  options: SendTemplateMessageOptions
): Promise<WhatsAppSendResult> {
  const parameters = options.bodyParameters.map((p) => {
    const cleanText = sanitizeTemplateParamText(p.text || "-");
    if (options.parameterFormat === "NAMED" && p.name) {
      return {
        type: "text",
        parameter_name: p.name,
        text: cleanText,
      };
    }
    return {
      type: "text",
      text: cleanText,
    };
  });

  return postWhatsAppGraphMessage(
    options.to,
    options.countryCode || "QA",
    (normalizedPhone) => ({
      messaging_product: "whatsapp",
      to: normalizedPhone,
      type: "template",
      template: {
        name: options.templateName.trim(),
        language: {
          code: options.languageCode.trim() || "en",
        },
        ...(parameters.length > 0
          ? {
              components: [
                {
                  type: "body",
                  parameters,
                },
              ],
            }
          : {}),
      },
    }),
    { phoneNumberId: options.phoneNumberId, accessToken: options.accessToken }
  );
}

/**
 * Dispatches a free-form text message (valid within 24h customer-service reply window;
 * bypasses Marketing template #131049 frequency caps).
 */
export async function sendWhatsAppTextMessage(options: {
  to: string;
  countryCode?: string;
  text: string;
  previewUrl?: boolean;
  phoneNumberId?: string;
  accessToken?: string;
}): Promise<WhatsAppSendResult> {
  return postWhatsAppGraphMessage(
    options.to,
    options.countryCode || "QA",
    (normalizedPhone) => ({
      messaging_product: "whatsapp",
      recipient_type: "individual",
      to: normalizedPhone,
      type: "text",
      text: {
        preview_url: options.previewUrl ?? true,
        body: options.text,
      },
    }),
    { phoneNumberId: options.phoneNumberId, accessToken: options.accessToken }
  );
}
