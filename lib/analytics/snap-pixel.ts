"use client";

export const SNAP_PIXEL_ID =
  process.env.NEXT_PUBLIC_SNAP_PIXEL_ID || "f9f3550c-7bdd-4083-bed7-b79c1a46b105";

declare global {
  interface Window {
    snaptr?: {
      (action: "init", pixelId: string, options?: Record<string, unknown>): void;
      (
        action: "track",
        eventName: string,
        eventParams?: Record<string, unknown>,
        options?: Record<string, unknown>
      ): void;
      handleRequest?: (...args: unknown[]) => void;
      queue?: unknown[];
      loaded?: boolean;
    };
  }
}

/**
 * Generate a unique event ID for deduplication between Snap Pixel & Snap CAPI
 */
export function generateSnapEventId(prefix = "snap_evt"): string {
  return `${prefix}_${Date.now()}_${Math.random().toString(36).substring(2, 9)}`;
}

/**
 * Helper to read cookie value in the browser
 */
function getCookie(name: string): string | null {
  if (typeof document === "undefined") return null;
  const match = document.cookie.match(new RegExp("(^|;\\s*)(" + name + ")=([^;]*)"));
  return match ? decodeURIComponent(match[3]) : null;
}

/**
 * Helper to extract Snapchat Click ID (ScCid) from URL query or cookie
 */
function getSnapClickId(): string | null {
  if (typeof window === "undefined") return null;
  try {
    const urlParams = new URLSearchParams(window.location.search);
    const fromUrl = urlParams.get("ScCid") || urlParams.get("sccid") || urlParams.get("sc_click_id");
    if (fromUrl) return fromUrl;
  } catch {
    // Ignore URL parse error
  }
  return getCookie("sc_click_id") || getCookie("ScCid") || getCookie("sccid");
}

function getCachedCustomerUserData(): {
  email?: string;
  phone?: string;
  firstName?: string;
  lastName?: string;
} {
  if (typeof window === "undefined") return {};
  try {
    const raw = localStorage.getItem("ramillette_auth_storage");
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    const user = parsed?.state?.user;
    if (!user) return {};
    return {
      email: user.email || undefined,
      phone: user.phone || undefined,
      firstName: user.firstName || undefined,
      lastName: user.lastName || undefined,
    };
  } catch {
    return {};
  }
}

export interface TrackSnapEventOptions {
  eventId?: string;
  userData?: {
    email?: string;
    phone?: string;
    firstName?: string;
    lastName?: string;
  };
  skipCapi?: boolean;
}

export interface SnapEventCustomData {
  value?: number | string;
  currency?: string;
  content_ids?: string[];
  content_category?: string[];
  number_items?: string[] | number[];
  item_ids?: string[];
  item_category?: string;
  price?: number | string;
  transaction_id?: string;
  [key: string]: unknown;
}

/**
 * Core function to track Snap Pixel events client-side with CAPI bridge
 */
export function trackSnapEvent(
  eventName: "PAGE_VIEW" | "VIEW_CONTENT" | "ADD_CART" | "PURCHASE" | string,
  customData: SnapEventCustomData = {},
  options: TrackSnapEventOptions = {}
): string {
  const eventId = options.eventId || generateSnapEventId(eventName.toLowerCase());

  const cachedUser = getCachedCustomerUserData();
  const mergedUserData = {
    ...cachedUser,
    ...options.userData,
  };

  // 1. Client-Side Snap Pixel
  if (typeof window !== "undefined" && typeof window.snaptr === "function") {
    try {
      // Pass client_dedup_id to ensure deduplication with server-side CAPI event_id
      window.snaptr("track", eventName, {
        ...customData,
        client_dedup_id: eventId,
        ...(mergedUserData.email ? { user_email: mergedUserData.email } : {}),
        ...(mergedUserData.phone ? { user_phone_number: mergedUserData.phone } : {}),
        ...(mergedUserData.firstName ? { user_first_name: mergedUserData.firstName } : {}),
        ...(mergedUserData.lastName ? { user_last_name: mergedUserData.lastName } : {}),
      });
    } catch (err) {
      console.warn(`[Snap Pixel] Failed to track ${eventName}:`, err);
    }
  }

  // 2. Server-Side CAPI Dispatch
  if (!options.skipCapi && typeof window !== "undefined") {
    try {
      const scCookie1 = getCookie("_scid");
      const scClickId = getSnapClickId();

      fetch("/api/analytics/snap-capi", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        keepalive: true,
        body: JSON.stringify({
          eventName,
          eventId,
          eventSourceUrl: window.location.href,
          customData,
          userData: {
            email: mergedUserData.email,
            phone: mergedUserData.phone,
            firstName: mergedUserData.firstName,
            lastName: mergedUserData.lastName,
            scCookie1,
            scClickId,
          },
        }),
      }).catch(() => {
        // Suppress non-blocking background CAPI fetch errors
      });
    } catch {
      // Ignore background network setup errors
    }
  }

  return eventId;
}

/* =========================================================================
   Standard Snap Events (PAGE_VIEW, VIEW_CONTENT, ADD_CART, PURCHASE)
========================================================================= */

/**
 * 1. PAGE_VIEW - Fires on page load and SPA route navigations
 */
export function trackSnapPageView(url?: string): string {
  const eventId = generateSnapEventId("pv");
  return trackSnapEvent("PAGE_VIEW", {}, { eventId });
}

/**
 * 2. VIEW_CONTENT - Fires when a product is viewed
 */
export function trackSnapViewContent(product: {
  id: string;
  name: string;
  price: number;
  currency?: string;
  category?: string;
}): string {
  const formattedPrice = Number(product.price) > 0 ? Number(product.price).toFixed(2) : "0.00";
  const currency = product.currency || "QAR";
  const category = product.category || "Perfumes";

  return trackSnapEvent("VIEW_CONTENT", {
    // Schema fields
    value: formattedPrice,
    currency,
    content_ids: [product.id],
    content_category: [category],
    // Additional SDK-friendly aliases
    price: formattedPrice,
    item_ids: [product.id],
    item_category: category,
  });
}

/**
 * 3. ADD_CART - Fires when a product is added to cart
 */
export function trackSnapAddToCart(item: {
  id: string;
  name: string;
  price: number;
  quantity?: number;
  currency?: string;
  category?: string;
}): string {
  const quantity = item.quantity || 1;
  const totalPrice = (Number(item.price) || 0) * quantity;
  const formattedPrice = totalPrice > 0 ? totalPrice.toFixed(2) : "0.00";
  const currency = item.currency || "QAR";
  const category = item.category || "Perfumes";

  return trackSnapEvent("ADD_CART", {
    // Schema fields
    value: formattedPrice,
    currency,
    content_ids: [item.id],
    content_category: [category],
    number_items: [String(quantity)],
    // Additional SDK-friendly aliases
    price: formattedPrice,
    item_ids: [item.id],
    item_category: category,
  });
}

/**
 * 4. PURCHASE - Fires upon successful order completion
 */
export function trackSnapPurchase(order: {
  orderNumber: string;
  totalAmount: number;
  currency?: string;
  items: Array<{
    id?: string;
    productId?: string | null;
    name?: string;
    price?: number;
    quantity: number;
  }>;
  customerEmail?: string;
  customerPhone?: string;
  customerName?: string;
}): string {
  const formattedPrice =
    Number(order.totalAmount) > 0 ? Number(order.totalAmount).toFixed(2) : "0.00";
  const currency = order.currency || "QAR";
  const contentIds = order.items.map((i) => i.productId || i.id || "").filter(Boolean);
  const numberItems = order.items.map((i) => String(i.quantity || 1));

  let firstName: string | undefined;
  let lastName: string | undefined;
  if (order.customerName) {
    const parts = order.customerName.trim().split(/\s+/);
    firstName = parts[0];
    if (parts.length > 1) {
      lastName = parts.slice(1).join(" ");
    }
  }

  return trackSnapEvent(
    "PURCHASE",
    {
      // Schema fields
      value: formattedPrice,
      currency,
      content_ids: contentIds.length > 0 ? contentIds : ["order"],
      content_category: ["Perfumes"],
      number_items: numberItems.length > 0 ? numberItems : ["1"],
      // Additional SDK-friendly aliases
      price: formattedPrice,
      item_ids: contentIds,
      item_category: "Perfumes",
      transaction_id: order.orderNumber,
    },
    {
      eventId: order.orderNumber, // Deduplication key between Pixel & CAPI
      userData: {
        email: order.customerEmail,
        phone: order.customerPhone,
        firstName,
        lastName,
      },
    }
  );
}
