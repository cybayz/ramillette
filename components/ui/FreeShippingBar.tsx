"use client";

import React from "react";
import { usePathname } from "next/navigation";
import { formatPrice } from "@/lib/utils";
import { Truck } from "lucide-react";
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

  const distanceEnabled = Boolean(config.distanceDeliveryEnabled);
  const radiusKm = config.freeDeliveryRadiusKm ?? 10;
  const outsideFreeThreshold = config.outsideRadiusFreeThreshold ?? 200;
  const effectiveThreshold =
    threshold ??
    (distanceEnabled ? outsideFreeThreshold : config.freeShippingThreshold) ??
    0;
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

  if (isFree) {
    return (
      <div
        className={`w-full rounded-[6px] border border-emerald-300 bg-gradient-to-r from-emerald-50 via-[#f2fbf5] to-[#faedcd]/50 p-3 shadow-2xs ${
          className || ""
        }`}
      >
        <div className="flex items-start gap-2.5 text-xs">
          <div className="w-7 h-7 rounded-full bg-emerald-600 text-white flex items-center justify-center shrink-0 shadow-xs">
            <Truck size={15} />
          </div>

          <div className="flex-1 min-w-0">
            <div className="flex flex-wrap items-center justify-between gap-1">
              <span className="font-extrabold text-emerald-900">
                {isArabic
                  ? `أنت مؤهل للحصول على توصيل مجاني في ${countryLabel}!`
                  : `You qualify for Free Delivery across ${countryLabel}!`}
              </span>
              <span className="font-mono font-extrabold text-emerald-700">
                {isArabic ? "مجاناً" : "FREE"}
              </span>
            </div>

            <p className="text-[11px] text-emerald-800/90 mt-0.5">
              {isArabic
                ? "تم تفعيل التوصيل السريع المجاني على طلبك."
                : "Complimentary express delivery unlocked on your order."}
            </p>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div
      className={`w-full bg-[#fbf9f5] p-3 rounded-[6px] border border-[#ecdec1] ${
        className || ""
      }`}
    >
      <div className="flex items-center gap-2 mb-1.5 text-xs text-[#1c1c1c]">
        <Truck size={15} className="text-[#b6713e] shrink-0" />
        <span>
          {distanceEnabled ? (
            isArabic ? (
              <>
                توصيل مجاني حتى مسافة <strong>{radiusKm} كم</strong> من المتجر! خارج {radiusKm} كم، أضف{" "}
                <strong className="text-[#b6713e]">
                  {formatPrice(remaining, country)}
                </strong>{" "}
                للحصول على <strong>توصيل مجاني</strong>.
              </>
            ) : (
              <>
                Free delivery up to <strong>{radiusKm} km</strong> from our store! Outside {radiusKm} km, add{" "}
                <strong className="text-[#b6713e]">
                  {formatPrice(remaining, country)}
                </strong>{" "}
                for <strong>FREE DELIVERY</strong>.
              </>
            )
          ) : isArabic ? (
            <>
              أضف{" "}
              <strong className="text-[#b6713e]">
                {formatPrice(remaining, country)}
              </strong>{" "}
              إضافية للحصول على <strong>توصيل مجاني</strong>!
            </>
          ) : (
            <>
              Add{" "}
              <strong className="text-[#b6713e]">
                {formatPrice(remaining, country)}
              </strong>{" "}
              more to get <strong>FREE DELIVERY</strong>!
            </>
          )}
        </span>
      </div>

      <div className="w-full bg-[#e5e5e5] h-2 rounded-full overflow-hidden">
        <div
          className="bg-[#b6713e] h-full rounded-full transition-all duration-500 ease-out"
          style={{ width: `${percentage}%` }}
        />
      </div>
    </div>
  );
}
