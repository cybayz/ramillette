import { NextResponse } from "next/server";
import { getErpUser, canManageInventory } from "@/lib/erp/context";
import { getCentralizedInventoryData } from "@/lib/inventory/centralInventory";

export async function GET(request: Request) {
  try {
    const user = await getErpUser();
    if (!user || !canManageInventory(user)) {
      return NextResponse.json(
        { error: "Unauthorized: Inventory view permission required" },
        { status: 403 }
      );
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
    console.error("ERP central inventory fetch error:", error);
    return NextResponse.json(
      { error: "Failed to load centralized inventory" },
      { status: 500 }
    );
  }
}
