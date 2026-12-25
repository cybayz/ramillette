import React from "react";
import prisma from "@/lib/db/prisma";
import { StoreSettingsView } from "@/components/admin/StoreSettingsView";
import { AdminCountry } from "@/components/admin/CountryManager";
import { parseDistanceSlabs } from "@/lib/shipping/distanceDelivery";

export const revalidate = 0;

export default async function AdminSettingsPage() {
  const [dbCountries, siteSettingsRaw, scheduledCount, sentCount, failedCount] = await Promise.all([
    prisma.country.findMany({
      orderBy: [{ sortOrder: "asc" }, { code: "asc" }],
    }),
    prisma.siteSetting.findMany(),
    prisma.order.count({ where: { reviewWhatsappStatus: "SCHEDULED" } }).catch(() => 0),
    prisma.order.count({ where: { reviewWhatsappStatus: "SENT" } }).catch(() => 0),
    prisma.order.count({ where: { reviewWhatsappStatus: "FAILED" } }).catch(() => 0),
  ]);

  const settings: Record<string, string> = {};
  for (const s of siteSettingsRaw) {
    settings[s.key] = s.value;
  }

  const countries: AdminCountry[] = dbCountries.map((c) => ({
    code: c.code,
    name: c.name,
    nameAr: c.nameAr || "",
    flag: c.flag,
    currency: c.currency,
    currencyAr: c.currencyAr || "",
    currencySymbol: c.currencySymbol || c.currency,
    currencyDecimals: c.currencyDecimals,
    exchangeRate: Number(c.exchangeRate),
    phonePrefix: c.phonePrefix,
    standardShippingFee: Number(c.standardShippingFee),
    freeShippingThreshold: Number(c.freeShippingThreshold),
    distanceDeliveryEnabled: Boolean(c.distanceDeliveryEnabled),
    freeDeliveryRadiusKm: Number(c.freeDeliveryRadiusKm ?? 10),
    outsideRadiusFreeThreshold: Number(c.outsideRadiusFreeThreshold ?? 200),
    outsideRadiusShippingFee:
      c.outsideRadiusShippingFee !== null && c.outsideRadiusShippingFee !== undefined
        ? Number(c.outsideRadiusShippingFee)
        : null,
    distanceDeliverySlabs: parseDistanceSlabs(c.distanceDeliverySlabs),
    taxRate: Number(c.taxRate),
    taxName: c.taxName,
    taxIncludedInPrice: c.taxIncludedInPrice,
    defaultCity: c.defaultCity,
    cities: c.cities ? JSON.parse(c.cities) : [],
    boutiqueName: c.boutiqueName || "",
    boutiqueLocation: c.boutiqueLocation || "",
    boutiqueLocationAr: c.boutiqueLocationAr || "",
    deliveryNotice: c.deliveryNotice || "",
    deliveryNoticeAr: c.deliveryNoticeAr || "",
    phone: c.phone || "",
    supportEmail: c.supportEmail || "",
    orderEmail: c.orderEmail || "",
    paymentMethods: c.paymentMethods ? JSON.parse(c.paymentMethods) : ["COD", "ONLINE"],
    loyaltyEnabled: c.loyaltyEnabled,
    loyaltyEarnType: c.loyaltyEarnType,
    loyaltyEarnValue: Number(c.loyaltyEarnValue),
    loyaltyPointValue: Number(c.loyaltyPointValue),
    loyaltyMinRedeemPoints: c.loyaltyMinRedeemPoints,
    active: c.active,
    sortOrder: c.sortOrder,
  }));

  return (
    <StoreSettingsView
      countries={countries}
      settings={settings}
      whatsappStats={{
        scheduled: scheduledCount,
        sent: sentCount,
        failed: failedCount,
      }}
    />
  );
}
