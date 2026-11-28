import { NextRequest, NextResponse } from "next/server";
import { sendMetaCapiEvent } from "@/lib/analytics/meta-capi";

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

    // Extract headers for Meta Event Quality matching
    const forwardedFor = request.headers.get("x-forwarded-for");
    const realIp = request.headers.get("x-real-ip");
    const clientIp =
      userData.clientIp ||
      (forwardedFor ? forwardedFor.split(",")[0].trim() : realIp || "127.0.0.1");

    const userAgent =
      userData.userAgent || request.headers.get("user-agent") || undefined;

    // Extract Meta cookies (_fbp, _fbc)
    const fbp = userData.fbp || request.cookies.get("_fbp")?.value || null;
    const fbc = userData.fbc || request.cookies.get("_fbc")?.value || null;

    const result = await sendMetaCapiEvent({
      eventName,
      eventId,
      eventTime,
      eventSourceUrl,
      userData: {
        ...userData,
        clientIp,
        userAgent,
        fbp,
        fbc,
      },
      customData,
    });

    return NextResponse.json(result);
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : String(err);
    console.error("[Meta CAPI Route] Execution error:", err);
    return NextResponse.json(
      { error: "Failed to dispatch Conversions API event", details: message },
      { status: 500 }
    );
  }
}
