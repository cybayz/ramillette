import { NextResponse } from "next/server";
import { getGoogleMapsConfig } from "@/lib/shipping/distanceDelivery";

export const revalidate = 0;

export async function GET() {
  try {
    const config = await getGoogleMapsConfig();
    return NextResponse.json({
      enabled: config.enabled && Boolean(config.browserKey),
      browserKey: config.enabled ? config.browserKey : "",
    });
  } catch (error) {
    console.error("Failed to load Google Maps config:", error);
    return NextResponse.json({ enabled: false, browserKey: "" });
  }
}
