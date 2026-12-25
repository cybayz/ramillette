"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import { usePathname } from "next/navigation";
import { PartyPopper, Sparkles, Zap } from "lucide-react";
import { formatPrice } from "@/lib/utils";
import { useCountryStore } from "@/lib/store/useCountryStore";
import { useAutoOfferStore } from "@/lib/store/useAutoOfferStore";
import { useCartStore } from "@/lib/store/useCartStore";
import {
  AutoOfferCartItem,
  formatOfferRewardLabel,
  resolveAutoApplyOffer,
} from "@/lib/coupons/autoApply";

interface AutoApplyOfferBannerProps {
  subtotal: number;
  cartItems?: AutoOfferCartItem[];
  isAr?: boolean;
  className?: string;
}

const CONFETTI_PARTICLES = [
  { tx: "-72px", ty: "-58px", rot: "-220deg", color: "#16a34a", delay: "0ms" },
  { tx: "-48px", ty: "-76px", rot: "190deg", color: "#f59e0b", delay: "30ms" },
  { tx: "-18px", ty: "-82px", rot: "-150deg", color: "#ec4899", delay: "60ms" },
  { tx: "16px", ty: "-84px", rot: "210deg", color: "#3b82f6", delay: "20ms" },
  { tx: "48px", ty: "-74px", rot: "-260deg", color: "#10b981", delay: "50ms" },
  { tx: "74px", ty: "-54px", rot: "240deg", color: "#b6713e", delay: "10ms" },
  { tx: "-86px", ty: "-18px", rot: "160deg", color: "#f97316", delay: "40ms" },
  { tx: "86px", ty: "-20px", rot: "-180deg", color: "#8b5cf6", delay: "35ms" },
  { tx: "-60px", ty: "26px", rot: "140deg", color: "#eab308", delay: "70ms" },
  { tx: "62px", ty: "24px", rot: "-140deg", color: "#ef4444", delay: "65ms" },
  { tx: "-28px", ty: "-44px", rot: "290deg", color: "#06b6d4", delay: "45ms" },
  { tx: "32px", ty: "-46px", rot: "-280deg", color: "#22c55e", delay: "55ms" },
];

export function AutoApplyOfferBanner({
  subtotal,
  cartItems,
  isAr,
  className = "",
}: AutoApplyOfferBannerProps) {
  const pathname = usePathname();
  const isArabic = isAr ?? Boolean(pathname?.startsWith("/ar"));
  const { country, config } = useCountryStore();
  const storeItems = useCartStore((s) => s.items);
  const { offers, loaded, loadOffers, lastCelebratedOfferId, markCelebrated } =
    useAutoOfferStore();

  const effectiveCartItems = useMemo<AutoOfferCartItem[]>(() => {
    if (cartItems) return cartItems;
    return storeItems.map((i) => ({
      productId: i.productId,
      quantity: i.quantity,
      unitPrice: i.price,
    }));
  }, [cartItems, storeItems]);

  useEffect(() => {
    if (!loaded) {
      loadOffers();
    }
  }, [loaded, loadOffers]);

  const resolved = useMemo(
    () => resolveAutoApplyOffer(offers, subtotal, effectiveCartItems),
    [offers, subtotal, effectiveCartItems]
  );

  const [burstKey, setBurstKey] = useState(0);
  const [showBurst, setShowBurst] = useState(false);
  const prevAppliedIdRef = useRef<string | null>(null);
  const initializedRef = useRef(false);

  const currentAppliedId = resolved.appliedOffer?.id || null;

  useEffect(() => {
    if (!loaded) return;

    if (!initializedRef.current) {
      initializedRef.current = true;
      prevAppliedIdRef.current = currentAppliedId;
      if (currentAppliedId && lastCelebratedOfferId !== currentAppliedId) {
        setShowBurst(true);
        setBurstKey((k) => k + 1);
        markCelebrated(currentAppliedId);
        const t = setTimeout(() => setShowBurst(false), 1600);
        return () => clearTimeout(t);
      }
      return;
    }

    if (currentAppliedId && currentAppliedId !== prevAppliedIdRef.current) {
      setShowBurst(true);
      setBurstKey((k) => k + 1);
      markCelebrated(currentAppliedId);
      const t = setTimeout(() => setShowBurst(false), 1600);
      prevAppliedIdRef.current = currentAppliedId;
      return () => clearTimeout(t);
    }

    if (!currentAppliedId && prevAppliedIdRef.current) {
      markCelebrated(null);
    }

    prevAppliedIdRef.current = currentAppliedId;
  }, [loaded, currentAppliedId, lastCelebratedOfferId, markCelebrated]);

  if (!resolved.appliedOffer && !resolved.nextOffer) {
    return null;
  }

  if (resolved.appliedOffer) {
    const rewardLabel = formatOfferRewardLabel(
      resolved.appliedOffer,
      config.currency,
      isArabic
    );
    const nextLabel = resolved.nextOffer
      ? formatOfferRewardLabel(resolved.nextOffer, config.currency, isArabic)
      : "";

    return (
      <div
        className={`relative overflow-visible w-full rounded-[6px] border border-emerald-300 bg-gradient-to-r from-emerald-50 via-[#f2fbf5] to-[#faedcd]/50 p-3 shadow-2xs ${className}`}
      >
        {/* Party Popper Confetti Burst Overlay */}
        {showBurst && (
          <div
            key={burstKey}
            aria-hidden="true"
            className="pointer-events-none absolute left-6 top-1/2 -translate-y-1/2 z-30"
          >
            {CONFETTI_PARTICLES.map((p, idx) => (
              <span
                key={idx}
                className="animate-popper-confetti absolute w-2 h-2 rounded-[2px]"
                style={
                  {
                    backgroundColor: p.color,
                    animationDelay: p.delay,
                    "--tx": p.tx,
                    "--ty": p.ty,
                    "--rot": p.rot,
                  } as React.CSSProperties
                }
              />
            ))}
          </div>
        )}

        <div className="flex items-start gap-2.5 text-xs">
          <div
            className={`w-7 h-7 rounded-full bg-emerald-600 text-white flex items-center justify-center shrink-0 shadow-xs ${
              showBurst ? "animate-popper-bounce" : ""
            }`}
          >
            <PartyPopper size={15} />
          </div>

          <div className="flex-1 min-w-0">
            <div className="flex flex-wrap items-center justify-between gap-1">
              <span className="font-extrabold text-emerald-900">
                {isArabic
                  ? `🎉 تم تطبيق العرض تلقائياً (${rewardLabel})!`
                  : `🎉 ${rewardLabel} Auto-Applied!`}
              </span>
              <span className="font-mono font-extrabold text-emerald-700">
                -{formatPrice(resolved.discountAmount, country)}
              </span>
            </div>

            <p className="text-[11px] text-emerald-800/90 mt-0.5">
              {resolved.appliedOffer.type === "BUY_X_GET_LOWEST_FREE"
                ? isArabic
                  ? `وفرت ${formatPrice(resolved.discountAmount, country)} تلقائياً (${resolved.freeUnitsGranted || 1} من المنتجات المؤهلة الأقل سعراً مجاناً).`
                  : `You saved ${formatPrice(resolved.discountAmount, country)} automatically (${resolved.freeUnitsGranted || 1} lowest-priced eligible ${
                      (resolved.freeUnitsGranted || 1) === 1 ? "item" : "items"
                    } FREE).`
                : isArabic
                ? `وفرت ${formatPrice(resolved.discountAmount, country)} تلقائياً على هذا الطلب.`
                : `You saved ${formatPrice(resolved.discountAmount, country)} automatically — no promo code needed.`}
            </p>

            {resolved.nextOffer &&
              (resolved.nextOffer.type === "BUY_X_GET_LOWEST_FREE"
                ? resolved.itemsNeeded > 0
                : resolved.amountNeeded > 0) && (
                <p className="text-[11px] font-semibold text-[#8c4c1d] mt-1">
                  {resolved.nextOffer.type === "BUY_X_GET_LOWEST_FREE"
                    ? isArabic
                      ? `أضف ${resolved.itemsNeeded} منتجات مؤهلة أخرى للحصول على ${nextLabel}!`
                      : `Add ${resolved.itemsNeeded} more eligible item(s) to unlock ${nextLabel}!`
                    : isArabic
                    ? `أضف ${formatPrice(resolved.amountNeeded, country)} إضافية للحصول على ${nextLabel}!`
                    : `Add ${formatPrice(resolved.amountNeeded, country)} more to upgrade to ${nextLabel}!`}
                </p>
              )}
          </div>
        </div>
      </div>
    );
  }

  // Not yet unlocked -> show progress bar toward next auto-apply offer
  const next = resolved.nextOffer!;
  const isComboNext = next.type === "BUY_X_GET_LOWEST_FREE";
  const reqQty = Math.max(2, Number(next.requiredQuantity || 5));
  const minRequired = Number(next.minimumOrder || 0);
  const progressPct = isComboNext
    ? Math.min(100, Math.max(0, Math.round((resolved.qualifyingItemCount / reqQty) * 100)))
    : minRequired > 0
    ? Math.min(100, Math.max(0, Math.round((subtotal / minRequired) * 100)))
    : 0;
  const rewardLabel = formatOfferRewardLabel(next, config.currency, isArabic);

  return (
    <div
      className={`w-full bg-[#fbf9f5] p-3 rounded-[6px] border border-[#ecdec1] ${className}`}
    >
      <div className="flex items-center gap-2 mb-1.5 text-xs text-[#1c1c1c]">
        <Zap size={15} className="text-[#b6713e] shrink-0" />
        <span>
          {isComboNext ? (
            isArabic ? (
              <>
                أضف{" "}
                <strong className="text-[#b6713e]">
                  {resolved.itemsNeeded}
                </strong>{" "}
                {resolved.itemsNeeded === 1 ? "منتجاً مؤهلاً" : "منتجات مؤهلة"} للحصول على{" "}
                <strong>{rewardLabel}</strong> (الأقل سعراً مجاناً)!
              </>
            ) : (
              <>
                Add{" "}
                <strong className="text-[#b6713e]">
                  {resolved.itemsNeeded} more
                </strong>{" "}
                eligible {resolved.itemsNeeded === 1 ? "item" : "items"} to get{" "}
                <strong>{rewardLabel}</strong> (lowest-priced FREE)!
              </>
            )
          ) : isArabic ? (
            <>
              أضف{" "}
              <strong className="text-[#b6713e]">
                {formatPrice(resolved.amountNeeded, country)}
              </strong>{" "}
              إضافية للحصول على <strong>{rewardLabel}</strong> تلقائياً!
            </>
          ) : (
            <>
              Add{" "}
              <strong className="text-[#b6713e]">
                {formatPrice(resolved.amountNeeded, country)}
              </strong>{" "}
              more to get <strong>{rewardLabel}</strong>!
            </>
          )}
        </span>
      </div>

      <div className="w-full bg-[#e5e5e5] h-2 rounded-full overflow-hidden">
        <div
          className="bg-[#b6713e] h-full rounded-full transition-all duration-500 ease-out"
          style={{ width: `${progressPct}%` }}
        />
      </div>
    </div>
  );
}
