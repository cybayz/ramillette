import React from "react";
import { CentralizedInventoryView } from "@/components/inventory/CentralizedInventoryView";

export const metadata = {
  title: "Centralized Inventory | Ramillette Admin",
  description: "Country-to-branch live inventory breakdown across Qatar, UAE, and Bahrain.",
};

export const dynamic = "force-dynamic";

export default function AdminCentralInventoryPage() {
  return (
    <div className="p-4 sm:p-6 lg:p-8 max-w-7xl mx-auto">
      <CentralizedInventoryView mode="admin" />
    </div>
  );
}
