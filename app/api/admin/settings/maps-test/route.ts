import { NextResponse } from "next/server";
import { getSession, isAdminRole } from "@/lib/auth/session";
import { getGoogleMapsConfig } from "@/lib/shipping/distanceDelivery";

export async function POST(request: Request) {
  try {
    const session = await getSession();
    if (!session || !isAdminRole(session.role)) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 403 });
    }

    const body = await request.json().catch(() => ({}));
    const savedConfig = await getGoogleMapsConfig();
    const apiKey =
      String(body.serverKey || "").trim() ||
      savedConfig.serverKey ||
      String(body.browserKey || "").trim() ||
      savedConfig.browserKey;

    if (!apiKey) {
      return NextResponse.json(
        { success: false, error: "Please enter a Google Maps Server API Key first." },
        { status: 400 }
      );
    }

    // Test Routes API (`computeRouteMatrix`) between two sample Doha/Al Wakrah points
    const res = await fetch(
      "https://routes.googleapis.com/distanceMatrix/v2:computeRouteMatrix",
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "X-Goog-Api-Key": apiKey,
          "X-Goog-FieldMask": "originIndex,destinationIndex,distanceMeters,duration,condition",
        },
        body: JSON.stringify({
          origins: [
            { waypoint: { location: { latLng: { latitude: 25.1715, longitude: 51.6034 } } } }, // Souq Al Wakra
          ],
          destinations: [
            { waypoint: { location: { latLng: { latitude: 25.2854, longitude: 51.531 } } } }, // Doha Corniche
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
      const msg =
        parsed?.error?.message ||
        (Array.isArray(parsed) && parsed[0]?.error?.message) ||
        `Google Routes API returned HTTP ${res.status}`;
      return NextResponse.json(
        {
          success: false,
          error: `${msg}. Check that Routes API is enabled, billing is attached, and the key is not blocked by HTTP referrer restrictions on the server.`,
        },
        { status: 400 }
      );
    }

    const first = Array.isArray(parsed) ? parsed[0] : null;
    if (!first || first.condition !== "ROUTE_EXISTS" || typeof first.distanceMeters !== "number") {
      return NextResponse.json(
        {
          success: false,
          error: "Routes API responded, but no route data was returned.",
        },
        { status: 400 }
      );
    }

    const km = (first.distanceMeters / 1000).toFixed(2);
    return NextResponse.json({
      success: true,
      message: `Google Routes API is working! Sample Souq Al Wakra → Doha Corniche route: ${km} km.`,
    });
  } catch (error: any) {
    return NextResponse.json(
      { success: false, error: error?.message || "Failed to test Google Maps API" },
      { status: 500 }
    );
  }
}
