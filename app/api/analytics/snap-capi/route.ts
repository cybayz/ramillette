import { NextRequest, NextResponse } from "next/server";
import { sendSnapCapiEvent } from "@/lib/analytics/snap-capi";

export async function POST(request: NextRequest) {
  try {
    const body = await request.json().catch(() => ({}));

    const {
      eventName,
      eventId,
      eventTime,
      eventSourceUrl,
      customData = {},
      userData = {},
    } = body;

    if (!eventName) {
      return NextResponse.json(
        { error: "Missing required field: eventName" },
        { status: 400 }
      );
    }

    // Extract headers for Snapchat Event Quality and Match Rates
    const forwardedFor = request.headers.get("x-forwarded-for");
    const realIp = request.headers.get("x-real-ip");
    const clientIp =
      userData.clientIp ||
      (forwardedFor ? forwardedFor.split(",")[0].trim() : realIp || "127.0.0.1");

    const userAgent =
      userData.userAgent || request.headers.get("user-agent") || undefined;

    // Extract Snapchat cookies (_scid for scCookie1, and click IDs)
    const scCookie1 =
      userData.scCookie1 || request.cookies.get("_scid")?.value || null;

    const scClickId =
      userData.scClickId ||
      request.cookies.get("sc_click_id")?.value ||
      request.cookies.get("ScCid")?.value ||
      request.cookies.get("sccid")?.value ||
      null;

    const result = await sendSnapCapiEvent({
      eventName,
      eventId,
      eventTime,
      eventSourceUrl,
      userData: {
        ...userData,
        clientIp,
        userAgent,
        scCookie1,
        scClickId,
      },
      customData,
    });

    return NextResponse.json(result);
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : String(err);
    console.error("[Snap CAPI Route] Execution error:", err);
    return NextResponse.json(
      { error: "Failed to dispatch Snapchat Conversions API event", details: message },
      { status: 500 }
    );
  }
}
