"use client";

import React from "react";
import { usePathname } from "next/navigation";
import { formatPrice } from "@/lib/utils";
import { CheckCircle2, Truck } from "lucide-react";
import { useCountryStore } from "@/lib/store/useCountryStore";

interface FreeShippingBarProps {
  currentAmount: number;
  threshold?: number;
  isAr?: boolean;
  className?: string;
}

export function FreeShippingBar({
  currentAmount,
  threshold,
  isAr,
  className,
}: FreeShippingBarProps) {
  const pathname = usePathname();
  const isArabic = isAr ?? Boolean(pathname?.startsWith("/ar"));
  const { country, config } = useCountryStore();

  const effectiveThreshold = threshold ?? config.freeShippingThreshold ?? 0;
  const standardShippingFee = config.standardShippingFee ?? 0;
  const isFree =
    standardShippingFee <= 0 ||
    effectiveThreshold <= 0 ||
    currentAmount >= effectiveThreshold;

  const remaining = isFree ? 0 : Math.max(0, effectiveThreshold - currentAmount);
  const percentage = isFree
    ? 100
    : Math.min(100, Math.round((currentAmount / effectiveThreshold) * 100));

  const countryLabel = isArabic ? (config.nameAr || config.name) : config.name;

  return (
    <div className={`w-full bg-[#fbf9f5] p-3 rounded-[5px] border border-[#ecdec1] ${className || ""}`}>
      <div className="flex items-center gap-2 mb-1.5 text-xs text-[#1c1c1c]">
        {isFree ? (
          <>
            <CheckCircle2 size={16} className="text-[#0d9d00] shrink-0" />
            <span className="font-semibold text-[#0d9d00]">
              {isArabic
                ? `تهانينا! أنت مؤهل للحصول على توصيل مجاني في ${countryLabel}!`
                : `You qualify for Free Delivery across ${countryLabel}!`}
            </span>
          </>
        ) : (
          <>
            <Truck size={16} className="text-[#b6713e] shrink-0" />
            <span>
              {isArabic ? (
                <>
                  أضف <strong className="text-[#b6713e]">{formatPrice(remaining, country)}</strong> إضافية للحصول على{" "}
                  <strong>توصيل مجاني</strong>!
                </>
              ) : (
                <>
                  Add <strong className="text-[#b6713e]">{formatPrice(remaining, country)}</strong> more to get{" "}
                  <strong>FREE DELIVERY</strong>!
                </>
              )}
            </span>
          </>
        )}
      </div>

      <div className="w-full bg-[#e5e5e5] h-2 rounded-full overflow-hidden">
        <div
          className={`${isFree ? "bg-[#0d9d00]" : "bg-[#b6713e]"} h-full rounded-full transition-all duration-500 ease-out`}
          style={{ width: `${percentage}%` }}
        />
      </div>
    </div>
  );
}
