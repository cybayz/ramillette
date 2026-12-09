import React from "react";
import { OrdersTable } from "@/components/admin/OrdersTable";
import { getAdminOrders } from "@/lib/admin/getAdminOrders";

export const revalidate = 0;

export default async function AdminOrdersPage() {
  const { orders, countries } = await getAdminOrders("WEBSITE");

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-extrabold text-[#1c1c1c]">
          Website Orders &amp; Delivery
        </h1>
        <p className="text-xs text-neutral-500 mt-1">
          Orders placed on the Ramillette website across Qatar, UAE, and Bahrain. Track doorstep deliveries, store pickups, gateway payments, and fulfillment status.
        </p>
      </div>

      <OrdersTable
        initialOrders={orders}
        availableCountries={countries}
        sourceMode="WEBSITE"
      />
    </div>
  );
}
