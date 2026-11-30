import crypto from "crypto";

export interface SnapCapiUserData {
  clientIp?: string | null;
  userAgent?: string | null;
  email?: string | null;
  phone?: string | null;
  firstName?: string | null;
  lastName?: string | null;
  scClickId?: string | null;
  scCookie1?: string | null;
}

export interface SnapCapiCustomData {
  event_id?: string;
  value?: string | number;
  currency?: string;
  content_ids?: string[];
  content_category?: string[];
  number_items?: string[];
  transaction_id?: string;
  [key: string]: unknown;
}

export interface SnapCapiEventOptions {
  eventName: "PAGE_VIEW" | "VIEW_CONTENT" | "ADD_CART" | "PURCHASE" | string;
  eventId?: string;
  eventTime?: number;
  eventSourceUrl?: string;
  userData?: SnapCapiUserData;
  customData?: SnapCapiCustomData;
}

export function hashSha256(value?: string | null): string | undefined {
  if (!value) return undefined;
  const clean = value.trim().toLowerCase();
  if (!clean) return undefined;
  return crypto.createHash("sha256").update(clean).digest("hex");
}

export function hashPhone(phone?: string | null, defaultCountryCode = "974"): string | undefined {
  if (!phone) return undefined;
  let digits = phone.replace(/\D/g, "");
  if (!digits) return undefined;
  if (digits.length === 8) {
    digits = `${defaultCountryCode}${digits}`;
  }
  return crypto.createHash("sha256").update(digits).digest("hex");
}

const DEFAULT_SNAP_PIXEL_ID = "f9f3550c-7bdd-4083-bed7-b79c1a46b105";
const DEFAULT_SNAP_CAPI_TOKEN =
  "eyJhbGciOiJIUzI1NiIsImtpZCI6IkNhbnZhc1MyU0hNQUNQcm9kIiwidHlwIjoiSldUIn0.eyJhdWQiOiJjYW52YXMtY2FudmFzYXBpIiwiaXNzIjoiY2FudmFzLXMyc3Rva2VuIiwibmJmIjoxNzk2MDQwODYxLCJzdWIiOiI4MzA4MWY3OC04YWUxLTQzZGItODcyZC01ODI0NzNjODMyYjN-UFJPRFVDVElPTn5mNDcwN2EwZS05MzE2LTQxZTEtYTAxOC1kYzY2MjI2ZWEyNDMifQ.ixI2Ud_Gz0WVIAHp5phMqSnMgWpww-N6GBYjh54r1eo";

export async function sendSnapCapiEvent({
  eventName,
  eventId,
  eventTime,
  eventSourceUrl,
  userData = {},
  customData = {},
}: SnapCapiEventOptions) {
  const pixelId =
    process.env.NEXT_PUBLIC_SNAP_PIXEL_ID ||
    process.env.SNAP_PIXEL_ID ||
    DEFAULT_SNAP_PIXEL_ID;

  const accessToken =
    process.env.SNAP_CONVERSIONS_API_ACCESS_TOKEN?.trim() ||
    process.env.SNAP_CAPI_TOKEN?.trim() ||
    DEFAULT_SNAP_CAPI_TOKEN;

  if (!pixelId || !accessToken) {
    console.warn("[Snap CAPI] Missing SNAP_PIXEL_ID or SNAP_CONVERSIONS_API_ACCESS_TOKEN");
    return { skipped: true, reason: "Missing credentials" };
  }

  const resolvedEventTime = eventTime || Math.floor(Date.now() / 1000);
  const resolvedEventId = eventId || `snap_${Date.now()}_${Math.random().toString(36).substring(2, 9)}`;

  // 1. Build user_data conforming to Snapchat CAPI schema
  const normalizedUserData: Record<string, unknown> = {};

  const hashedEmail = hashSha256(userData.email);
  if (hashedEmail) {
    normalizedUserData.em = [hashedEmail];
  }

  const hashedPhone = hashPhone(userData.phone);
  if (hashedPhone) {
    normalizedUserData.ph = [hashedPhone];
  }

  const hashedFirstName = hashSha256(userData.firstName);
  if (hashedFirstName) {
    normalizedUserData.fn = [hashedFirstName];
  }

  const hashedLastName = hashSha256(userData.lastName);
  if (hashedLastName) {
    normalizedUserData.ln = [hashedLastName];
  }

  if (userData.userAgent) {
    normalizedUserData.user_agent = userData.userAgent;
  }

  if (userData.clientIp) {
    normalizedUserData.client_ip_address = userData.clientIp;
  }

  if (userData.scClickId) {
    normalizedUserData.sc_click_id = userData.scClickId;
  }

  if (userData.scCookie1) {
    normalizedUserData.sc_cookie1 = userData.scCookie1;
  }

  // 2. Build custom_data matching Snapchat CAPI schema
  const normalizedCustomData: Record<string, unknown> = {
    event_id: resolvedEventId,
  };

  if (customData.value !== undefined && customData.value !== null) {
    normalizedCustomData.value =
      typeof customData.value === "number"
        ? customData.value.toFixed(2)
        : String(customData.value);
  }

  if (customData.currency) {
    normalizedCustomData.currency = String(customData.currency);
  }

  if (customData.content_ids && Array.isArray(customData.content_ids)) {
    normalizedCustomData.content_ids = customData.content_ids.map(String);
  }

  if (customData.content_category && Array.isArray(customData.content_category)) {
    normalizedCustomData.content_category = customData.content_category.map(String);
  } else if (typeof customData.content_category === "string") {
    normalizedCustomData.content_category = [customData.content_category];
  }

  if (customData.number_items && Array.isArray(customData.number_items)) {
    normalizedCustomData.number_items = customData.number_items.map(String);
  }

  if (customData.transaction_id) {
    normalizedCustomData.transaction_id = String(customData.transaction_id);
  }

  // 3. Construct root payload
  const endpoint = `https://tr.snapchat.com/v3/${pixelId}/events?access_token=${encodeURIComponent(
    accessToken
  )}`;

  const payload = {
    data: [
      {
        event_name: eventName,
        action_source: "website",
        event_source_url:
          eventSourceUrl ||
          process.env.NEXT_PUBLIC_SITE_URL ||
          "https://www.ramillette.com",
        event_time: resolvedEventTime,
        user_data: normalizedUserData,
        custom_data: normalizedCustomData,
      },
    ],
  };

  try {
    const res = await fetch(endpoint, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${accessToken}`,
      },
      body: JSON.stringify(payload),
    });

    const responseText = await res.text();
    let responseData: unknown = responseText;
    try {
      responseData = JSON.parse(responseText);
    } catch {
      // Raw string fallback
    }

    if (!res.ok) {
      console.error("[Snap CAPI] HTTP Error:", res.status, responseData);
      return {
        success: false,
        status: res.status,
        error: responseData,
      };
    }

    return {
      success: true,
      status: res.status,
      data: responseData,
      eventId: resolvedEventId,
    };
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : String(error);
    console.error("[Snap CAPI] Network error:", message);
    return {
      success: false,
      error: message,
    };
  }
}
