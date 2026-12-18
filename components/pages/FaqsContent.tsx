"use client";

import React from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { HelpCircle, ChevronRight } from "lucide-react";
import { useLanguageStore } from "@/lib/store/useLanguageStore";

interface FaqsContentProps {
  isArabic?: boolean;
}

export function FaqsContent({ isArabic: isArabicProp }: FaqsContentProps) {
  const pathname = usePathname();
  const { language } = useLanguageStore();
  const isAr =
    isArabicProp !== undefined
      ? isArabicProp
      : Boolean(pathname?.startsWith("/ar") || language === "ar");

  const prefix = isAr ? "/ar" : "";
  const homeHref = isAr ? "/ar" : "/";

  const faqs = isAr
    ? [
        {
          q: "ما المدة المستغرقة للتوصيل داخل الدوحة ومختلف أنحاء قطر؟",
          a: "تسلّم الطلبات داخل الدوحة والوكرة ولوسيل عبر مندوبي التوصيل السريع التابعين لنا، وذلك خلال ساعتين من تقديم الطلب. أما الطلبات الموجّهة إلى البلديات الأخرى في دولة قطر، فيتم توصيلها خلال 24 ساعة",
        },
        {
          q: "ما هو الحد الأدنى للحصول على الشحن المجاني؟",
          a: "تتأهل جميع الطلبات التي تبلغ قيمتها 900 ريال قطري أو أكثر للحصول على شحن سريع مجاني بالكامل في جميع أنحاء قطر. أما الطلبات التي تقل قيمتها عن 900 ريال قطري، فتبلغ رسوم التوصيل العادي 30 ر.ق.",
        },
        {
          q: "هل يمكنني الدفع عند الاستلام؟",
          a: "نعم! تتوفر خدمة الدفع عند الاستلام في جميع أنحاء قطر. يمكنك الدفع نقدا أو بالبطاقة مباشرة لمندوب التوصيل عند استلام عطرك عند باب منزلك.",
        },
        {
          q: "هل عطور راميليت أصلية وتدوم طويلاً؟",
          a: "بكل تأكيد. تُصاغ جميع عطورنا بتركيز إكستريت دي بارفان (Extrait de Parfum) وأو دي بارفان باستخدام أفخم الزيوت العطرية العربية والأوروبية، لتمنحك ثباتاً يدوم لأكثر من 12 ساعة وفوحاناً ملموساً.",
        },
        {
          q: "هل يمكنني زيارة متجركم الفعلي في قطر؟",
          a: "نعم! يقع بوتيكنا الرئيسي في قرية سوق الوكرة التراثية (مبنى 45)، الدوحة، قطر. يسعدنا استقبالكم لتجربة مجموعتنا الكاملة من العطور شخصياً.",
        },
        {
          q: "هل يمكنني إلغاء أو تعديل طلبي بعد إتمامه؟",
          a: "نعم، يمكنك إلغاء طلبك أو تعديله مجاناً خلال ساعة واحدة من تقديمه قبل انطلاق مندوب التوصيل من سوق الوكرة. يرجى التواصل مع فريق الدعم على الرقم +974 6609 7444.",
        },
      ]
    : [
        {
          q: "How fast is delivery across Doha and Qatar?",
          a: "Orders placed within Doha, Al Wakrah, and Lusail are dispatched with our dedicated express couriers and delivered within 2 hours. Deliveries to other municipalities in Qatar are delivered within 24 hours.",
        },
        {
          q: "What is the Free Shipping threshold?",
          a: "All orders totaling QAR 900 or more qualify for 100% complimentary express shipping across Qatar. For orders under QAR 900, standard delivery is QAR 30.",
        },
        {
          q: "Can I pay using Cash on Delivery (COD)?",
          a: "Yes! Cash on Delivery is gladly accepted across Qatar. You can pay with cash or card directly to the courier upon receiving your perfume at your doorstep.",
        },
        {
          q: "Are Ramillette fragrances authentic and long-lasting?",
          a: "Absolutely. All our perfumes are formulated in Extrait de Parfum and Eau de Parfum concentrations using premium Arabian and European oils, delivering 12+ hours of verifiable longevity and radiating sillage.",
        },
        {
          q: "Can I visit your physical boutique in Qatar?",
          a: "Yes! Our flagship boutique is located in Souq Al Wakra Heritage Village (Building 45), Doha, Qatar. You are warmly welcome to sample our entire fragrance library in person.",
        },
        {
          q: "Can I cancel or modify an order after placing it?",
          a: "Yes, you can cancel or modify your order free of charge within 1 hour of placement before our courier departs from Souq Al Wakra. Please contact our support team at +974 6609 7444.",
        },
      ];

  return (
    <div className="bg-[#ffffff] min-h-screen py-12" dir={isAr ? "rtl" : "ltr"}>
      <div className="ramillette-container max-w-3xl">
        {/* Breadcrumb */}
        <nav className="text-xs text-neutral-500 mb-8 flex items-center gap-2">
          <Link href={homeHref} className="hover:text-[#b6713e]">
            {isAr ? "الرئيسية" : "Home"}
          </Link>
          <span>/</span>
          <span className="text-[#1c1c1c] font-semibold">
            {isAr ? "الأسئلة الشائعة" : "FAQ"}
          </span>
        </nav>

        <div className="text-center space-y-3 mb-12">
          <span className="text-xs font-bold uppercase tracking-widest text-[#b6713e]">
            {isAr ? "مركز المساعدة" : "Help Center"}
          </span>
          <h1 className="text-3xl sm:text-4xl font-extrabold text-[#1c1c1c]">
            {isAr ? "الأسئلة الشائعة" : "Frequently Asked Questions"}
          </h1>
          <p className="text-xs sm:text-sm text-neutral-500 max-w-md mx-auto">
            {isAr
              ? "كل ما تحتاج معرفته حول التوصيل، وخيارات الدفع، وحرفيتنا في صناعة العطور"
              : "Everything you need to know about deliveries, payment options, and our fragrance craftsmanship."}
          </p>
        </div>

        {/* FAQ Accordion Items */}
        <div className="space-y-4">
          {faqs.map((faq, i) => (
            <div
              key={i}
              className="p-6 rounded-[8px] bg-[#fbf9f5] border border-[#e5e5e5] space-y-2 hover:border-[#b6713e] transition-colors"
            >
              <h3 className="text-sm sm:text-base font-bold text-[#1c1c1c] flex items-start gap-2.5">
                <HelpCircle size={18} className="text-[#b6713e] shrink-0 mt-0.5" />
                <span>{faq.q}</span>
              </h3>
              <p className="text-xs sm:text-sm text-neutral-600 ps-7 leading-relaxed">
                {faq.a}
              </p>
            </div>
          ))}
        </div>

        {/* Bottom CTA */}
        <div className="mt-12 p-6 rounded-[8px] bg-[#faedcd]/40 border border-[#ecdec1] text-center space-y-3">
          <h3 className="text-sm font-bold text-[#1c1c1c]">
            {isAr
              ? "هل لا تزال لديكم استفسارات حول أحد العطور أو خدمة التوصيل؟"
              : "Still have questions about a fragrance or delivery?"}
          </h3>
          <p className="text-xs text-neutral-600">
            {isAr
              ? "فريق خدمة العملاء لدينا في سوق الوكرة متاح يومياً للتواصل معكم عبر واتساب أو الهاتف"
              : "Our concierge team in Souq Al Wakra is available daily via WhatsApp or phone."}
          </p>
          <Link
            href={`${prefix}/pages/contact`}
            className="btn-primary h-9 px-5 text-xs font-semibold inline-flex items-center gap-1.5"
          >
            <span>{isAr ? "تواصل مع فريق الدعم" : "Contact Support"}</span>
            <ChevronRight size={14} className={isAr ? "rotate-180" : ""} />
          </Link>
        </div>
      </div>
    </div>
  );
}
