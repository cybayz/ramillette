import prisma from "@/lib/db/prisma";

export type ShippingRuleCode =
  | "PICKUP"
  | "STANDARD"
  | "STANDARD_FREE_THRESHOLD"
  | "DISTANCE_PENDING_LOCATION"
  | "DISTANCE_WITHIN_RADIUS"
  | "DISTANCE_OUTSIDE_FREE_THRESHOLD"
  | "DISTANCE_OUTSIDE_FEE";

export interface DistanceDeliverySlab {
  minKm: number;
  maxKm: number | null; // null = "and above" (e.g. Above 70 km)
  fee: number;
}

export interface CountryShippingSettings {
  standardShippingFee: number;
  freeShippingThreshold: number;
  distanceDeliveryEnabled?: boolean;
  freeDeliveryRadiusKm?: number;
  outsideRadiusFreeThreshold?: number;
  outsideRadiusShippingFee?: number | null;
  distanceDeliverySlabs?: DistanceDeliverySlab[] | string | null;
}

export interface CalculatedShippingResult {
  shippingFee: number;
  isFree: boolean;
  rule: ShippingRuleCode;
  distanceDeliveryEnabled: boolean;
  distanceKm: number | null;
  freeDeliveryRadiusKm: number;
  outsideRadiusFreeThreshold: number;
  outsideRadiusShippingFee: number;
  distanceDeliverySlabs: DistanceDeliverySlab[];
  matchedSlab: DistanceDeliverySlab | null;
  missingForFreeDelivery: number;
  qualifiesForFreeWithinRadius: boolean;
  qualifiesForFreeAboveThreshold: boolean;
}

export interface GoogleMapsRuntimeConfig {
  enabled: boolean;
  browserKey: string;
  serverKey: string;
}

export interface StoreDistanceResolution {
  found: boolean;
  distanceKm: number | null;
  durationMinutes: number | null;
  nearestStoreId: string | null;
  nearestStoreName: string | null;
  distanceSource: "GOOGLE_ROUTES" | "ESTIMATED_HAVERSINE" | "UNAVAILABLE";
  error?: string;
}

/**
 * Great-circle (straight-line) distance between two lat/lng coordinates in kilometers.
 */
export function calculateHaversineKm(
  lat1: number,
  lng1: number,
  lat2: number,
  lng2: number
): number {
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const R = 6371; // Earth radius in km
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(lat1)) *
      Math.cos(toRad(lat2)) *
      Math.sin(dLng / 2) *
      Math.sin(dLng / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return Math.round(R * c * 100) / 100;
}

/**
 * Load Google Maps API configuration from SiteSetting table with env var fallbacks.
 */
export async function getGoogleMapsConfig(): Promise<GoogleMapsRuntimeConfig> {
  const rows = await prisma.siteSetting.findMany({
    where: {
      key: {
        in: ["googleMapsEnabled", "googleMapsBrowserKey", "googleMapsServerKey"],
      },
    },
  });

  const map: Record<string, string> = {};
  for (const r of rows) {
    map[r.key] = r.value;
  }

  const browserKey =
    map.googleMapsBrowserKey?.trim() ||
    process.env.NEXT_PUBLIC_GOOGLE_MAPS_API_KEY?.trim() ||
    "";
  const serverKey =
    map.googleMapsServerKey?.trim() ||
    process.env.GOOGLE_MAPS_API_KEY?.trim() ||
    browserKey;

  const enabled =
    map.googleMapsEnabled !== undefined
      ? map.googleMapsEnabled === "true"
      : Boolean(browserKey || serverKey);

  return {
    enabled,
    browserKey,
    serverKey,
  };
}

/**
 * Parse Google duration string like "1234s" into rounded minutes.
 */
function parseGoogleDurationMinutes(duration?: string | null): number | null {
  if (!duration) return null;
  const match = duration.match(/^(\d+(?:\.\d+)?)s$/);
  if (!match) return null;
  return Math.max(1, Math.round(Number(match[1]) / 60));
}

/**
 * Calls Google Maps Routes API (`computeRouteMatrix`) from candidate stores to the customer coordinates.
 */
async function queryGoogleRoutesMatrix(
  stores: Array<{ id: string; name: string; latitude: number; longitude: number }>,
  customerLat: number,
  customerLng: number,
  apiKey: string
): Promise<{
  ok: boolean;
  storeId?: string;
  storeName?: string;
  distanceKm?: number;
  durationMinutes?: number | null;
  error?: string;
}> {
  try {
    const res = await fetch(
      "https://routes.googleapis.com/distanceMatrix/v2:computeRouteMatrix",
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "X-Goog-Api-Key": apiKey,
          "X-Goog-FieldMask":
            "originIndex,destinationIndex,distanceMeters,duration,status,condition",
        },
        body: JSON.stringify({
          origins: stores.map((s) => ({
            waypoint: {
              location: {
                latLng: {
                  latitude: s.latitude,
                  longitude: s.longitude,
                },
              },
            },
          })),
          destinations: [
            {
              waypoint: {
                location: {
                  latLng: {
                    latitude: customerLat,
                    longitude: customerLng,
                  },
                },
              },
            },
          ],
          travelMode: "DRIVE",
          routingPreference: "TRAFFIC_UNAWARE",
        }),
        cache: "no-store",
      }
    );

    const text = await res.text();
    let parsed: any = null;
    try {
      parsed = JSON.parse(text);
    } catch {
      parsed = null;
    }

    if (!res.ok) {
      const errMsg =
        parsed?.error?.message ||
        (Array.isArray(parsed) && parsed[0]?.error?.message) ||
        `Routes API HTTP ${res.status}`;
      return { ok: false, error: errMsg };
    }

    const elements: any[] = Array.isArray(parsed) ? parsed : [];
    let best: {
      storeId: string;
      storeName: string;
      distanceKm: number;
      durationMinutes: number | null;
    } | null = null;

    for (const el of elements) {
      if (
        el.condition === "ROUTE_EXISTS" &&
        typeof el.distanceMeters === "number" &&
        typeof el.originIndex === "number" &&
        stores[el.originIndex]
      ) {
        const km = Math.round((el.distanceMeters / 1000) * 100) / 100;
        const mins = parseGoogleDurationMinutes(el.duration);
        if (!best || km < best.distanceKm) {
          best = {
            storeId: stores[el.originIndex].id,
            storeName: stores[el.originIndex].name,
            distanceKm: km,
            durationMinutes: mins,
          };
        }
      }
    }

    if (!best) {
      return { ok: false, error: "No drivable route found between store and pin location." };
    }

    return {
      ok: true,
      ...best,
    };
  } catch (err: any) {
    return { ok: false, error: err?.message || "Failed to contact Google Routes API" };
  }
}

/**
 * Resolves driving distance (via Google Routes API, with Haversine fallback) from the nearest
 * active fulfillment store in `countryCode` to the customer's pinned coordinates.
 */
export async function resolveNearestStoreDistance(params: {
  countryCode: string;
  customerLat: number;
  customerLng: number;
}): Promise<StoreDistanceResolution> {
  const { countryCode, customerLat, customerLng } = params;

  if (
    typeof customerLat !== "number" ||
    typeof customerLng !== "number" ||
    !Number.isFinite(customerLat) ||
    !Number.isFinite(customerLng)
  ) {
    return {
      found: false,
      distanceKm: null,
      durationMinutes: null,
      nearestStoreId: null,
      nearestStoreName: null,
      distanceSource: "UNAVAILABLE",
      error: "Invalid customer coordinates.",
    };
  }

  const stores = await prisma.store.findMany({
    where: {
      countryCode: countryCode.toUpperCase(),
      active: true,
      deletedAt: null,
      isFulfillmentCenter: true,
      latitude: { not: null },
      longitude: { not: null },
    },
    select: {
      id: true,
      name: true,
      latitude: true,
      longitude: true,
    },
  });

  const validStores = stores.filter(
    (s): s is { id: string; name: string; latitude: number; longitude: number } =>
      typeof s.latitude === "number" &&
      typeof s.longitude === "number" &&
      Number.isFinite(s.latitude) &&
      Number.isFinite(s.longitude)
  );

  if (validStores.length === 0) {
    return {
      found: false,
      distanceKm: null,
      durationMinutes: null,
      nearestStoreId: null,
      nearestStoreName: null,
      distanceSource: "UNAVAILABLE",
      error: "No active stores in this country have GPS coordinates configured.",
    };
  }

  // Sort by straight-line distance first and take up to 10 closest stores for Routes API
  const withStraightLine = validStores
    .map((s) => ({
      ...s,
      straightKm: calculateHaversineKm(s.latitude, s.longitude, customerLat, customerLng),
    }))
    .sort((a, b) => a.straightKm - b.straightKm)
    .slice(0, 10);

  const mapsConfig = await getGoogleMapsConfig();
  if (mapsConfig.enabled && mapsConfig.serverKey) {
    const routeResult = await queryGoogleRoutesMatrix(
      withStraightLine,
      customerLat,
      customerLng,
      mapsConfig.serverKey
    );

    if (routeResult.ok && typeof routeResult.distanceKm === "number") {
      return {
        found: true,
        distanceKm: routeResult.distanceKm,
        durationMinutes: routeResult.durationMinutes ?? null,
        nearestStoreId: routeResult.storeId || null,
        nearestStoreName: routeResult.storeName || null,
        distanceSource: "GOOGLE_ROUTES",
      };
    }

    // Fall back to Haversine if Google Routes API temporarily fails (log warning for debugging)
    console.warn("[Google Routes API fallback to Haversine]:", routeResult.error);
  }

  const closest = withStraightLine[0];
  return {
    found: true,
    distanceKm: closest.straightKm,
    durationMinutes: null,
    nearestStoreId: closest.id,
    nearestStoreName: closest.name,
    distanceSource: "ESTIMATED_HAVERSINE",
  };
}

/**
 * Safely parses & sorts distance delivery slabs from JSON string or array.
 */
export function parseDistanceSlabs(raw: unknown): DistanceDeliverySlab[] {
  let list: any[] = [];
  if (typeof raw === "string") {
    const trimmed = raw.trim();
    if (!trimmed) return [];
    try {
      const parsed = JSON.parse(trimmed);
      if (Array.isArray(parsed)) list = parsed;
    } catch {
      return [];
    }
  } else if (Array.isArray(raw)) {
    list = raw;
  }

  return list
    .map((item) => {
      const minKm = Number(item?.minKm);
      const hasMax =
        item?.maxKm !== null && item?.maxKm !== undefined && item?.maxKm !== "";
      const maxKm = hasMax ? Number(item.maxKm) : null;
      const fee = Number(item?.fee);
      if (
        !Number.isFinite(minKm) ||
        minKm < 0 ||
        !Number.isFinite(fee) ||
        fee < 0 ||
        (maxKm !== null && (!Number.isFinite(maxKm) || maxKm <= minKm))
      ) {
        return null;
      }
      return {
        minKm: Math.round(minKm * 100) / 100,
        maxKm: maxKm !== null ? Math.round(maxKm * 100) / 100 : null,
        fee: Math.round(fee * 1000) / 1000,
      };
    })
    .filter((s): s is DistanceDeliverySlab => s !== null)
    .sort((a, b) => {
      if (a.minKm !== b.minKm) return a.minKm - b.minKm;
      return (a.maxKm ?? Infinity) - (b.maxKm ?? Infinity);
    });
}

/**
 * Matches a distance (km) against configured delivery slabs (sorted ascending).
 */
export function resolveDistanceSlabFee(
  distanceKm: number,
  slabs: DistanceDeliverySlab[],
  radiusKm: number,
  fallbackFee: number
): { fee: number; matchedSlab: DistanceDeliverySlab | null } {
  if (!slabs || slabs.length === 0) {
    return { fee: fallbackFee, matchedSlab: null };
  }

  // Exact match against continuous bounds:
  // - If minKm equals radiusKm (e.g. radius=50, slab=50..55), 50.0 is free and >50 matches slab.
  // - If minKm > radiusKm (e.g. 55..60 or 51..55), distance >= minKm (or fractional gap <= 1 km) matches.
  for (let i = 0; i < slabs.length; i++) {
    const slab = slabs[i];
    const meetsMin =
      slab.minKm <= radiusKm ? distanceKm > slab.minKm : distanceKm >= slab.minKm;
    const meetsMax = slab.maxKm === null || distanceKm <= slab.maxKm;
    if (meetsMin && meetsMax) {
      return { fee: slab.fee, matchedSlab: slab };
    }
  }

  // Handle decimal gaps (e.g. 50.4 km when user entered integer slabs 51-55, 56-60)
  for (let i = 0; i < slabs.length; i++) {
    const slab = slabs[i];
    const prevMax = i === 0 ? radiusKm : slabs[i - 1].maxKm;
    if (
      prevMax !== null &&
      slab.minKm - prevMax <= 1.05 &&
      distanceKm > prevMax &&
      (slab.maxKm === null || distanceKm <= slab.maxKm)
    ) {
      return { fee: slab.fee, matchedSlab: slab };
    }
  }

  return { fee: fallbackFee, matchedSlab: null };
}

/**
 * Computes delivery shipping fee & rule breakdown consistently across Cart, Checkout, and Server API.
 */
export function calculateDeliveryShipping(params: {
  isPickup: boolean;
  subtotal: number;
  distanceKm: number | null;
  countryConfig: CountryShippingSettings;
}): CalculatedShippingResult {
  const { isPickup, subtotal, distanceKm, countryConfig } = params;

  const standardFee = Math.max(0, Number(countryConfig.standardShippingFee) || 0);
  const freeThreshold = Math.max(0, Number(countryConfig.freeShippingThreshold) || 0);
  const distanceEnabled = Boolean(countryConfig.distanceDeliveryEnabled);
  const radiusKm = Math.max(0, Number(countryConfig.freeDeliveryRadiusKm ?? 10) || 0);
  const outsideFreeThreshold = Math.max(
    0,
    Number(countryConfig.outsideRadiusFreeThreshold ?? 200) || 0
  );
  const rawOutsideFee = countryConfig.outsideRadiusShippingFee;
  const outsideFee =
    rawOutsideFee !== undefined && rawOutsideFee !== null && Number(rawOutsideFee) > 0
      ? Number(rawOutsideFee)
      : standardFee;
  const slabs = parseDistanceSlabs(countryConfig.distanceDeliverySlabs);

  if (isPickup) {
    return {
      shippingFee: 0,
      isFree: true,
      rule: "PICKUP",
      distanceDeliveryEnabled: distanceEnabled,
      distanceKm,
      freeDeliveryRadiusKm: radiusKm,
      outsideRadiusFreeThreshold: outsideFreeThreshold,
      outsideRadiusShippingFee: outsideFee,
      distanceDeliverySlabs: slabs,
      matchedSlab: null,
      missingForFreeDelivery: 0,
      qualifiesForFreeWithinRadius: false,
      qualifiesForFreeAboveThreshold: false,
    };
  }

  // Standard Delivery mode (existing behavior)
  if (!distanceEnabled) {
    const isFree = standardFee <= 0 || (freeThreshold > 0 && subtotal >= freeThreshold);
    const missing = isFree ? 0 : Math.max(0, freeThreshold - subtotal);
    return {
      shippingFee: isFree ? 0 : standardFee,
      isFree,
      rule: isFree ? "STANDARD_FREE_THRESHOLD" : "STANDARD",
      distanceDeliveryEnabled: false,
      distanceKm: null,
      freeDeliveryRadiusKm: radiusKm,
      outsideRadiusFreeThreshold: outsideFreeThreshold,
      outsideRadiusShippingFee: outsideFee,
      distanceDeliverySlabs: slabs,
      matchedSlab: null,
      missingForFreeDelivery: missing,
      qualifiesForFreeWithinRadius: false,
      qualifiesForFreeAboveThreshold: isFree && freeThreshold > 0 && subtotal >= freeThreshold,
    };
  }

  // Distance-Based Delivery mode: Location pin not selected yet
  if (distanceKm === null || distanceKm === undefined || !Number.isFinite(distanceKm)) {
    const effectiveThreshold = outsideFreeThreshold > 0 ? outsideFreeThreshold : freeThreshold;
    const isFreeByOrder =
      (outsideFee <= 0 && slabs.length === 0) ||
      (effectiveThreshold > 0 && subtotal >= effectiveThreshold);
    return {
      shippingFee: isFreeByOrder ? 0 : outsideFee,
      isFree: isFreeByOrder,
      rule: "DISTANCE_PENDING_LOCATION",
      distanceDeliveryEnabled: true,
      distanceKm: null,
      freeDeliveryRadiusKm: radiusKm,
      outsideRadiusFreeThreshold: outsideFreeThreshold,
      outsideRadiusShippingFee: outsideFee,
      distanceDeliverySlabs: slabs,
      matchedSlab: null,
      missingForFreeDelivery: isFreeByOrder ? 0 : Math.max(0, effectiveThreshold - subtotal),
      qualifiesForFreeWithinRadius: false,
      qualifiesForFreeAboveThreshold: isFreeByOrder,
    };
  }

  // 1. Inside free delivery radius (up to X km, inclusive): Free delivery regardless of order value
  if (radiusKm > 0 && distanceKm <= radiusKm) {
    return {
      shippingFee: 0,
      isFree: true,
      rule: "DISTANCE_WITHIN_RADIUS",
      distanceDeliveryEnabled: true,
      distanceKm,
      freeDeliveryRadiusKm: radiusKm,
      outsideRadiusFreeThreshold: outsideFreeThreshold,
      outsideRadiusShippingFee: outsideFee,
      distanceDeliverySlabs: slabs,
      matchedSlab: null,
      missingForFreeDelivery: 0,
      qualifiesForFreeWithinRadius: true,
      qualifiesForFreeAboveThreshold: false,
    };
  }

  // 2. Outside free delivery radius (> X km): Free ONLY if subtotal >= outsideRadiusFreeThreshold
  if (outsideFreeThreshold > 0 && subtotal >= outsideFreeThreshold) {
    return {
      shippingFee: 0,
      isFree: true,
      rule: "DISTANCE_OUTSIDE_FREE_THRESHOLD",
      distanceDeliveryEnabled: true,
      distanceKm,
      freeDeliveryRadiusKm: radiusKm,
      outsideRadiusFreeThreshold: outsideFreeThreshold,
      outsideRadiusShippingFee: outsideFee,
      distanceDeliverySlabs: slabs,
      matchedSlab: null,
      missingForFreeDelivery: 0,
      qualifiesForFreeWithinRadius: false,
      qualifiesForFreeAboveThreshold: true,
    };
  }

  // 3. Outside radius and below minimum order value: apply matching distance slab (or fallback outsideFee)
  const { fee: slabFee, matchedSlab } = resolveDistanceSlabFee(
    distanceKm,
    slabs,
    radiusKm,
    outsideFee
  );
  const missing =
    outsideFreeThreshold > 0 ? Math.max(0, outsideFreeThreshold - subtotal) : 0;
  return {
    shippingFee: slabFee,
    isFree: slabFee <= 0,
    rule: "DISTANCE_OUTSIDE_FEE",
    distanceDeliveryEnabled: true,
    distanceKm,
    freeDeliveryRadiusKm: radiusKm,
    outsideRadiusFreeThreshold: outsideFreeThreshold,
    outsideRadiusShippingFee: outsideFee,
    distanceDeliverySlabs: slabs,
    matchedSlab,
    missingForFreeDelivery: missing,
    qualifiesForFreeWithinRadius: false,
    qualifiesForFreeAboveThreshold: false,
  };
}
