"use client";

import React, { useState, useEffect, useCallback } from "react";
import Link from "next/link";
import {
  Globe,
  Search,
  RotateCcw,
  Truck,
  Store,
  Printer,
  Eye,
  X,
  Phone,
  Mail,
  MapPin,
  Gift,
  PackageCheck,
  Clock,
  CheckCircle2,
  TrendingUp,
} from "lucide-react";
import { isPayOnDeliveryPending } from "@/lib/orders/paymentCollection";
import { PaymentCollectionModal } from "@/components/orders/PaymentCollectionModal";

interface WebsiteOrderItem {
  id: string;
  productName: string;
  variantName?: string | null;
  sku?: string | null;
  quantity: number;
  unitPrice: number;
  total: number;
}

interface WebsiteOrder {
  id: string;
  orderNumber: string;
  orderType: "DELIVERY" | "PICKUP";
  status: string;
  paymentStatus: string;
  fulfillmentStatus: string;
  paymentMethod: string;
  customerName: string;
  customerPhone: string;
  customerEmail: string;
  country: string;
  currency: string;
  subtotal: number;
  discount: number;
  shipping: number;
  tax: number;
  total: number;
  city: string;
  area?: string | null;
  addressLine1: string;
  deliveryNotes?: string | null;
  assignedStoreCode?: string | null;
  assignedStoreName?: string | null;
  pickupStoreName?: string | null;
  pickupCode?: string | null;
  carrierName?: string | null;
  trackingNumber?: string | null;
  acceptedAt?: string | null;
  inventoryDeductedAt?: string | null;
  isGift?: boolean;
  giftMessage?: string | null;
  hasGiftWrap?: boolean;
  giftWrapName?: string | null;
  createdAt: string;
  itemsCount: number;
  items: WebsiteOrderItem[];
}

interface WebsiteOrdersViewProps {
  storeContext: {
    storeId: string;
    storeCode: string;
    storeName: string;
    countryCode: string;
    currency: string;
  };
  canManageOrders?: boolean;
}

const STATUS_BADGE: Record<string, string> = {
  PENDING: "bg-amber-950/80 text-amber-300 border-amber-800",
  CONFIRMED: "bg-amber-950/80 text-[#faedcd] border-amber-800",
  PROCESSING: "bg-purple-950/80 text-purple-300 border-purple-800",
  SHIPPED: "bg-blue-950/80 text-blue-300 border-blue-800",
  DELIVERED: "bg-emerald-950/80 text-emerald-300 border-emerald-800",
  CANCELLED: "bg-red-950/80 text-red-300 border-red-800",
  REFUNDED: "bg-neutral-800 text-neutral-300 border-neutral-700",
};

export function WebsiteOrdersView({
  storeContext,
  canManageOrders = false,
}: WebsiteOrdersViewProps) {
  const [orders, setOrders] = useState<WebsiteOrder[]>([]);
  const [summary, setSummary] = useState({
    totalCount: 0,
    pendingCount: 0,
    completedCount: 0,
    totalRevenue: 0,
  });
  const [loading, setLoading] = useState(true);
  const [scope, setScope] = useState<"all" | "store">("all");
  const [statusFilter, setStatusFilter] = useState("ALL");
  const [typeFilter, setTypeFilter] = useState("ALL");
  const [searchQuery, setSearchQuery] = useState("");
  const [selectedOrder, setSelectedOrder] = useState<WebsiteOrder | null>(null);
  const [acceptingId, setAcceptingId] = useState<string | null>(null);
  const [updatingStatusId, setUpdatingStatusId] = useState<string | null>(null);
  const [paymentCollectionOrder, setPaymentCollectionOrder] = useState<WebsiteOrder | null>(null);
  const [updatingPaymentId, setUpdatingPaymentId] = useState<string | null>(null);

  const loadOrders = useCallback(async () => {
    try {
      setLoading(true);
      const params = new URLSearchParams({
        scope,
        status: statusFilter,
        type: typeFilter,
      });
      if (searchQuery.trim()) params.set("q", searchQuery.trim());

      const res = await fetch(`/api/erp/website-orders?${params.toString()}`);
      if (res.ok) {
        const data = await res.json();
        setOrders(data.orders || []);
        if (data.summary) setSummary(data.summary);
      }
    } catch (err) {
      console.error("Failed to fetch website orders:", err);
    } finally {
      setLoading(false);
    }
  }, [scope, statusFilter, typeFilter, searchQuery]);

  useEffect(() => {
    loadOrders();
  }, [scope, statusFilter, typeFilter, storeContext.storeId]);

  const handleSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    loadOrders();
  };

  const handleAcceptOrder = async (ord: WebsiteOrder) => {
    try {
      setAcceptingId(ord.id);
      const res = await fetch(`/api/erp/orders/${ord.id}/accept`, {
        method: "POST",
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || "Failed to accept order");
      }
      await loadOrders();
      if (selectedOrder?.id === ord.id) {
        setSelectedOrder((prev) =>
          prev
            ? {
                ...prev,
                status: "PROCESSING",
                inventoryDeductedAt: new Date().toISOString(),
              }
            : null
        );
      }
    } catch (err: any) {
      alert(`Accept Order Error: ${err.message}`);
    } finally {
      setAcceptingId(null);
    }
  };

  const executeStatusUpdate = async (
    ord: WebsiteOrder,
    newStatus: string,
    markPaid: boolean = false
  ) => {
    try {
      setUpdatingStatusId(ord.id);
      const res = await fetch(`/api/erp/website-orders/${ord.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          status: newStatus,
          ...(markPaid ? { paymentStatus: "PAID" } : {}),
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || "Failed to update order status");
      }
      await loadOrders();
      setSelectedOrder((prev) =>
        prev && prev.id === ord.id
          ? {
              ...prev,
              status: newStatus,
              paymentStatus: data.order?.paymentStatus || (markPaid ? "PAID" : prev.paymentStatus),
              inventoryDeductedAt:
                data.order?.inventoryDeductedAt ?? prev.inventoryDeductedAt,
            }
          : prev
      );
      setPaymentCollectionOrder(null);
    } catch (err: any) {
      alert(`Status Update Error: ${err.message}`);
    } finally {
      setUpdatingStatusId(null);
    }
  };

  const handleMarkPaymentPaid = async (ord: WebsiteOrder) => {
    try {
      setUpdatingPaymentId(ord.id);
      const res = await fetch(`/api/erp/website-orders/${ord.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ paymentStatus: "PAID" }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || "Failed to mark payment received");
      }
      await loadOrders();
      setSelectedOrder((prev) =>
        prev && prev.id === ord.id ? { ...prev, paymentStatus: "PAID" } : prev
      );
    } catch (err: any) {
      alert(`Payment Update Error: ${err.message}`);
    } finally {
      setUpdatingPaymentId(null);
    }
  };

  const handleUpdateOrderStatus = async (ord: WebsiteOrder, newStatus: string) => {
    if (newStatus === "DELIVERED" && isPayOnDeliveryPending(ord)) {
      setPaymentCollectionOrder(ord);
      return;
    }
    await executeStatusUpdate(ord, newStatus, false);
  };

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-[#2a2a2a] pb-4">
        <div>
          <div className="flex items-center gap-2">
            <Globe size={22} className="text-[#faedcd]" />
            <h1 className="text-xl font-black text-white tracking-tight">
              Website Orders
            </h1>
          </div>
          <p className="text-xs text-neutral-400 mt-0.5">
            Orders placed directly on the Ramillette website (excludes in-store POS register bills)
          </p>
        </div>

        <div className="flex items-center gap-2">
          <div className="flex rounded-[6px] bg-[#1c1c1c] border border-[#2e2e2e] p-0.5 text-xs font-bold">
            <button
              type="button"
              onClick={() => setScope("all")}
              className={`px-3 py-1 rounded-[4px] transition-colors cursor-pointer ${
                scope === "all"
                  ? "bg-[#faedcd] text-[#1c1c1c]"
                  : "text-neutral-400 hover:text-white"
              }`}
            >
              All Website Orders
            </button>
            <button
              type="button"
              onClick={() => setScope("store")}
              className={`px-3 py-1 rounded-[4px] transition-colors cursor-pointer ${
                scope === "store"
                  ? "bg-[#faedcd] text-[#1c1c1c]"
                  : "text-neutral-400 hover:text-white"
              }`}
            >
              My Branch ({storeContext.storeCode})
            </button>
          </div>

          <button
            type="button"
            onClick={loadOrders}
            className="p-2 bg-[#222222] hover:bg-[#2c2c2c] border border-[#333333] rounded-[6px] text-neutral-400 hover:text-white transition-colors cursor-pointer"
            title="Refresh Website Orders"
          >
            <RotateCcw size={14} />
          </button>
        </div>
      </div>

      {/* KPI Summary Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
        <div className="bg-[#1c1c1c] border border-[#2a2a2a] rounded-[8px] p-4 space-y-1">
          <div className="flex items-center justify-between text-neutral-400">
            <span className="text-[10px] font-bold uppercase tracking-wider">Website Orders</span>
            <Globe size={14} className="text-[#faedcd]" />
          </div>
          <div className="text-2xl font-black text-white font-mono">{summary.totalCount}</div>
          <div className="text-[10px] text-neutral-500">Matching current filter</div>
        </div>

        <div className="bg-[#1c1c1c] border border-[#2a2a2a] rounded-[8px] p-4 space-y-1">
          <div className="flex items-center justify-between text-neutral-400">
            <span className="text-[10px] font-bold uppercase tracking-wider">Active / Pending</span>
            <Clock size={14} className="text-amber-400" />
          </div>
          <div className="text-2xl font-black text-amber-300 font-mono">{summary.pendingCount}</div>
          <div className="text-[10px] text-neutral-500">Pending, confirmed, or processing</div>
        </div>

        <div className="bg-[#1c1c1c] border border-[#2a2a2a] rounded-[8px] p-4 space-y-1">
          <div className="flex items-center justify-between text-neutral-400">
            <span className="text-[10px] font-bold uppercase tracking-wider">Shipped / Delivered</span>
            <CheckCircle2 size={14} className="text-emerald-400" />
          </div>
          <div className="text-2xl font-black text-emerald-400 font-mono">{summary.completedCount}</div>
          <div className="text-[10px] text-neutral-500">Dispatched or collected</div>
        </div>

        <div className="bg-[#1c1c1c] border border-[#2a2a2a] rounded-[8px] p-4 space-y-1">
          <div className="flex items-center justify-between text-neutral-400">
            <span className="text-[10px] font-bold uppercase tracking-wider">Website Sales Value</span>
            <TrendingUp size={14} className="text-[#faedcd]" />
          </div>
          <div className="text-2xl font-black text-[#faedcd] font-mono">
            {storeContext.currency} {summary.totalRevenue.toFixed(2)}
          </div>
          <div className="text-[10px] text-neutral-500">Excludes cancelled orders</div>
        </div>
      </div>

      {/* Search & Filters */}
      <div className="bg-[#1c1c1c] border border-[#2a2a2a] rounded-[8px] p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <form onSubmit={handleSearchSubmit} className="relative flex-1 max-w-md flex gap-2">
          <div className="relative flex-1">
            <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-neutral-500" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search order #, customer name, or phone..."
              className="w-full bg-[#151515] border border-[#303030] rounded-[6px] pl-9 pr-3 py-2 text-xs text-white placeholder:text-neutral-500 focus:outline-none focus:border-[#faedcd]"
            />
          </div>
          <button
            type="submit"
            className="px-3.5 py-2 rounded-[6px] bg-[#faedcd] hover:bg-[#ebd59f] text-[#1c1c1c] font-bold text-xs cursor-pointer"
          >
            Search
          </button>
        </form>

        <div className="flex flex-wrap items-center gap-2.5 text-xs">
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="bg-[#151515] border border-[#303030] rounded-[6px] px-3 py-2 text-xs font-semibold text-white focus:outline-none focus:border-[#faedcd]"
          >
            <option value="ALL">All Statuses</option>
            <option value="PENDING">PENDING</option>
            <option value="CONFIRMED">CONFIRMED</option>
            <option value="PROCESSING">PROCESSING</option>
            <option value="SHIPPED">SHIPPED</option>
            <option value="DELIVERED">DELIVERED</option>
            <option value="CANCELLED">CANCELLED</option>
          </select>

          <select
            value={typeFilter}
            onChange={(e) => setTypeFilter(e.target.value)}
            className="bg-[#151515] border border-[#303030] rounded-[6px] px-3 py-2 text-xs font-semibold text-white focus:outline-none focus:border-[#faedcd]"
          >
            <option value="ALL">All Types (Delivery &amp; Pickup)</option>
            <option value="DELIVERY">Home Delivery</option>
            <option value="PICKUP">Store Pickup</option>
          </select>
        </div>
      </div>

      {/* Table */}
      <div className="bg-[#1c1c1c] border border-[#2a2a2a] rounded-[8px] overflow-hidden">
        {loading ? (
          <div className="p-12 text-center text-xs text-neutral-500">
            Loading website orders...
          </div>
        ) : orders.length === 0 ? (
          <div className="p-12 text-center space-y-2 text-neutral-500">
            <PackageCheck size={34} className="mx-auto text-neutral-600" />
            <div className="text-sm font-bold text-neutral-300">No Website Orders Found</div>
            <p className="text-xs text-neutral-500">
              No website orders match the active branch or filter criteria.
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-[#2a2a2a] bg-[#161616] text-neutral-400 text-[10px] uppercase font-bold">
                  <th className="py-3 px-4">Order #</th>
                  <th className="py-3 px-4">Customer</th>
                  <th className="py-3 px-4">Delivery / Branch</th>
                  <th className="py-3 px-4">Items</th>
                  <th className="py-3 px-4">Payment</th>
                  <th className="py-3 px-4">Total</th>
                  <th className="py-3 px-4">Status</th>
                  <th className="py-3 px-4 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#262626]">
                {orders.map((ord) => (
                  <tr key={ord.id} className="hover:bg-[#222222] transition-colors">
                    <td className="py-3.5 px-4">
                      <div className="font-mono font-bold text-white">#{ord.orderNumber}</div>
                      <div className="text-[10px] text-neutral-500 font-mono">
                        {new Date(ord.createdAt).toLocaleString()}
                      </div>
                    </td>

                    <td className="py-3.5 px-4">
                      <div className="font-bold text-white">{ord.customerName}</div>
                      <div className="text-[11px] text-neutral-400 font-mono">{ord.customerPhone}</div>
                      {ord.isGift && (
                        <span className="inline-flex items-center gap-1 mt-1 text-[9px] font-bold px-1.5 py-0.5 rounded bg-[#faedcd]/15 text-[#faedcd] border border-[#faedcd]/30">
                          <Gift size={9} />
                          <span>Gift</span>
                        </span>
                      )}
                    </td>

                    <td className="py-3.5 px-4">
                      {ord.orderType === "PICKUP" ? (
                        <div className="space-y-0.5">
                          <span className="inline-flex items-center gap-1 text-[10px] font-bold px-2 py-0.5 rounded bg-amber-950/70 text-[#faedcd] border border-amber-800">
                            <Store size={10} />
                            <span>Pickup</span>
                          </span>
                          <div className="text-[11px] text-neutral-300 truncate max-w-[160px]">
                            {ord.pickupStoreName || ord.assignedStoreName || "Boutique"}
                          </div>
                        </div>
                      ) : (
                        <div className="space-y-0.5">
                          <span className="inline-flex items-center gap-1 text-[10px] font-bold px-2 py-0.5 rounded bg-blue-950/70 text-blue-300 border border-blue-800">
                            <Truck size={10} />
                            <span>Delivery</span>
                          </span>
                          <div className="text-[11px] text-neutral-300 truncate max-w-[160px]">
                            {ord.city || ord.area || ord.country}
                            {ord.assignedStoreCode ? ` • ${ord.assignedStoreCode}` : ""}
                          </div>
                        </div>
                      )}
                    </td>

                    <td className="py-3.5 px-4">
                      <div className="font-bold text-white">{ord.itemsCount} pcs</div>
                      <div className="text-[10px] text-neutral-400 truncate max-w-[160px]">
                        {ord.items.map((it) => `${it.quantity}x ${it.productName}`).join(", ")}
                      </div>
                    </td>

                    <td className="py-3.5 px-4">
                      <div className="font-semibold text-neutral-200">{ord.paymentMethod}</div>
                      <span
                        className={`inline-block mt-0.5 text-[9px] font-bold px-1.5 py-0.5 rounded ${
                          ord.paymentStatus === "PAID"
                            ? "bg-emerald-950 text-emerald-300 border border-emerald-800"
                            : "bg-amber-950 text-amber-300 border border-amber-800"
                        }`}
                      >
                        {ord.paymentStatus}
                      </span>
                    </td>

                    <td className="py-3.5 px-4 font-mono font-black text-[#faedcd]">
                      {ord.currency} {ord.total.toFixed(2)}
                    </td>

                    <td className="py-3.5 px-4">
                      <span
                        className={`text-[10px] font-bold px-2 py-0.5 rounded-full border ${
                          STATUS_BADGE[ord.status] || "bg-neutral-800 text-neutral-300 border-neutral-700"
                        }`}
                      >
                        {ord.status}
                      </span>
                    </td>

                    <td className="py-3.5 px-4 text-right">
                      <div className="flex items-center justify-end gap-1.5">
                        {canManageOrders &&
                          ["PENDING", "CONFIRMED"].includes(ord.status) &&
                          !ord.inventoryDeductedAt && (
                            <button
                              type="button"
                              onClick={() => handleAcceptOrder(ord)}
                              disabled={acceptingId === ord.id}
                              className="px-2.5 py-1.5 rounded bg-emerald-500/20 hover:bg-emerald-500/30 border border-emerald-500/40 text-emerald-300 font-bold text-[11px] inline-flex items-center gap-1 cursor-pointer disabled:opacity-50"
                            >
                              <CheckCircle2 size={12} />
                              <span>{acceptingId === ord.id ? "Accepting..." : "Accept"}</span>
                            </button>
                          )}
                        <button
                          type="button"
                          onClick={() => setSelectedOrder(ord)}
                          className="px-2.5 py-1.5 rounded bg-[#262626] hover:bg-[#323232] text-neutral-200 font-semibold text-[11px] inline-flex items-center gap-1 cursor-pointer"
                        >
                          <Eye size={12} className="text-[#faedcd]" />
                          <span>View</span>
                        </button>
                        <Link
                          href={`/erp/orders/${ord.id}/invoice`}
                          className="p-1.5 rounded bg-[#262626] hover:bg-[#323232] text-neutral-300 hover:text-white"
                          title="Print Invoice"
                        >
                          <Printer size={13} />
                        </Link>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Order Detail Modal */}
      {selectedOrder && (
        <div className="fixed inset-0 bg-black/75 backdrop-blur-xs flex items-center justify-center z-50 p-4">
          <div className="bg-[#202020] border border-[#333333] rounded-[10px] w-full max-w-2xl max-h-[90vh] flex flex-col overflow-hidden shadow-2xl">
            <div className="px-5 py-4 border-b border-[#2e2e2e] flex items-center justify-between bg-[#181818]">
              <div>
                <div className="flex items-center gap-2">
                  <span className="font-mono font-black text-base text-white">
                    #{selectedOrder.orderNumber}
                  </span>
                  <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-[#faedcd]/15 text-[#faedcd] border border-[#faedcd]/30">
                    {selectedOrder.country}
                  </span>
                </div>
                <p className="text-[11px] text-neutral-400">
                  Website order placed {new Date(selectedOrder.createdAt).toLocaleString()}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setSelectedOrder(null)}
                className="text-neutral-400 hover:text-white p-1"
              >
                <X size={18} />
              </button>
            </div>

            <div className="p-5 overflow-y-auto space-y-4 text-xs">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="p-3 bg-[#181818] border border-[#2a2a2a] rounded-[6px] space-y-1">
                  <span className="text-[10px] font-bold uppercase tracking-wider text-neutral-500 block">
                    Customer
                  </span>
                  <div className="font-bold text-white">{selectedOrder.customerName}</div>
                  <div className="text-neutral-300 flex items-center gap-1.5">
                    <Phone size={11} className="text-[#faedcd]" />
                    <span>{selectedOrder.customerPhone}</span>
                  </div>
                  <div className="text-neutral-400 flex items-center gap-1.5">
                    <Mail size={11} className="text-[#faedcd]" />
                    <span className="truncate">{selectedOrder.customerEmail}</span>
                  </div>
                </div>

                <div className="p-3 bg-[#181818] border border-[#2a2a2a] rounded-[6px] space-y-1">
                  <span className="text-[10px] font-bold uppercase tracking-wider text-neutral-500 block">
                    {selectedOrder.orderType === "PICKUP" ? "Store Pickup" : "Delivery Address"}
                  </span>
                  <div className="text-neutral-200 flex items-start gap-1.5">
                    <MapPin size={12} className="text-[#faedcd] shrink-0 mt-0.5" />
                    <span>
                      {selectedOrder.orderType === "PICKUP"
                        ? `${selectedOrder.pickupStoreName || "Boutique"}${selectedOrder.pickupCode ? ` (PIN: ${selectedOrder.pickupCode})` : ""}`
                        : [selectedOrder.addressLine1, selectedOrder.area, selectedOrder.city, selectedOrder.country]
                            .filter(Boolean)
                            .join(", ")}
                    </span>
                  </div>
                  {selectedOrder.deliveryNotes && (
                    <div className="text-[11px] text-neutral-400 pt-1">
                      Note: {selectedOrder.deliveryNotes}
                    </div>
                  )}
                </div>
              </div>

              <div className="bg-[#181818] border border-[#2a2a2a] rounded-[6px] overflow-hidden">
                <div className="px-3 py-2 border-b border-[#262626] text-[10px] font-bold uppercase tracking-wider text-neutral-400">
                  Order Items
                </div>
                <div className="divide-y divide-[#262626]">
                  {selectedOrder.items.map((it) => (
                    <div key={it.id} className="px-3 py-2.5 flex items-center justify-between">
                      <div>
                        <span className="font-bold text-white">{it.productName}</span>
                        {it.variantName && (
                          <span className="ml-1.5 text-[10px] px-1.5 py-0.5 rounded bg-[#2a2a2a] text-[#faedcd]">
                            {it.variantName}
                          </span>
                        )}
                      </div>
                      <div className="font-mono text-neutral-300">
                        {it.quantity} × {selectedOrder.currency} {it.unitPrice.toFixed(2)} ={" "}
                        <strong className="text-white">
                          {selectedOrder.currency} {it.total.toFixed(2)}
                        </strong>
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              <div className="p-3 bg-[#181818] border border-[#2a2a2a] rounded-[6px] flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2.5 text-neutral-400">
                  <span>
                    Payment: <strong className="text-white">{selectedOrder.paymentMethod}</strong> (
                    <span className={selectedOrder.paymentStatus === "PAID" ? "text-emerald-400 font-bold" : "text-amber-300 font-bold"}>
                      {selectedOrder.paymentStatus}
                    </span>
                    )
                  </span>
                  {canManageOrders && selectedOrder.paymentStatus === "PENDING" && (
                    <button
                      type="button"
                      disabled={updatingPaymentId === selectedOrder.id}
                      onClick={() => handleMarkPaymentPaid(selectedOrder)}
                      className="px-2.5 py-1 rounded bg-emerald-600 hover:bg-emerald-500 text-white text-[10px] font-bold cursor-pointer disabled:opacity-50"
                    >
                      {updatingPaymentId === selectedOrder.id ? "Saving..." : "Mark Paid"}
                    </button>
                  )}
                </div>
                <div className="font-mono font-black text-base text-[#faedcd]">
                  Total: {selectedOrder.currency} {selectedOrder.total.toFixed(2)}
                </div>
              </div>

              {canManageOrders && (
                <div className="p-3 bg-[#181818] border border-[#2a2a2a] rounded-[6px] flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <span className="text-[10px] font-bold uppercase tracking-wider text-neutral-400 block">
                      Order Status Management
                    </span>
                    <span className="text-[11px] text-neutral-500">
                      Accepting deducts stock once from the assigned branch.
                    </span>
                  </div>
                  <div className="flex items-center gap-2">
                    <select
                      value={selectedOrder.status}
                      disabled={updatingStatusId === selectedOrder.id}
                      onChange={(e) => handleUpdateOrderStatus(selectedOrder, e.target.value)}
                      className="bg-[#242424] border border-[#3a3a3a] rounded-[6px] px-2.5 py-1.5 text-xs font-bold text-white cursor-pointer disabled:opacity-50"
                    >
                      <option value="PENDING">PENDING</option>
                      <option value="CONFIRMED">CONFIRMED</option>
                      <option value="PROCESSING">PROCESSING</option>
                      <option value="SHIPPED">SHIPPED</option>
                      <option value="DELIVERED">DELIVERED</option>
                      <option value="CANCELLED">CANCELLED</option>
                    </select>
                  </div>
                </div>
              )}
            </div>

            <div className="px-5 py-3 border-t border-[#2e2e2e] bg-[#181818] flex items-center justify-end gap-2">
              {canManageOrders &&
                ["PENDING", "CONFIRMED"].includes(selectedOrder.status) &&
                !selectedOrder.inventoryDeductedAt && (
                  <button
                    type="button"
                    onClick={() => handleAcceptOrder(selectedOrder)}
                    disabled={acceptingId === selectedOrder.id}
                    className="px-4 py-2 rounded-[6px] bg-emerald-500 hover:bg-emerald-400 text-black font-black text-xs inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                  >
                    <CheckCircle2 size={14} />
                    <span>{acceptingId === selectedOrder.id ? "Accepting..." : "Accept Order"}</span>
                  </button>
                )}
              <Link
                href={`/erp/orders/${selectedOrder.id}/invoice`}
                className="px-4 py-2 rounded-[6px] bg-[#faedcd] hover:bg-[#ebd59f] text-[#1c1c1c] font-black text-xs inline-flex items-center gap-1.5"
              >
                <Printer size={13} />
                <span>Print Invoice</span>
              </Link>
              <button
                type="button"
                onClick={() => setSelectedOrder(null)}
                className="px-4 py-2 rounded-[6px] bg-[#2a2a2a] hover:bg-[#333333] text-xs font-bold text-neutral-200 cursor-pointer"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Payment Collection Confirmation Modal */}
      {paymentCollectionOrder && (
        <PaymentCollectionModal
          isOpen={true}
          variant="dark"
          orderNumber={paymentCollectionOrder.orderNumber}
          customerName={paymentCollectionOrder.customerName}
          amountFormatted={`${paymentCollectionOrder.currency} ${paymentCollectionOrder.total.toFixed(2)}`}
          paymentMethod={paymentCollectionOrder.paymentMethod}
          isSubmitting={updatingStatusId === paymentCollectionOrder.id}
          onConfirmPaid={() => executeStatusUpdate(paymentCollectionOrder, "DELIVERED", true)}
          onDeliverOnly={() => executeStatusUpdate(paymentCollectionOrder, "DELIVERED", false)}
          onCancel={() => setPaymentCollectionOrder(null)}
        />
      )}
    </div>
  );
}
