import { NextResponse } from "next/server";
import prisma from "@/lib/db/prisma";
import { getSession, isAdminRole } from "@/lib/auth/session";
import { COUNTRIES, CountryCode } from "@/lib/country/config";
import { parseDistanceSlabs } from "@/lib/shipping/distanceDelivery";

export async function GET() {
  try {
    const session = await getSession();
    if (!session || !isAdminRole(session.role)) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 403 });
    }

    const countries = await prisma.country.findMany({
      orderBy: [{ sortOrder: "asc" }, { code: "asc" }],
    });

    const formatted = countries.map((c) => ({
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
      giftWrapFee: Number(c.giftWrapFee ?? 25),
      allowGiftWrap: c.allowGiftWrap ?? true,
      giftWrapOptions: c.giftWrapOptions
        ? JSON.parse(c.giftWrapOptions)
        : (COUNTRIES[c.code as CountryCode]?.giftWrapOptions || []),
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
      paymentMethods: c.paymentMethods ? JSON.parse(c.paymentMethods) : ["COD", "ONLINE"],
      loyaltyEnabled: c.loyaltyEnabled,
      loyaltyEarnType: c.loyaltyEarnType,
      loyaltyEarnValue: Number(c.loyaltyEarnValue),
      loyaltyPointValue: Number(c.loyaltyPointValue),
      loyaltyMinRedeemPoints: c.loyaltyMinRedeemPoints,
      active: c.active,
      sortOrder: c.sortOrder,
      createdAt: c.createdAt,
      updatedAt: c.updatedAt,
    }));

    return NextResponse.json({ success: true, countries: formatted });
  } catch (error) {
    console.error("Admin fetch countries error:", error);
    return NextResponse.json(
      { error: "Failed to fetch countries" },
      { status: 500 }
    );
  }
}

export async function POST(request: Request) {
  try {
    const session = await getSession();
    if (!session || !isAdminRole(session.role)) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 403 });
    }

    const body = await request.json();
    const {
      code,
      name,
      nameAr,
      flag,
      currency,
      currencyAr,
      currencySymbol,
      currencyDecimals = 2,
      exchangeRate = 1.0,
      phonePrefix,
      standardShippingFee = 30,
      freeShippingThreshold = 900,
      distanceDeliveryEnabled = false,
      freeDeliveryRadiusKm = 10,
      outsideRadiusFreeThreshold = 200,
      outsideRadiusShippingFee = null,
      distanceDeliverySlabs = [],
      giftWrapFee = 25,
      allowGiftWrap = true,
      giftWrapOptions,
      taxRate = 0,
      taxName = "VAT",
      taxIncludedInPrice = false,
      defaultCity,
      cities = [],
      boutiqueName,
      boutiqueLocation,
      boutiqueLocationAr,
      deliveryNotice,
      deliveryNoticeAr,
      phone,
      supportEmail,
      orderEmail,
      paymentMethods = ["COD", "ONLINE"],
      loyaltyEnabled = true,
      loyaltyEarnType = "SPEND_RATIO",
      loyaltyEarnValue = 100,
      loyaltyPointValue = 0.10,
      loyaltyMinRedeemPoints = 10,
      active = true,
      sortOrder = 10,
    } = body;

    const upperCode = code?.trim().toUpperCase();
    if (!upperCode || upperCode.length !== 2) {
      return NextResponse.json(
        { error: "A valid 2-letter country code is required (e.g. SA, KW, OM)." },
        { status: 400 }
      );
    }

    if (!name?.trim() || !currency?.trim() || !flag?.trim() || !phonePrefix?.trim()) {
      return NextResponse.json(
        { error: "Name, currency, flag, and phone prefix are required." },
        { status: 400 }
      );
    }

    // Check duplicate
    const existing = await prisma.country.findUnique({
      where: { code: upperCode },
    });

    if (existing) {
      return NextResponse.json(
        { error: `Country with code ${upperCode} already exists.` },
        { status: 409 }
      );
    }

    const created = await prisma.country.create({
      data: {
        code: upperCode,
        name: name.trim(),
        nameAr: nameAr?.trim() || null,
        flag: flag.trim(),
        currency: currency.trim().toUpperCase(),
        currencyAr: currencyAr?.trim() || null,
        currencySymbol: currencySymbol?.trim() || currency.trim().toUpperCase(),
        currencyDecimals: Number(currencyDecimals) || 2,
        exchangeRate: Number(exchangeRate) || 1.0,
        phonePrefix: phonePrefix.trim(),
        standardShippingFee: Number(standardShippingFee) || 0,
        freeShippingThreshold: Number(freeShippingThreshold) || 900,
        distanceDeliveryEnabled: Boolean(distanceDeliveryEnabled),
        freeDeliveryRadiusKm: Number(freeDeliveryRadiusKm) || 10,
        outsideRadiusFreeThreshold: Number(outsideRadiusFreeThreshold) || 200,
        outsideRadiusShippingFee:
          outsideRadiusShippingFee !== null &&
          outsideRadiusShippingFee !== undefined &&
          outsideRadiusShippingFee !== ""
            ? Number(outsideRadiusShippingFee)
            : null,
        distanceDeliverySlabs: JSON.stringify(parseDistanceSlabs(distanceDeliverySlabs)),
        giftWrapFee: Number(giftWrapFee) || 25,
        allowGiftWrap: Boolean(allowGiftWrap),
        giftWrapOptions: giftWrapOptions ? JSON.stringify(giftWrapOptions) : null,
        taxRate: Number(taxRate) || 0,
        taxName: taxName?.trim() || "VAT",
        taxIncludedInPrice: Boolean(taxIncludedInPrice),
        defaultCity: defaultCity?.trim() || (cities[0] ? cities[0] : "Capital City"),
        cities: JSON.stringify(Array.isArray(cities) ? cities : [defaultCity || "Capital City"]),
        boutiqueName: boutiqueName?.trim() || null,
        boutiqueLocation: boutiqueLocation?.trim() || null,
        boutiqueLocationAr: boutiqueLocationAr?.trim() || null,
        deliveryNotice: deliveryNotice?.trim() || `Express Delivery on orders over ${currency} ${freeShippingThreshold}`,
        deliveryNoticeAr: deliveryNoticeAr?.trim() || null,
        phone: phone?.trim() || null,
        supportEmail: supportEmail?.trim() || null,
        paymentMethods: JSON.stringify(paymentMethods),
        loyaltyEnabled: Boolean(loyaltyEnabled),
        loyaltyEarnType: loyaltyEarnType?.trim() || "SPEND_RATIO",
        loyaltyEarnValue: Number(loyaltyEarnValue) || 100,
        loyaltyPointValue: Number(loyaltyPointValue) || 0.10,
        loyaltyMinRedeemPoints: Number(loyaltyMinRedeemPoints) || 10,
        active: Boolean(active),
        sortOrder: Number(sortOrder) || 10,
      },
    });

    // Auto-create ProductCountry records for all existing products so the new region has default prices
    const products = await prisma.product.findMany({ select: { id: true, basePrice: true, stock: true } });
    const rate = Number(exchangeRate) || 1.0;
    const decimals = Number(currencyDecimals) || 2;

    for (const p of products) {
      const baseNum = Number(p.basePrice);
      const convertedPrice = decimals === 3
        ? Number((baseNum * rate).toFixed(3))
        : Math.round(baseNum * rate);

      await prisma.productCountry.create({
        data: {
          productId: p.id,
          country: upperCode,
          price: convertedPrice,
          compareAtPrice: null,
          stock: Math.round(p.stock * 0.4),
          active: true,
        },
      }).catch(() => {}); // ignore duplicates
    }

    return NextResponse.json({ success: true, country: created });
  } catch (error) {
    console.error("Admin create country error:", error);
    return NextResponse.json(
      { error: "Failed to create country" },
      { status: 500 }
    );
  }
}
