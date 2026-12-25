"use client";

import React, { useState } from "react";
import Image from "next/image";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useCartStore } from "@/lib/store/useCartStore";
import { Drawer } from "@/lib/../components/ui/Drawer";
import { FreeShippingBar } from "@/lib/../components/ui/FreeShippingBar";
import { AutoApplyOfferBanner } from "@/components/ui/AutoApplyOfferBanner";
import { QuantityStepper } from "@/lib/../components/ui/QuantityStepper";
import { Button } from "@/lib/../components/ui/Button";
import { formatPrice } from "@/lib/utils";
import { ShoppingBag, Trash2, ArrowRight, Plus, Coins } from "lucide-react";
import { useCountryStore } from "@/lib/store/useCountryStore";
import { useAutoOfferStore } from "@/lib/store/useAutoOfferStore";
import { useLanguageStore } from "@/lib/store/useLanguageStore";
import { getProductTitle } from "@/lib/i18n";
import { resolveAutoApplyOffer } from "@/lib/coupons/autoApply";
import { PayLaterCartButton } from "@/components/cart/PayLaterCartButton";

export function CartDrawer() {
  const pathname = usePathname();
  if (pathname?.includes("/checkout")) {
    return null;
  }

  const isAr = Boolean(pathname?.startsWith("/ar"));
  const { country, config, loadCountries } = useCountryStore();
  const { offers: autoOffers, loadOffers: loadAutoOffers } = useAutoOfferStore();
  const { language } = useLanguageStore();
  const isDisplayAr = isAr || language === "ar";

  const {
    items,
    isOpen,
    closeCart,
    removeItem,
    updateQuantity,
    getSubtotal,
    getTotalItems,
    orderNote,
    setOrderNote,
  } = useCartStore();

  const [agreedToTerms, setAgreedToTerms] = useState(true);
  const [showNoteInput, setShowNoteInput] = useState(false);
  const [isRedirecting, setIsRedirecting] = useState(false);
  const [loyaltyInfo, setLoyaltyInfo] = useState<{ points: number; earnedPts: number } | null>(null);

  React.useEffect(() => {
    if (!isOpen) return;
    loadCountries();
    loadAutoOffers();
    fetch(`/api/loyalty/status?country=${country}`)
      .then((r) => r.json())
      .then((data) => {
        if (data.authenticated) {
          const ratio = data.config?.loyaltyEarnValue || 100;
          const sub = getSubtotal();
          const earned = Math.floor(sub / ratio);
          setLoyaltyInfo({ points: data.points || 0, earnedPts: earned });
        }
      })
      .catch(() => {});
  }, [isOpen, country, items]);

  const handleProceedToCheckout = async () => {
    setIsRedirecting(true);
    closeCart();
    try {
      const res = await fetch("/api/auth/me");
      const data = await res.json();
      if (data?.user) {
        window.location.href = isAr ? "/ar/checkout" : "/checkout";
      } else {
        window.location.href = isAr
          ? "/ar/account/login?redirect=/ar/checkout"
          : "/account/login?redirect=/checkout";
      }
    } catch {
      window.location.href = isAr
        ? "/ar/account/login?redirect=/ar/checkout"
        : "/account/login?redirect=/checkout";
    }
  };

  const handleBuyWithPayLater = async () => {
    setIsRedirecting(true);
    closeCart();
    const targetUrl = isAr ? "/ar/checkout?method=PAYLATER" : "/checkout?method=PAYLATER";
    try {
      const res = await fetch("/api/auth/me");
      const data = await res.json();
      if (data?.user) {
        window.location.href = targetUrl;
      } else {
        window.location.href = isAr
          ? `/ar/account/login?redirect=${encodeURIComponent(targetUrl)}`
          : `/account/login?redirect=${encodeURIComponent(targetUrl)}`;
      }
    } catch {
      window.location.href = isAr
        ? `/ar/account/login?redirect=${encodeURIComponent(targetUrl)}`
        : `/account/login?redirect=${encodeURIComponent(targetUrl)}`;
    }
  };

  const subtotal = getSubtotal();
  const totalCount = getTotalItems();
  const autoOfferResult = resolveAutoApplyOffer(
    autoOffers,
    subtotal,
    items.map((i) => ({ productId: i.productId, quantity: i.quantity, unitPrice: i.price }))
  );
  const autoDiscount = autoOfferResult.discountAmount;
  const effectiveSubtotal = Math.max(0, subtotal - autoDiscount);

  return (
    <Drawer
      isOpen={isOpen}
      onClose={closeCart}
      maxWidth="max-w-md"
      title={
        <div className="flex items-center gap-2">
          <span>{isAr ? "سلة التسوق" : "Shopping Cart"}</span>
          <span className="text-xs bg-[#faedcd] text-[#1c1c1c] font-bold px-2 py-0.5 rounded-full border border-[#ecdec1]">
            {totalCount}
          </span>
        </div>
      }
      footer={
        items.length > 0 ? (
          <div className="space-y-2.5">
            {/* Subtotal & Auto-Applied Offer */}
            <div className="space-y-1">
              {autoDiscount > 0 && (
                <div className="flex items-center justify-between text-xs font-semibold text-emerald-700">
                  <span>{isAr ? "خصم تلقائي" : "Auto-Applied Offer"}</span>
                  <span>-{formatPrice(autoDiscount, country)}</span>
                </div>
              )}
              <div className="flex items-center justify-between">
                <div>
                  <span className="text-xs font-semibold text-neutral-600 block">
                    {isAr ? "المجموع الفرعي" : "Subtotal"}
                  </span>
                  <span className="text-[10px] text-neutral-400">
                    {isAr ? "الضرائب ورسوم الشحن تُحسب عند الدفع" : "Taxes & shipping calculated at checkout"}
                  </span>
                </div>
                <div className="text-right">
                  {autoDiscount > 0 && (
                    <span className="text-xs text-neutral-400 line-through block">
                      {formatPrice(subtotal, country)}
                    </span>
                  )}
                  <span className="text-base sm:text-lg font-bold text-[#1c1c1c]">
                    {formatPrice(effectiveSubtotal, country)}
                  </span>
                </div>
              </div>
            </div>

            {/* Terms agreement */}
            <label className="flex items-center gap-2 text-[11px] text-neutral-600 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={agreedToTerms}
                onChange={(e) => setAgreedToTerms(e.target.checked)}
                className="rounded border-[#e5e5e5] text-[#b6713e] focus:ring-[#b6713e] w-3.5 h-3.5 cursor-pointer"
              />
              <span>
                {isAr ? "أوافق على " : "I agree with the "}
                <Link
                  href="/pages/term-and-services"
                  className="underline hover:text-[#b6713e]"
                  onClick={closeCart}
                >
                  {isAr ? "الشروط والأحكام" : "Terms & Conditions"}
                </Link>
              </span>
            </label>

            {/* Action Buttons */}
            <div className="space-y-3 pt-1">
              <button
                type="button"
                disabled={!agreedToTerms || isRedirecting}
                onClick={handleProceedToCheckout}
                className="w-full h-13 rounded-2xl bg-[#eed2a4] hover:bg-[#e5c692] active:scale-[0.99] text-black font-bold text-sm sm:text-base flex items-center justify-center gap-2.5 transition-all shadow-xs cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
              >
                <span>{isAr ? "المتابعة إلى الدفع" : "Proceed to Checkout"}</span>
                <ArrowRight size={18} className="rtl:rotate-180" />
              </button>

              <PayLaterCartButton
                onPayLaterClick={handleBuyWithPayLater}
                subtotal={effectiveSubtotal}
                currency={config.currency}
                isAr={isAr}
                disabled={!agreedToTerms}
              />
            </div>

          </div>
        ) : undefined
      }
    >
      <div className="flex flex-col">
        {/* Free Shipping Progress */}
        <div className="mb-3 space-y-2">
          <FreeShippingBar currentAmount={subtotal} isAr={isAr} />
          {items.length > 0 && (
            <AutoApplyOfferBanner subtotal={subtotal} isAr={isAr} />
          )}
        </div>

        {/* Empty State */}
        {items.length === 0 ? (
          <div className="flex flex-col items-center justify-center py-12 text-center">
            <div className="w-16 h-16 rounded-full bg-neutral-100 flex items-center justify-center text-neutral-400 mb-4">
              <ShoppingBag size={32} />
            </div>
            <h3 className="text-lg font-semibold text-[#1c1c1c] mb-1">
              {isAr ? "سلة التسوق فارغة" : "Your cart is empty"}
            </h3>
            <p className="text-sm text-neutral-500 max-w-xs mb-6">
              {isAr
                ? "اكتشف تشكيلاتنا العطرية الفاخرة ودهن العود النادر."
                : "Discover our signature fragrances and luxurious Arabian oud collections."}
            </p>
            <Button
              variant="primary"
              onClick={closeCart}
              className="w-full max-w-xs"
            >
              {isAr ? "ابدأ التسوق" : "Start Shopping"}
            </Button>
          </div>
        ) : (
          <div className="space-y-3.5 pb-2">
            {/* Header subline with quick Add More Items action */}
            <div className="flex items-center justify-between pb-2.5 border-b border-[#f0ebe1] text-xs shrink-0">
              <span className="text-neutral-600 font-semibold">
                {totalCount} {totalCount === 1 ? (isAr ? "عطر في السلة" : "item in bag") : (isAr ? "عطور في السلة" : "items in bag")}
              </span>
              <Link
                href={isAr ? "/ar/shop" : "/shop"}
                onClick={closeCart}
                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full bg-[#16a34a] hover:bg-[#15803d] text-white text-xs font-bold shadow-sm active:scale-95 transition-all cursor-pointer"
              >
                <Plus size={14} strokeWidth={2.5} />
                <span>{isAr ? "إضافة المزيد" : "Add More"}</span>
              </Link>
            </div>

            {/* Cart Items List - Never squished, naturally scrollable */}
            <div className="divide-y divide-[#e5e5e5]">
              {items.map((item) => {
                const displayName = getProductTitle(
                  item.name,
                  item.slug,
                  isDisplayAr ? "ar" : "en",
                  item.nameAr
                );
                return (
                <div key={item.id} className="py-3.5 flex gap-3.5 items-start">
                  {/* Image */}
                  <div className="relative w-20 h-20 rounded-[6px] bg-[#fbf9f5] overflow-hidden shrink-0 border border-[#e5e5e5]">
                    {item.image ? (
                      <Image
                        src={item.image}
                        alt={displayName}
                        fill
                        className="object-contain p-1"
                        sizes="80px"
                      />
                    ) : (
                      <div className="w-full h-full flex items-center justify-center text-xs text-neutral-400">
                        No image
                      </div>
                    )}
                  </div>

                  {/* Details */}
                  <div className="flex-1 min-w-0">
                    <Link
                      href={`${isDisplayAr ? "/ar" : ""}/product/${item.slug}`}
                      onClick={closeCart}
                      className="text-sm font-semibold text-[#1c1c1c] hover:text-[#b6713e] transition-colors line-clamp-1"
                    >
                      {displayName}
                    </Link>

                    {item.variantName && (
                      <p className="text-xs text-neutral-500 mt-0.5">
                        Size: {item.variantName}
                      </p>
                    )}

                    <div className="text-sm font-bold text-[#1c1c1c] mt-1">
                      {formatPrice(item.price, country)}
                    </div>

                    <div className="flex items-center justify-between mt-2">
                      <QuantityStepper
                        size="sm"
                        quantity={item.quantity}
                        onIncrease={() =>
                          updateQuantity(item.id, item.quantity + 1)
                        }
                        onDecrease={() =>
                          updateQuantity(item.id, item.quantity - 1)
                        }
                        max={item.maxStock}
                      />

                      <button
                        onClick={() => removeItem(item.id)}
                        className="p-1.5 text-neutral-400 hover:text-red-600 transition-colors"
                        aria-label="Remove item"
                      >
                        <Trash2 size={15} />
                      </button>
                    </div>
                  </div>
                </div>
                );
              })}
            </div>

            {/* Order note toggle */}
            <div className="pt-2 border-t border-[#f0ebe1]">
              <button
                onClick={() => setShowNoteInput(!showNoteInput)}
                className="text-xs text-neutral-600 hover:text-[#b6713e] underline font-medium"
              >
                {showNoteInput
                  ? (isAr ? "إخفاء ملاحظات التوصيل" : "Hide delivery note")
                  : (isAr ? "إضافة ملاحظة على التوصيل" : "Add delivery note")}
              </button>
              {showNoteInput && (
                <textarea
                  rows={2}
                  value={orderNote}
                  onChange={(e) => setOrderNote(e.target.value)}
                  placeholder={
                    isAr
                      ? "اكتب تعليمات خاصة أو نص بطاقة الإهداء..."
                      : "Enter special instructions or gift card text..."
                  }
                  className="w-full mt-2 text-xs p-2.5 border border-[#e5e5e5] rounded-[5px] focus:outline-none focus:border-[#b6713e]"
                />
              )}
            </div>

            {/* Loyalty Rewards Teaser */}
            {loyaltyInfo && (
              <div className="p-2.5 bg-amber-50/80 border border-amber-200/90 rounded-[6px] flex items-center justify-between text-xs">
                <div className="flex items-center gap-1.5 text-amber-900">
                  <Coins size={14} className="text-[#b6713e]" />
                  <span>
                    {loyaltyInfo.points > 0 ? (
                      <>
                        {isAr ? "لديك " : "You have "}
                        <strong>{loyaltyInfo.points} {isAr ? "نقطة" : "pts"}</strong>
                        {isAr ? " لاستبدالها عند الدفع" : " to redeem at checkout"}
                      </>
                    ) : (
                      <>
                        {isAr ? "ستحصل على " : "You will earn "}
                        <strong>+{loyaltyInfo.earnedPts} {isAr ? "نقطة" : "pts"}</strong>
                        {isAr ? " من هذا الطلب" : " on this order"}
                      </>
                    )}
                  </span>
                </div>
                <span className="text-[10px] font-bold text-[#b6713e] uppercase">
                  VIP
                </span>
              </div>
            )}

            {/* Trust Reassurance and View Full Cart link */}
            <div className="pt-2 border-t border-[#f0ebe1] flex items-center justify-between text-[11px] text-neutral-400">
              <span>{isAr ? "🔒 دفع آمن ومشفر 100%" : "🔒 100% Safe & Encrypted"}</span>
              <Link
                href={isAr ? "/ar/cart" : "/cart"}
                onClick={closeCart}
                className="text-neutral-500 hover:text-[#b6713e] underline font-medium"
              >
                {isAr ? "عرض سلة التسوق" : "View Full Cart"}
              </Link>
            </div>
          </div>
        )}
      </div>
    </Drawer>
  );
}
