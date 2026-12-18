"use client";

import React from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Phone, Truck, RotateCcw, ShieldCheck, ArrowRight } from "lucide-react";
import { useLanguageStore } from "@/lib/store/useLanguageStore";

interface HelpCenterContentProps {
  isArabic?: boolean;
}

export function HelpCenterContent({ isArabic: isArabicProp }: HelpCenterContentProps) {
  const pathname = usePathname();
  const { language } = useLanguageStore();
  const isAr =
    isArabicProp !== undefined
      ? isArabicProp
      : Boolean(pathname?.startsWith("/ar") || language === "ar");

  const prefix = isAr ? "/ar" : "";
  const homeHref = isAr ? "/ar" : "/";

  const cards = [
    {
      title: isAr ? "التوصيل وتتبع الطلبات" : "Delivery & Tracking",
      description: isAr
        ? "معلومات حول التوصيل السريع خلال ساعتين في الدوحة وبلديات قطر."
        : "Information about 2-hour express dispatch in Doha and Qatar municipalities.",
      icon: Truck,
      href: `${prefix}/pages/faqs`,
    },
    {
      title: isAr ? "الإرجاع والتبديل" : "Returns & Exchanges",
      description: isAr
        ? "اطّلع على سياسة الاستبدال خلال 14 يومًا وإجراءات الإرجاع في قطر."
        : "Review our 14-day exchange policy and returns process in Qatar.",
      icon: RotateCcw,
      href: `${prefix}/pages/returns-policy`,
    },
    {
      title: isAr ? "تواصل مع مستشار العطور" : "Contact Concierge",
      description: isAr
        ? "تحدّث مع خبراء العطور لدينا في سوق الوكرة."
        : "Speak with our fragrance specialists at Souq Al Wakra.",
      icon: Phone,
      href: `${prefix}/pages/contact`,
    },
    {
      title: isAr ? "إلغاء الطلب" : "Order Cancellation",
      description: isAr
        ? "سياسات تعديل أو إلغاء الطلب قبل الشحن"
        : "Policies regarding changing or cancelling an order prior to dispatch",
      icon: ShieldCheck,
      href: `${prefix}/pages/cancellation-policy`,
    },
  ];

  return (
    <div className="bg-[#ffffff] min-h-screen py-12" dir={isAr ? "rtl" : "ltr"}>
      <div className="ramillette-container max-w-4xl">
        <nav className="text-xs text-neutral-500 mb-8 flex items-center gap-2">
          <Link href={homeHref} className="hover:text-[#b6713e]">
            {isAr ? "الرئيسية" : "Home"}
          </Link>
          <span>/</span>
          <span className="text-[#1c1c1c] font-semibold">
            {isAr ? "مركز المساعدة" : "Help Center"}
          </span>
        </nav>

        <div className="text-center space-y-3 mb-12">
          <span className="text-xs font-bold uppercase tracking-widest text-[#b6713e]">
            {isAr ? "خدمة العملاء" : "Customer Care"}
          </span>
          <h1 className="text-3xl sm:text-4xl font-extrabold text-[#1c1c1c]">
            {isAr ? "كيف يمكننا مساعدتك؟" : "How Can We Assist You?"}
          </h1>
          <p className="text-xs sm:text-sm text-neutral-500 max-w-md mx-auto">
            {isAr
              ? "احصل على إجابات سريعة أو تواصل مباشرة مع فريقنا في قطر."
              : "Find quick answers or get in touch directly with our Qatar team."}
          </p>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-6">
          {cards.map((c) => {
            const Icon = c.icon;
            return (
              <Link
                key={c.href}
                href={c.href}
                className="p-6 rounded-[8px] bg-[#fbf9f5] border border-[#e5e5e5] hover:border-[#b6713e] hover:shadow-sm transition-all group flex flex-col justify-between"
              >
                <div className="space-y-3">
                  <div className="w-10 h-10 rounded-full bg-[#faedcd] text-[#b6713e] flex items-center justify-center">
                    <Icon size={20} />
                  </div>
                  <h3 className="text-base font-bold text-[#1c1c1c] group-hover:text-[#b6713e] transition-colors">
                    {c.title}
                  </h3>
                  <p className="text-xs text-neutral-500 leading-relaxed">
                    {c.description}
                  </p>
                </div>
                <div className="pt-4 flex items-center gap-1 text-xs font-bold text-[#b6713e]">
                  <span>{isAr ? "اعرف المزيد" : "Learn more"}</span>
                  <ArrowRight
                    size={14}
                    className={`transition-transform ${
                      isAr
                        ? "rotate-180 group-hover:-translate-x-1"
                        : "group-hover:translate-x-1"
                    }`}
                  />
                </div>
              </Link>
            );
          })}
        </div>
      </div>
    </div>
  );
}
