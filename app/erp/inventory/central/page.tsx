import React from "react";
import { redirect } from "next/navigation";
import {
  getErpUser,
  getActiveErpStore,
  canManageInventory,
  getDefaultLandingPage,
} from "@/lib/erp/context";
import { AccessDenied } from "@/components/erp/AccessDenied";
import { CentralizedInventoryView } from "@/components/inventory/CentralizedInventoryView";

export const metadata = {
  title: "Centralized Inventory | Ramillette Store ERP",
  description: "Global country and branch-level stock monitor with quick inter-branch transfers.",
};

export const revalidate = 0;

export default async function ErpCentralInventoryPage() {
  const [user, storeData] = await Promise.all([
    getErpUser(),
    getActiveErpStore(),
  ]);

  if (!user || !storeData) {
    redirect("/account/login?redirect=/erp/inventory/central");
  }

  if (!canManageInventory(user)) {
    return (
      <AccessDenied
        moduleName="Centralized Global Inventory"
        requiredPermission="inventory:view"
        userRole={user.customRole?.displayName || user.role}
        landingPage={getDefaultLandingPage(user)}
      />
    );
  }

  return <CentralizedInventoryView mode="erp" />;
}
