import crypto from "crypto";

export interface MetaCapiUserData {
  clientIp?: string | null;
  userAgent?: string | null;
  email?: string | null;
  phone?: string | null;
  firstName?: string | null;
  lastName?: string | null;
  city?: string | null;
  country?: string | null;
  fbp?: string | null;
  fbc?: string | null;
}

export interface MetaCapiCustomData {
  value?: number;
  currency?: string;
  content_name?: string;
  content_category?: string;
  content_ids?: string[];
  contents?: Array<{
    id: string;
    quantity: number;
    item_price?: number;
  }>;
  content_type?: string;
  num_items?: number;
  order_id?: string;
  status?: string;
  [key: string]: unknown;
}

export interface MetaCapiEventOptions {
  eventName:
    | "PageView"
    | "ViewContent"
    | "AddToCart"
    | "InitiateCheckout"
    | "AddPaymentInfo"
    | "Purchase"
    | string;
  eventId?: string;
  eventTime?: number;
  eventSourceUrl?: string;
  userData?: MetaCapiUserData;
  customData?: MetaCapiCustomData;
}

export function hashSha256(value?: string | null): string | undefined {
  if (!value) return undefined;
  const clean = value.trim().toLowerCase();
  if (!clean) return undefined;
  return crypto.createHash("sha256").update(clean).digest("hex");
}

export function hashPhone(phone?: string | null, defaultCountryCode = "974"): string | undefined {
  if (!phone) return undefined;
  // Keep only digits
  let digits = phone.replace(/\D/g, "");
  if (!digits) return undefined;
  // If local number without country code, prefix default (Qatar 974)
  if (digits.length === 8) {
    digits = `${defaultCountryCode}${digits}`;
  }
  return crypto.createHash("sha256").update(digits).digest("hex");
}

export async function sendMetaCapiEvent({
  eventName,
  eventId,
  eventTime,
  eventSourceUrl,
  userData = {},
  customData = {},
}: MetaCapiEventOptions) {
  const pixelId =
    process.env.NEXT_PUBLIC_META_PIXEL_ID ||
    process.env.META_PIXEL_ID ||
    "1462736741980065";
  const accessToken = process.env.META_CONVERSIONS_API_ACCESS_TOKEN?.trim();
  const testEventCode =
    process.env.META_CAPI_TEST_EVENT_CODE?.trim() || "TEST87758";

  const resolvedEventTime = eventTime || Math.floor(Date.now() / 1000);

  // Normalize user data for Meta
  const normalizedUserData: Record<string, unknown> = {};

  if (userData.clientIp) normalizedUserData.client_ip_address = userData.clientIp;
  if (userData.userAgent) normalizedUserData.client_user_agent = userData.userAgent;
  if (userData.email) normalizedUserData.em = [hashSha256(userData.email)];
  if (userData.phone) normalizedUserData.ph = [hashPhone(userData.phone)];
  if (userData.firstName) normalizedUserData.fn = [hashSha256(userData.firstName)];
  if (userData.lastName) normalizedUserData.ln = [hashSha256(userData.lastName)];
  if (userData.city) normalizedUserData.ct = [hashSha256(userData.city)];
  if (userData.country) normalizedUserData.country = [hashSha256(userData.country)];
  if (userData.fbp) normalizedUserData.fbp = userData.fbp;
  if (userData.fbc) normalizedUserData.fbc = userData.fbc;

  const payload: Record<string, unknown> = {
    data: [
      {
        event_name: eventName,
        event_time: resolvedEventTime,
        event_id: eventId,
        event_source_url:
          eventSourceUrl ||
          process.env.NEXT_PUBLIC_SITE_URL ||
          "https://www.ramillette.com",
        action_source: "website",
        user_data: normalizedUserData,
        custom_data: customData,
      },
    ],
  };

  if (testEventCode) {
    payload.test_event_code = testEventCode;
  }

  if (!accessToken) {
    if (process.env.NODE_ENV !== "production") {
      console.log(
        `[Meta CAPI] Logged event: "${eventName}" (Event ID: ${eventId || "none"}, Test Code: ${testEventCode}). Note: Provide META_CONVERSIONS_API_ACCESS_TOKEN in .env to transmit server-to-server to Meta.`
      );
    }
    return {
      success: true,
      delivered: false,
      message: "META_CONVERSIONS_API_ACCESS_TOKEN not configured. Event queued locally.",
    };
  }

  try {
    const res = await fetch(
      `https://graph.facebook.com/v19.0/${pixelId}/events?access_token=${accessToken}`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      }
    );

    const data = await res.json();
    if (!res.ok) {
      console.error("[Meta CAPI] Error dispatching event to Meta:", data);
      return { success: false, delivered: false, error: data };
    }

    return { success: true, delivered: true, response: data };
  } catch (err) {
    console.error("[Meta CAPI] Network error sending to Meta Graph API:", err);
    return { success: false, delivered: false, error: err };
  }
}
