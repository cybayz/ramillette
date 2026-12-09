import React from "react";
import { redirect } from "next/navigation";
import {
  getErpUser,
  getActiveErpStore,
  hasPermission,
  canFulfillOrders,
  getDefaultLandingPage,
} from "@/lib/erp/context";
import { WebsiteOrdersView } from "@/components/erp/WebsiteOrdersView";
import { AccessDenied } from "@/components/erp/AccessDenied";

export const metadata = {
  title: "Website Orders | Ramillette Store ERP",
  description: "Track and inspect customer orders placed directly on the Ramillette website.",
};

export const revalidate = 0;

export default async function ErpWebsiteOrdersPage() {
  const [user, storeData] = await Promise.all([
    getErpUser(),
    getActiveErpStore(),
  ]);

  if (!user || !storeData) {
    redirect("/account/login?redirect=/erp/website-orders");
  }

  if (!hasPermission(user, "orders:view") && !canFulfillOrders(user)) {
    return (
      <AccessDenied
        moduleName="Website Orders"
        requiredPermission="orders:view"
        userRole={user.customRole?.displayName || user.role}
        landingPage={getDefaultLandingPage(user)}
      />
    );
  }

  return <WebsiteOrdersView storeContext={storeData.context} />;
}
