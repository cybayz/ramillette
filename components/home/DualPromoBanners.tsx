"use client";

import React from "react";
import Link from "next/link";
import Image from "next/image";

export function DualPromoBanners() {
  return (
    <section className="py-6 md:py-10 bg-white">
      <div className="ramillette-container">
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4 md:gap-6">
          {/* Promo 1: Amber Code Spotlight */}
          <Link
            href="/product/amber-code"
            className="group relative block w-full aspect-video rounded-[20px] md:rounded-[24px] overflow-hidden shadow-sm hover:shadow-md transition-all duration-300"
          >
            <Image
              src="/banners/amber_code_desk.png"
              alt="Ramillette Amber Code Eau De Parfum"
              fill
              quality={70}
              sizes="(max-width: 768px) calc(100vw - 32px), 50vw"
              className="hidden md:block object-cover object-center transform group-hover:scale-[1.03] transition-transform duration-700 ease-out"
            />
            <Image
              src="/banners/amber_code_mob.png"
              alt="Ramillette Amber Code Eau De Parfum"
              fill
              quality={70}
              sizes="calc(100vw - 32px)"
              className="block md:hidden object-cover object-center transform group-hover:scale-[1.03] transition-transform duration-700 ease-out"
            />
            <div className="absolute inset-0 bg-black/5 group-hover:bg-transparent transition-colors duration-300 pointer-events-none" />
          </Link>

          {/* Promo 2: 10% OFF Promotion */}
          <Link
            href="/shop"
            className="group relative block w-full aspect-video rounded-[20px] md:rounded-[24px] overflow-hidden shadow-sm hover:shadow-md transition-all duration-300"
          >
            <Image
              src="/banners/promo_10off_desk.png"
              alt="Purchase For QAR 200+ Get 10% OFF"
              fill
              quality={70}
              sizes="(max-width: 768px) calc(100vw - 32px), 50vw"
              className="hidden md:block object-cover object-center transform group-hover:scale-[1.03] transition-transform duration-700 ease-out"
            />
            <Image
              src="/banners/promo_10off_mob.png"
              alt="Purchase For QAR 200+ Get 10% OFF"
              fill
              quality={70}
              sizes="calc(100vw - 32px)"
              className="block md:hidden object-cover object-center transform group-hover:scale-[1.03] transition-transform duration-700 ease-out"
            />
            <div className="absolute inset-0 bg-black/5 group-hover:bg-transparent transition-colors duration-300 pointer-events-none" />
          </Link>
        </div>
      </div>
    </section>
  );
}
