"use client";

import React from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Sparkles, Award, ShieldCheck, Heart } from "lucide-react";
import { useLanguageStore } from "@/lib/store/useLanguageStore";

interface AboutUsContentProps {
  isArabic?: boolean;
}

export function AboutUsContent({ isArabic: isArabicProp }: AboutUsContentProps) {
  const pathname = usePathname();
  const { language } = useLanguageStore();
  const isAr =
    isArabicProp !== undefined
      ? isArabicProp
      : Boolean(pathname?.startsWith("/ar") || language === "ar");

  const homeHref = isAr ? "/ar" : "/";

  return (
    <div className="bg-[#ffffff] min-h-screen py-12" dir={isAr ? "rtl" : "ltr"}>
      <div className="ramillette-container max-w-4xl">
        {/* Breadcrumb */}
        <nav className="text-xs text-neutral-500 mb-8 flex items-center gap-2">
          <Link href={homeHref} className="hover:text-[#b6713e]">
            {isAr ? "الرئيسية" : "Home"}
          </Link>
          <span>/</span>
          <span className="text-[#1c1c1c] font-semibold">
            {isAr ? "من نحن" : "About Us"}
          </span>
        </nav>

        {/* Header Banner */}
        <div className="text-center space-y-4 mb-14">
          <span className="text-xs font-bold uppercase tracking-widest text-[#b6713e]">
            {isAr ? "قصتنا وتراثنا" : "Our Story & Heritage"}
          </span>
          <h1 className="text-3xl sm:text-5xl font-extrabold text-[#1c1c1c] tracking-tight">
            {isAr ? "ما يميّز عطور Ramillette" : "The Ramillette Fragrance Difference"}
          </h1>
          <p className="text-sm sm:text-base text-neutral-600 max-w-2xl mx-auto leading-relaxed">
            {isAr
              ? "دار عطور إقليمية راقية تمزج بين العود والعنبر والمسك التقليدية في الشرق الأوسط وفن صناعة العطور الأوروبية المعاصرة."
              : "An upscale regional fragrance house blending traditional Middle Eastern oud, amber, and musk with contemporary European perfumery."}
          </p>
        </div>

        {/* Story Section */}
        <div className="prose prose-neutral max-w-none space-y-8 text-sm sm:text-base text-neutral-700 leading-relaxed">
          <div className="p-8 rounded-[8px] bg-[#fbf9f5] border border-[#ecdec1]">
            <h2 className="text-xl font-bold text-[#1c1c1c] mb-3 flex items-center gap-2">
              <Sparkles size={20} className="text-[#b6713e]" />
              <span>
                {isAr
                  ? "من قلب سوق الوكرة في قطر"
                  : "Rooted in Souq Al Wakra, Qatar"}
              </span>
            </h2>
            <p>
              {isAr ? (
                <>
                  تأسست Ramillette انطلاقا من التراث البحري العريق لسوق الوكرة، لتقدم لذواقي العطور في قطر عطورا عالية التركيز تجمع بين التراث العربي الخالد والأناقة الأوروبية. ومن بوتيكنا المطل على الخليج العربي، نصوغ تركيبة كل عطر بنسب استثنائية من الزيوت العطرية، لضمان فوحان وثبات يدومان لأكثر من 12 ساعة
                </>
              ) : (
                <>
                  Born in the historic maritime heritage of <strong>Souq Al Wakra</strong>,
                  Ramillette was established to provide Qatar&apos;s fragrance connoisseurs
                  with high-concentration perfumes that bridge timeless Arabian heritage
                  and European elegance. From our boutique overlooking the Arabian Gulf,
                  we formulate each scent with exceptional perfume oil ratios,
                  guaranteeing 12+ hours of sillage and longevity.
                </>
              )}
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-6 my-8">
            <div className="p-6 rounded-[8px] border border-[#e5e5e5] text-center space-y-2">
              <div className="w-12 h-12 rounded-full bg-[#faedcd] text-[#b6713e] flex items-center justify-center mx-auto">
                <Award size={22} />
              </div>
              <h3 className="text-sm font-bold text-[#1c1c1c]">
                {isAr ? "تركيز العطر" : "Parfum Concentration"}
              </h3>
              <p className="text-xs text-neutral-500">
                {isAr
                  ? "صيغ بتركيز إكستريت عال، ليمنحك فوحانا قويا يدوم طوال النهار والمساء"
                  : "Formulated at high extrait concentration for intense projection that lasts throughout the day and evening."}
              </p>
            </div>

            <div className="p-6 rounded-[8px] border border-[#e5e5e5] text-center space-y-2">
              <div className="w-12 h-12 rounded-full bg-[#faedcd] text-[#b6713e] flex items-center justify-center mx-auto">
                <ShieldCheck size={22} />
              </div>
              <h3 className="text-sm font-bold text-[#1c1c1c]">
                {isAr ? "زيوت عطرية أصلية" : "Authentic Oils"}
              </h3>
              <p className="text-xs text-neutral-500">
                {isAr
                  ? "عود كمبودي وعود آسام ملكي من مصادر أخلاقية، ولابدانوم إسباني، وخلاصات نباتية فرنسية فاخرة"
                  : "Ethically sourced Cambodian and royal Assam oud, Spanish labdanum, and premium French botanical essences."}
              </p>
            </div>

            <div className="p-6 rounded-[8px] border border-[#e5e5e5] text-center space-y-2">
              <div className="w-12 h-12 rounded-full bg-[#faedcd] text-[#b6713e] flex items-center justify-center mx-auto">
                <Heart size={22} />
              </div>
              <h3 className="text-sm font-bold text-[#1c1c1c]">
                {isAr ? "توصيل خلال ساعتين في الدوحة" : "2-Hour Doha Delivery"}
              </h3>
              <p className="text-xs text-neutral-500">
                {isAr
                  ? "توصيل سريع عبر مندوب خاص مباشرة إلى فيلتك أو مكتبك في الدوحة والوكرة ولوسيل"
                  : "Express courier delivery directly to your villa or office across Doha, Al Wakrah, and Lusail."}
              </p>
            </div>
          </div>

          <div className="space-y-4">
            <h2 className="text-xl font-bold text-[#1c1c1c]">
              {isAr ? "عطرنا الأيقوني: عنبر كود" : "Our Flagship: Amber Code"}
            </h2>
            <p>
              {isAr
                ? "يمثل عطر عنبر كود قمة الإتقان الحرفي لدار Ramillette. صمم خصيصا لأجواء قطر الدافئة، حيث يمزج بتناغم بين البرغموت الإيطالي المنعش والفلفل الوردي، وبين العنبر الكثيف وخشب العود المعتق وفانيليا بوربون. وقد أصبح من أشهر العطور المميزة وأكثرها حضورا في الدوحة"
                : "Amber Code represents the pinnacle of Ramillette’s artisanal mastery. Designed specifically for the warm Qatar climate, it harmonizes crisp Italian bergamot and pink pepper with intense ambergris, aged agarwood, and Bourbon vanilla. It has become one of Doha’s most recognizable signature scents."}
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}
