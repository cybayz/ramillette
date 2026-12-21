import { NextResponse } from "next/server";
import { getSession, isAdminRole } from "@/lib/auth/session";
import { fetchMetaWhatsAppTemplates } from "@/lib/services/whatsapp";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const session = await getSession();
    if (!session || !isAdminRole(session.role)) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 403 });
    }

    const templates = await fetchMetaWhatsAppTemplates();
    return NextResponse.json({ success: true, templates });
  } catch (error: any) {
    return NextResponse.json(
      { success: false, error: error?.message || "Failed to fetch Meta templates" },
      { status: 400 }
    );
  }
}

export async function POST(request: Request) {
  try {
    const session = await getSession();
    if (!session || !isAdminRole(session.role)) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 403 });
    }

    const body = await request.json().catch(() => ({}));
    const wabaId = typeof body.wabaId === "string" ? body.wabaId : undefined;
    const accessToken = typeof body.accessToken === "string" ? body.accessToken : undefined;

    const templates = await fetchMetaWhatsAppTemplates({ wabaId, accessToken });
    return NextResponse.json({ success: true, templates });
  } catch (error: any) {
    return NextResponse.json(
      { success: false, error: error?.message || "Failed to fetch Meta templates" },
      { status: 400 }
    );
  }
}
