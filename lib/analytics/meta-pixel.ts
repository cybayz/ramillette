"use client";

export const META_PIXEL_ID =
  process.env.NEXT_PUBLIC_META_PIXEL_ID || "1462736741980065";

declare global {
  interface Window {
    fbq?: {
      (action: "init", pixelId: string, userData?: Record<string, unknown>): void;
      (
        action: "track" | "trackCustom",
        eventName: string,
        params?: Record<string, unknown>,
        options?: { eventID?: string; [key: string]: unknown }
      ): void;
      callMethod?: (...args: unknown[]) => void;
      queue?: unknown[];
      loaded?: boolean;
      version?: string;
    };
    _fbq?: unknown;
  }
}

/**
 * Generate a unique event ID for deduplication between Pixel & CAPI
 */
export function generateEventId(prefix = "evt"): string {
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

export interface TrackMetaEventOptions {
  eventId?: string;
  userData?: {
    email?: string;
    phone?: string;
    name?: string;
  };
  skipCapi?: boolean;
}

/**
 * Core function to track Meta Pixel events client-side with optional CAPI bridge
 */
export function trackMetaEvent(
  eventName:
    | "PageView"
    | "ViewContent"
    | "AddToCart"
    | "InitiateCheckout"
    | "AddPaymentInfo"
    | "Purchase"
    | string,
  customData: Record<string, unknown> = {},
  options: TrackMetaEventOptions = {}
): string {
  const eventId = options.eventId || generateEventId(eventName.toLowerCase());

  // 1. Fire Client-side Meta Pixel
  if (typeof window !== "undefined" && typeof window.fbq === "function") {
    try {
      window.fbq("track", eventName, customData, { eventID: eventId });
    } catch (err) {
      console.warn(`[Meta Pixel] Failed to track ${eventName}:`, err);
    }
  }

  // 2. Dispatch background server-side CAPI event for maximum delivery & deduplication
  if (!options.skipCapi && typeof window !== "undefined") {
    try {
      const fbp = getCookie("_fbp");
      const fbc = getCookie("_fbc");

      fetch("/api/analytics/meta-capi", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        keepalive: true,
        body: JSON.stringify({
          eventName,
          eventId,
          eventSourceUrl: window.location.href,
          customData,
          userData: {
            email: options.userData?.email,
            phone: options.userData?.phone,
            name: options.userData?.name,
            fbp,
            fbc,
          },
        }),
      }).catch(() => {
        // Suppress non-blocking CAPI errors in the background
      });
    } catch {
      // Ignore background network setup errors
    }
  }

  return eventId;
}

/* =========================================================================
   6 Standard Required Events for Meta Pixel & CAPI
========================================================================= */

/**
 * 1. PageView - Fires on initial page load and SPA route navigations
 */
export function trackPageView(url?: string): string {
  const eventId = generateEventId("pv");
  if (typeof window !== "undefined" && typeof window.fbq === "function") {
    window.fbq("track", "PageView", {}, { eventID: eventId });
  }

  if (typeof window !== "undefined") {
    fetch("/api/analytics/meta-capi", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      keepalive: true,
      body: JSON.stringify({
        eventName: "PageView",
        eventId,
        eventSourceUrl: url || window.location.href,
      }),
    }).catch(() => {});
  }

  return eventId;
}

/**
 * 2. ViewContent - When a user views a product details page
 */
export function trackViewContent(product: {
  id: string;
  name: string;
  price: number;
  currency?: string;
  category?: string;
  variantId?: string;
}): string {
  return trackMetaEvent("ViewContent", {
    content_name: product.name,
    content_ids: [product.id],
    content_type: "product",
    value: Number(product.price) || 0,
    currency: product.currency || "QAR",
    content_category: product.category || "Perfumes",
    ...(product.variantId ? { variant_id: product.variantId } : {}),
  });
}

/**
 * 3. AddToCart - When a customer adds an item to their cart
 */
export function trackAddToCart(item: {
  id: string;
  name: string;
  price: number;
  quantity?: number;
  currency?: string;
  category?: string;
}): string {
  const quantity = item.quantity || 1;
  const price = Number(item.price) || 0;

  return trackMetaEvent("AddToCart", {
    content_name: item.name,
    content_ids: [item.id],
    content_type: "product",
    value: price * quantity,
    currency: item.currency || "QAR",
    contents: [
      {
        id: item.id,
        quantity,
        item_price: price,
      },
    ],
    num_items: quantity,
  });
}

/**
 * 4. InitiateCheckout - When a customer enters the checkout process
 */
export function trackInitiateCheckout(checkout: {
  items: Array<{
    id?: string;
    productId: string;
    name: string;
    price: number;
    quantity: number;
  }>;
  total: number;
  currency?: string;
  numItems?: number;
}): string {
  const numItems =
    checkout.numItems ??
    checkout.items.reduce((sum, item) => sum + (item.quantity || 1), 0);

  return trackMetaEvent("InitiateCheckout", {
    content_ids: checkout.items.map((i) => i.productId),
    contents: checkout.items.map((i) => ({
      id: i.productId,
      quantity: i.quantity,
      item_price: Number(i.price) || 0,
    })),
    content_type: "product",
    num_items: numItems,
    value: Number(checkout.total) || 0,
    currency: checkout.currency || "QAR",
  });
}

/**
 * 5. AddPaymentInfo - When a customer selects/submits payment information
 */
export function trackAddPaymentInfo(info: {
  paymentMethod: string;
  total: number;
  currency?: string;
  items?: Array<{
    productId: string;
    price: number;
    quantity: number;
  }>;
}): string {
  return trackMetaEvent("AddPaymentInfo", {
    payment_method: info.paymentMethod,
    value: Number(info.total) || 0,
    currency: info.currency || "QAR",
    content_ids: info.items?.map((i) => i.productId) || [],
    contents: info.items?.map((i) => ({
      id: i.productId,
      quantity: i.quantity,
      item_price: Number(i.price) || 0,
    })),
  });
}

/**
 * 6. Purchase - When an order is confirmed on the checkout success page
 */
export function trackPurchase(order: {
  orderNumber: string;
  totalAmount: number;
  currency?: string;
  items: Array<{
    productId?: string;
    id?: string;
    name?: string;
    price?: number;
    quantity: number;
  }>;
  customerEmail?: string;
  customerPhone?: string;
  customerName?: string;
}): string {
  const numItems = order.items.reduce((sum, i) => sum + (i.quantity || 1), 0);

  return trackMetaEvent(
    "Purchase",
    {
      content_type: "product",
      content_ids: order.items.map((i) => i.productId || i.id || ""),
      contents: order.items.map((i) => ({
        id: i.productId || i.id || "",
        quantity: i.quantity,
        item_price: Number(i.price) || 0,
      })),
      num_items: numItems,
      value: Number(order.totalAmount) || 0,
      currency: order.currency || "QAR",
      order_id: order.orderNumber,
    },
    {
      eventId: order.orderNumber, // Deduplication key between Pixel & CAPI
      userData: {
        email: order.customerEmail,
        phone: order.customerPhone,
        name: order.customerName,
      },
    }
  );
}
