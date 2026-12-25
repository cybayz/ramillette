import { NextResponse } from "next/server";
import prisma from "@/lib/db/prisma";
import { getCountryConfig, isValidCountry, CountryCode } from "@/lib/country/config";
import {
  calculateDeliveryShipping,
  resolveNearestStoreDistance,
} from "@/lib/shipping/distanceDelivery";

export async function POST(request: Request) {
  try {
    const body = await request.json();
    const {
      countryCode = "QA",
      subtotal = 0,
      isPickup = false,
      customerLat,
      customerLng,
    } = body;

    const targetCode: CountryCode = isValidCountry(countryCode) ? countryCode : "QA";
    const fallbackConfig = getCountryConfig(targetCode);
    const dbCountry = await prisma.country.findUnique({
      where: { code: targetCode },
    });

    const countryShipping = {
      standardShippingFee: dbCountry
        ? Number(dbCountry.standardShippingFee)
        : fallbackConfig.standardShippingFee,
      freeShippingThreshold: dbCountry
        ? Number(dbCountry.freeShippingThreshold)
        : fallbackConfig.freeShippingThreshold,
      distanceDeliveryEnabled: dbCountry?.distanceDeliveryEnabled ?? false,
      freeDeliveryRadiusKm: dbCountry ? Number(dbCountry.freeDeliveryRadiusKm) : 10,
      outsideRadiusFreeThreshold: dbCountry
        ? Number(dbCountry.outsideRadiusFreeThreshold)
        : 200,
      outsideRadiusShippingFee:
        dbCountry?.outsideRadiusShippingFee !== null &&
        dbCountry?.outsideRadiusShippingFee !== undefined
          ? Number(dbCountry.outsideRadiusShippingFee)
          : null,
      distanceDeliverySlabs: dbCountry?.distanceDeliverySlabs ?? null,
    };

    let distanceResolution: Awaited<ReturnType<typeof resolveNearestStoreDistance>> | null =
      null;

    if (
      !isPickup &&
      countryShipping.distanceDeliveryEnabled &&
      typeof customerLat === "number" &&
      typeof customerLng === "number" &&
      Number.isFinite(customerLat) &&
      Number.isFinite(customerLng)
    ) {
      distanceResolution = await resolveNearestStoreDistance({
        countryCode: targetCode,
        customerLat,
        customerLng,
      });
    }

    const calculated = calculateDeliveryShipping({
      isPickup: Boolean(isPickup),
      subtotal: Math.max(0, Number(subtotal) || 0),
      distanceKm: distanceResolution?.distanceKm ?? null,
      countryConfig: countryShipping,
    });

    return NextResponse.json({
      success: true,
      ...calculated,
      nearestStoreId: distanceResolution?.nearestStoreId ?? null,
      nearestStoreName: distanceResolution?.nearestStoreName ?? null,
      distanceSource: distanceResolution?.distanceSource ?? null,
      distanceError: distanceResolution?.error ?? null,
    });
  } catch (error: any) {
    console.error("Shipping calculation error:", error);
    return NextResponse.json(
      { error: error?.message || "Failed to calculate delivery fee" },
      { status: 500 }
    );
  }
}
