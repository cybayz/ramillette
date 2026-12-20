import { NextResponse } from "next/server";
import { expireStalePayLaterOrders } from "@/lib/services/paylater/cleanup";

export const dynamic = "force-dynamic";

export async function GET() {
  const result = await expireStalePayLaterOrders(65, true);
  return NextResponse.json({ success: true, ...result });
}
