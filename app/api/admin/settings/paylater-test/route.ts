import { NextResponse } from "next/server";
import { getSession, isAdminRole } from "@/lib/auth/session";
import { getPayLaterAccessToken, getPayLaterConfig } from "@/lib/services/paylater";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  try {
    const session = await getSession();
    if (!session || !isAdminRole(session.role)) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 403 });
    }

    const config = await getPayLaterConfig();
    const token = await getPayLaterAccessToken();

    const isProd = config.environment === "production";
    const isSandboxOutletInProd =
      isProd && (!config.outletId || config.outletId.trim() === "1000000061" || config.outletId.trim() === "1683");

    return NextResponse.json({
      success: !isSandboxOutletInProd,
      environment: config.environment,
      clientId: config.clientId,
      outletId: config.outletId,
      message: isSandboxOutletInProd
        ? `OAuth2 Bearer token succeeded for ${config.clientId}, BUT Outlet ID (${config.outletId || "empty"}) is invalid for Production (1000000061 is Sandbox and 1683 is Merchant ID).`
        : `Successfully authenticated with PayLater ${config.environment.toUpperCase()} OAuth2 server! Bearer token acquired.`,
      error: isSandboxOutletInProd
        ? `OAuth token succeeded, but Production Outlet ID is still "${config.outletId || "empty"}" (Sandbox/Merchant ID). Enter your live Outlet ID from PayLater.`
        : undefined,
      tokenPreview: `${token.slice(0, 15)}...${token.slice(-10)}`,
    }, { status: isSandboxOutletInProd ? 400 : 200 });
  } catch (error: any) {
    console.error("[PayLater Test] Auth error:", error);
    return NextResponse.json(
      {
        success: false,
        error: error.message || "Failed to authenticate with PayLater API",
      },
      { status: 400 }
    );
  }
}
