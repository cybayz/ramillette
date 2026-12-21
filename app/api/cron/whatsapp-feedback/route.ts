import { NextResponse } from "next/server";
import { processScheduledFeedbackMessages } from "@/lib/services/whatsapp/feedback";

export const dynamic = "force-dynamic";

export async function GET() {
  const result = await processScheduledFeedbackMessages(true);
  return NextResponse.json({ success: true, ...result });
}

export async function POST() {
  const result = await processScheduledFeedbackMessages(true);
  return NextResponse.json({ success: true, ...result });
}
