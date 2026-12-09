import React from "react";
import { OrdersTable } from "@/components/admin/OrdersTable";
import { getAdminOrders } from "@/lib/admin/getAdminOrders";

export const revalidate = 0;

export default async function AdminPosOrdersPage() {
  const { orders, countries } = await getAdminOrders("POS");

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-extrabold text-[#1c1c1c]">
          POS Orders &amp; Delivery
        </h1>
        <p className="text-xs text-neutral-500 mt-1">
          Orders and receipts created from store POS/ERP registers and WhatsApp sales across branches.
        </p>
      </div>

      <OrdersTable
        initialOrders={orders}
        availableCountries={countries}
        sourceMode="POS"
      />
    </div>
  );
}
