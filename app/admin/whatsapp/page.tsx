import React from "react";
import { redirect } from "next/navigation";
import { getSession, isAdminRole } from "@/lib/auth/session";
import { WhatsAppReviewsDashboard } from "@/components/admin/WhatsAppReviewsDashboard";

export const dynamic = "force-dynamic";

export default async function AdminWhatsAppReviewsPage() {
  const session = await getSession();
  if (!session) redirect("/account/login");
  if (!isAdminRole(session.role)) redirect("/erp");

  return <WhatsAppReviewsDashboard />;
}
