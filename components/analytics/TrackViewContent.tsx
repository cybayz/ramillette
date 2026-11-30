"use client";

import { useEffect, useRef } from "react";
import { trackViewContent } from "@/lib/analytics/meta-pixel";
import { trackSnapViewContent } from "@/lib/analytics/snap-pixel";
import { useCountryStore } from "@/lib/store/useCountryStore";

interface TrackViewContentProps {
  product: {
    id: string;
    name: string;
    basePrice: number;
    category?: string;
  };
}

export function TrackViewContent({ product }: TrackViewContentProps) {
  const { config } = useCountryStore();
  const trackedId = useRef<string | null>(null);

  useEffect(() => {
    if (!product?.id) return;
    if (trackedId.current === product.id) return;
    trackedId.current = product.id;

    trackViewContent({
      id: product.id,
      name: product.name,
      price: Number(product.basePrice) || 0,
      currency: config?.currency || "QAR",
      category: product.category,
    });

    trackSnapViewContent({
      id: product.id,
      name: product.name,
      price: Number(product.basePrice) || 0,
      currency: config?.currency || "QAR",
      category: product.category,
    });
  }, [product, config?.currency]);

  return null;
}

