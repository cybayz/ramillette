import { NextResponse } from "next/server";
import { getSession, isAdminRole } from "@/lib/auth/session";
import { getCentralizedInventoryData } from "@/lib/inventory/centralInventory";

export async function GET(request: Request) {
  try {
    const session = await getSession();
    if (!session || !isAdminRole(session.role)) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 403 });
    }

    const { searchParams } = new URL(request.url);
    const data = await getCentralizedInventoryData({
      countryCode: searchParams.get("country"),
      storeId: searchParams.get("storeId"),
      search: searchParams.get("q"),
    });

    return NextResponse.json({
      success: true,
      ...data,
    });
  } catch (error) {
    console.error("Admin central inventory fetch error:", error);
    return NextResponse.json(
      { error: "Failed to load centralized inventory" },
      { status: 500 }
    );
  }
}
