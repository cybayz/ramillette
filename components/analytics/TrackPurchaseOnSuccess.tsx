"use client";

import { useEffect, useRef } from "react";
import { trackPurchase } from "@/lib/analytics/meta-pixel";
import { trackSnapPurchase } from "@/lib/analytics/snap-pixel";

export interface TrackPurchaseProps {
  order: {
    orderNumber: string;
    totalAmount: number;
    currency?: string;
    customerEmail?: string | null;
    customerPhone?: string | null;
    customerName?: string | null;
    items: Array<{
      id?: string;
      productId?: string | null;
      name?: string;
      price: number;
      quantity: number;
    }>;
  };
}

export function TrackPurchaseOnSuccess({ order }: TrackPurchaseProps) {
  const hasTracked = useRef(false);

  useEffect(() => {
    if (!order?.orderNumber || hasTracked.current) return;

    // Prevent duplicate fires if the customer reloads the success page
    const sessionKey = `meta_purchase_tracked_${order.orderNumber}`;
    try {
      if (sessionStorage.getItem(sessionKey)) {
        return;
      }
      sessionStorage.setItem(sessionKey, "1");
    } catch {
      // Fallback if sessionStorage is unavailable
    }

    hasTracked.current = true;

    trackPurchase({
      orderNumber: order.orderNumber,
      totalAmount: Number(order.totalAmount) || 0,
      currency: order.currency || "QAR",
      customerEmail: order.customerEmail || undefined,
      customerPhone: order.customerPhone || undefined,
      customerName: order.customerName || undefined,
      items: order.items.map((i) => ({
        id: i.id,
        productId: i.productId || i.id || "",
        name: i.name,
        price: Number(i.price) || 0,
        quantity: i.quantity || 1,
      })),
    });

    trackSnapPurchase({
      orderNumber: order.orderNumber,
      totalAmount: Number(order.totalAmount) || 0,
      currency: order.currency || "QAR",
      customerEmail: order.customerEmail || undefined,
      customerPhone: order.customerPhone || undefined,
      customerName: order.customerName || undefined,
      items: order.items.map((i) => ({
        id: i.id,
        productId: i.productId || i.id || "",
        name: i.name,
        price: Number(i.price) || 0,
        quantity: i.quantity || 1,
      })),
    });
  }, [order]);

  return null;
}

