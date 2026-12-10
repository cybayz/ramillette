"use client";

import React, { useState, useEffect, useCallback } from "react";
import Link from "next/link";
import {
  Globe,
  Store,
  Search,
  RotateCcw,
  ArrowLeftRight,
  AlertTriangle,
  Package,
  Layers,
  ChevronRight,
  X,
} from "lucide-react";

interface CentralCountrySummary {
  code: string;
  name: string;
  flag: string;
  currency: string;
  storeCount: number;
  activeStoreCount: number;
  totalPhysical: number;
  totalReserved: number;
  totalAvailable: number;
  lowStockCount: number;
  outOfStockCount: number;
}

interface CentralStoreSummary {
  id: string;
  code: string;
  name: string;
  countryCode: string;
  countryName: string;
  regionName: string;
  active: boolean;
  isFulfillmentCenter: boolean;
  serviceAreas: string;
  totalPhysical: number;
  totalReserved: number;
  totalAvailable: number;
  lowStockCount: number;
}

interface CentralStoreStock {
  storeId: string;
  storeCode: string;
  storeName: string;
  countryCode: string;
  regionName: string;
  active: boolean;
  quantity: number;
  reservedQuantity: number;
  availableQuantity: number;
  lowStockThreshold: number;
}

interface CentralInventoryItem {
  key: string;
  productId: string;
  variantId: string | null;
  productName: string;
  variantName: string | null;
  sku: string;
  category: string;
  imageUrl: string | null;
  totalPhysical: number;
  totalReserved: number;
  totalAvailable: number;
  byCountry: Record<
    string,
    {
      quantity: number;
      reservedQuantity: number;
      availableQuantity: number;
    }
  >;
  byStore: CentralStoreStock[];
}

interface CentralizedInventoryViewProps {
  mode: "admin" | "erp";
}

export function CentralizedInventoryView({ mode }: CentralizedInventoryViewProps) {
  const isErp = mode === "erp";
  const endpoint = isErp ? "/api/erp/central-inventory" : "/api/admin/central-inventory";

  const [countries, setCountries] = useState<CentralCountrySummary[]>([]);
  const [stores, setStores] = useState<CentralStoreSummary[]>([]);
  const [items, setItems] = useState<CentralInventoryItem[]>([]);
  const [loading, setLoading] = useState(true);

  const [selectedCountry, setSelectedCountry] = useState<string>("");
  const [selectedStoreId, setSelectedStoreId] = useState<string>("");
  const [searchQuery, setSearchQuery] = useState("");
  const [lowStockOnly, setLowStockOnly] = useState(false);
  const [detailItem, setDetailItem] = useState<CentralInventoryItem | null>(null);

  const loadData = useCallback(async () => {
    try {
      setLoading(true);
      const params = new URLSearchParams();
      if (selectedCountry) params.set("country", selectedCountry);
      if (selectedStoreId) params.set("storeId", selectedStoreId);
      if (searchQuery.trim()) params.set("q", searchQuery.trim());

      const res = await fetch(`${endpoint}?${params.toString()}`);
      if (res.ok) {
        const data = await res.json();
        setCountries(data.countries || []);
        setStores(data.stores || []);
        setItems(data.items || []);
      }
    } catch (err) {
      console.error("Failed to fetch central inventory:", err);
    } finally {
      setLoading(false);
    }
  }, [endpoint, selectedCountry, selectedStoreId, searchQuery]);

  useEffect(() => {
    loadData();
  }, [selectedCountry, selectedStoreId]);

  const visibleStores = selectedCountry
    ? stores.filter((s) => s.countryCode === selectedCountry)
    : stores;

  const filteredItems = lowStockOnly
    ? items.filter((item) =>
        item.byStore.some((st) => st.availableQuantity <= st.lowStockThreshold)
      )
    : items;

  const totalUnitsAll = countries.reduce((sum, c) => sum + c.totalPhysical, 0);
  const totalAvailAll = countries.reduce((sum, c) => sum + c.totalAvailable, 0);
  const totalReservedAll = countries.reduce((sum, c) => sum + c.totalReserved, 0);

  const buildTransferHref = (item: CentralInventoryItem, fromStoreId?: string) => {
    const params = new URLSearchParams();
    params.set("productId", item.productId);
    if (item.variantId) params.set("variantId", item.variantId);
    if (fromStoreId) params.set("from", fromStoreId);
    return `/erp/transfers?${params.toString()}`;
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div
        className={`flex flex-col md:flex-row md:items-center justify-between gap-4 pb-4 border-b ${
          isErp ? "border-[#2a2a2a]" : "border-neutral-200"
        }`}
      >
        <div>
          <div className="flex items-center gap-2">
            <Layers size={22} className={isErp ? "text-[#faedcd]" : "text-neutral-900"} />
            <h1
              className={`text-xl font-black tracking-tight ${
                isErp ? "text-white" : "text-neutral-900"
              }`}
            >
              Centralized Global Inventory
            </h1>
          </div>
          <p className={`text-xs mt-1 ${isErp ? "text-neutral-400" : "text-neutral-600"}`}>
            Live stock across every country and physical branch. Click a country to narrow down by store, inspect bottle-size levels, or launch an inter-branch stock transfer.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <Link
            href="/erp/transfers"
            className={`px-3.5 py-2 rounded-[6px] text-xs font-bold flex items-center gap-1.5 transition-colors ${
              isErp
                ? "bg-[#faedcd] hover:bg-[#ebd59f] text-[#1c1c1c]"
                : "bg-[#1c1c1c] hover:bg-black text-[#faedcd]"
            }`}
          >
            <ArrowLeftRight size={14} />
            <span>Stock Transfers</span>
          </Link>
          <button
            type="button"
            onClick={loadData}
            className={`p-2 rounded-[6px] border cursor-pointer ${
              isErp
                ? "bg-[#202020] border-[#323232] text-neutral-300 hover:text-white"
                : "bg-white border-neutral-200 text-neutral-700 hover:bg-neutral-50"
            }`}
            title="Refresh"
          >
            <RotateCcw size={15} className={loading ? "animate-spin" : ""} />
          </button>
        </div>
      </div>

      {/* Step 1: Country Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
        {/* All Countries Summary Card */}
        <button
          type="button"
          onClick={() => {
            setSelectedCountry("");
            setSelectedStoreId("");
          }}
          className={`text-left p-4 rounded-[10px] border transition-all cursor-pointer ${
            selectedCountry === ""
              ? isErp
                ? "bg-[#faedcd]/10 border-[#faedcd] shadow-md"
                : "bg-[#1c1c1c] text-white border-[#1c1c1c] shadow-md"
              : isErp
                ? "bg-[#1b1b1b] border-[#2c2c2c] hover:border-[#444]"
                : "bg-white border-neutral-200 hover:border-neutral-400"
          }`}
        >
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold uppercase tracking-wider opacity-75 flex items-center gap-1.5">
              <Globe size={13} />
              <span>All Countries</span>
            </span>
            <span className="text-[11px] font-mono opacity-75">
              {stores.length} store{stores.length === 1 ? "" : "s"}
            </span>
          </div>
          <div className="mt-2.5 flex items-baseline gap-2">
            <span className="text-2xl font-black">{totalAvailableText(totalAvailAll)}</span>
            <span className="text-[11px] opacity-75">available</span>
          </div>
          <div className="mt-1 text-[11px] opacity-75">
            Physical: <strong>{totalUnitsAll}</strong> · Reserved:{" "}
            <strong>{totalReservedAll}</strong>
          </div>
        </button>

        {countries.map((c) => {
          const isSelected = selectedCountry === c.code;
          return (
            <button
              key={c.code}
              type="button"
              onClick={() => {
                if (isSelected) {
                  setSelectedCountry("");
                  setSelectedStoreId("");
                } else {
                  setSelectedCountry(c.code);
                  setSelectedStoreId("");
                }
              }}
              className={`text-left p-4 rounded-[10px] border transition-all cursor-pointer ${
                isSelected
                  ? isErp
                    ? "bg-[#faedcd]/10 border-[#faedcd] shadow-md"
                    : "bg-[#1c1c1c] text-white border-[#1c1c1c] shadow-md"
                  : isErp
                    ? "bg-[#1b1b1b] border-[#2c2c2c] hover:border-[#444]"
                    : "bg-white border-neutral-200 hover:border-neutral-400"
              }`}
            >
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold flex items-center gap-1.5">
                  <span>{c.flag}</span>
                  <span>{c.name}</span>
                  <span className="font-mono text-[10px] opacity-70">({c.code})</span>
                </span>
                <span className="text-[11px] font-mono opacity-75">
                  {c.activeStoreCount}/{c.storeCount} branches
                </span>
              </div>
              <div className="mt-2.5 flex items-baseline gap-2">
                <span className="text-2xl font-black">{c.totalAvailable}</span>
                <span className="text-[11px] opacity-75">available</span>
              </div>
              <div className="mt-1 flex items-center justify-between text-[11px] opacity-80">
                <span>
                  Physical: <strong>{c.totalPhysical}</strong> · Res: <strong>{c.totalReserved}</strong>
                </span>
                {c.lowStockCount + c.outOfStockCount > 0 && (
                  <span className="text-amber-500 font-bold">
                    {c.lowStockCount + c.outOfStockCount} alert
                    {c.lowStockCount + c.outOfStockCount === 1 ? "" : "s"}
                  </span>
                )}
              </div>
            </button>
          );
        })}
      </div>

      {/* Step 2: Store Drill-Down Filter */}
      <div
        className={`p-4 rounded-[10px] border space-y-3 ${
          isErp
            ? "bg-[#191919] border-[#2a2a2a]"
            : "bg-white border-neutral-200"
        }`}
      >
        <div className="flex items-center justify-between flex-wrap gap-2">
          <div className="flex items-center gap-2 text-xs font-bold">
            <Store size={14} className={isErp ? "text-[#faedcd]" : "text-neutral-700"} />
            <span className={isErp ? "text-neutral-200" : "text-neutral-800"}>
              Narrow Down by Store {selectedCountry ? `in ${selectedCountry}` : "(All Markets)"}
            </span>
          </div>
          {selectedStoreId && (
            <button
              type="button"
              onClick={() => setSelectedStoreId("")}
              className="text-[11px] font-semibold text-amber-500 hover:underline cursor-pointer"
            >
              Show all stores in {selectedCountry || "region"}
            </button>
          )}
        </div>

        {visibleStores.length === 0 ? (
          <p className={`text-xs ${isErp ? "text-neutral-500" : "text-neutral-500"}`}>
            No active physical branches added in this country yet. Go to{" "}
            <Link href="/erp/setup" className="underline font-bold">
              Branch Setup
            </Link>{" "}
            to add a branch.
          </p>
        ) : (
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => setSelectedStoreId("")}
              className={`px-3 py-2 rounded-[8px] text-xs font-bold border transition-all cursor-pointer ${
                selectedStoreId === ""
                  ? isErp
                    ? "bg-[#faedcd] text-[#1c1c1c] border-[#faedcd]"
                    : "bg-[#1c1c1c] text-[#faedcd] border-[#1c1c1c]"
                  : isErp
                    ? "bg-[#222222] text-neutral-300 border-[#333333] hover:border-[#555]"
                    : "bg-neutral-50 text-neutral-700 border-neutral-200 hover:border-neutral-400"
              }`}
            >
              All Branches ({visibleStores.length})
            </button>

            {visibleStores.map((st) => {
              const active = selectedStoreId === st.id;
              return (
                <button
                  key={st.id}
                  type="button"
                  onClick={() => setSelectedStoreId(active ? "" : st.id)}
                  className={`px-3 py-2 rounded-[8px] text-xs border transition-all text-left cursor-pointer ${
                    active
                      ? isErp
                        ? "bg-[#faedcd] text-[#1c1c1c] border-[#faedcd]"
                        : "bg-[#1c1c1c] text-[#faedcd] border-[#1c1c1c]"
                      : isErp
                        ? "bg-[#222222] text-neutral-200 border-[#333333] hover:border-[#555]"
                        : "bg-neutral-50 text-neutral-800 border-neutral-200 hover:border-neutral-400"
                  }`}
                >
                  <div className="flex items-center gap-1.5 font-bold">
                    <span>{st.name}</span>
                    <span className="font-mono text-[10px] opacity-75">[{st.code}]</span>
                    {!st.active && (
                      <span className="px-1 py-0.2 rounded bg-amber-500/20 text-amber-500 text-[9px]">
                        Paused
                      </span>
                    )}
                  </div>
                  <div className="text-[10px] opacity-75 mt-0.5">
                    {st.regionName} ({st.countryCode}) ·{" "}
                    <strong>{st.totalAvailable}</strong> avail /{" "}
                    <strong>{st.totalPhysical}</strong> phys
                  </div>
                </button>
              );
            })}
          </div>
        )}
      </div>

      {/* Filter Toolbar */}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          loadData();
        }}
        className={`p-3 rounded-[10px] border flex flex-col sm:flex-row gap-3 items-stretch sm:items-center ${
          isErp ? "bg-[#191919] border-[#2a2a2a]" : "bg-white border-neutral-200"
        }`}
      >
        <div className="relative flex-1">
          <Search
            size={15}
            className="absolute left-3 top-1/2 -translate-y-1/2 text-neutral-400"
          />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search fragrance name, bottle size (30ml/50ml/100ml), or SKU..."
            className={`w-full pl-9 pr-3 py-2 rounded-[6px] text-xs border outline-none ${
              isErp
                ? "bg-[#121212] border-[#303030] text-white placeholder-neutral-500"
                : "bg-neutral-50 border-neutral-200 text-neutral-900 placeholder-neutral-400"
            }`}
          />
        </div>

        <label
          className={`flex items-center gap-2 text-xs font-semibold px-3 py-2 rounded-[6px] border cursor-pointer select-none ${
            lowStockOnly
              ? "bg-amber-500/15 border-amber-500/40 text-amber-500"
              : isErp
                ? "bg-[#222222] border-[#333333] text-neutral-300"
                : "bg-neutral-50 border-neutral-200 text-neutral-700"
          }`}
        >
          <input
            type="checkbox"
            checked={lowStockOnly}
            onChange={(e) => setLowStockOnly(e.target.checked)}
            className="accent-amber-500"
          />
          <AlertTriangle size={13} />
          <span>Low / Out of Stock Only</span>
        </label>

        <button
          type="submit"
          className={`px-4 py-2 rounded-[6px] text-xs font-bold cursor-pointer ${
            isErp
              ? "bg-[#faedcd] hover:bg-[#ebd59f] text-[#1c1c1c]"
              : "bg-[#1c1c1c] hover:bg-black text-white"
          }`}
        >
          Search
        </button>
      </form>

      {/* Centralized Inventory Table */}
      <div
        className={`rounded-[10px] border overflow-hidden ${
          isErp ? "bg-[#1a1a1a] border-[#2a2a2a]" : "bg-white border-neutral-200 shadow-xs"
        }`}
      >
        {loading ? (
          <div className="p-10 text-center text-xs text-neutral-500">
            Loading centralized inventory...
          </div>
        ) : filteredItems.length === 0 ? (
          <div className="p-10 text-center space-y-2">
            <Package size={28} className="mx-auto text-neutral-400" />
            <p className={`text-sm font-bold ${isErp ? "text-neutral-300" : "text-neutral-700"}`}>
              No matching inventory records
            </p>
            <p className="text-xs text-neutral-500">
              Try clearing your search or switching country / branch filters.
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs border-collapse">
              <thead>
                <tr
                  className={`border-b uppercase text-[10px] font-bold tracking-wider ${
                    isErp
                      ? "bg-[#151515] border-[#2c2c2c] text-neutral-400"
                      : "bg-neutral-50 border-neutral-200 text-neutral-500"
                  }`}
                >
                  <th className="py-3 px-4">Product &amp; Bottle Size</th>
                  <th className="py-3 px-4">Countries</th>
                  <th className="py-3 px-4">Store Breakdown</th>
                  <th className="py-3 px-4 text-right">Physical</th>
                  <th className="py-3 px-4 text-right">Reserved</th>
                  <th className="py-3 px-4 text-right">Available</th>
                  <th className="py-3 px-4 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className={isErp ? "divide-y divide-[#252525]" : "divide-y divide-neutral-100"}>
                {filteredItems.map((item) => {
                  const hasLow = item.byStore.some(
                    (st) => st.availableQuantity <= st.lowStockThreshold
                  );
                  return (
                    <tr
                      key={item.key}
                      className={isErp ? "hover:bg-[#202020]" : "hover:bg-neutral-50/80"}
                    >
                      <td className="py-3 px-4">
                        <div className="flex items-center gap-2.5">
                          {item.imageUrl ? (
                            <img
                              src={item.imageUrl}
                              alt={item.productName}
                              className="w-9 h-9 rounded object-cover border border-neutral-700/30 shrink-0"
                            />
                          ) : (
                            <div className="w-9 h-9 rounded bg-neutral-800/30 flex items-center justify-center shrink-0">
                              <Package size={14} className="text-neutral-400" />
                            </div>
                          )}
                          <div className="min-w-0">
                            <div
                              className={`font-bold flex items-center gap-1.5 ${
                                isErp ? "text-white" : "text-neutral-900"
                              }`}
                            >
                              <span className="truncate max-w-[200px]">{item.productName}</span>
                              {item.variantName && (
                                <span
                                  className={`px-1.5 py-0.5 rounded text-[10px] font-mono ${
                                    isErp
                                      ? "bg-[#2b2b2b] text-[#faedcd]"
                                      : "bg-neutral-100 text-neutral-700"
                                  }`}
                                >
                                  {item.variantName}
                                </span>
                              )}
                            </div>
                            <div className="text-[10px] text-neutral-500 font-mono">
                              {item.sku} · {item.category}
                            </div>
                          </div>
                        </div>
                      </td>

                      <td className="py-3 px-4">
                        <div className="flex flex-wrap gap-1">
                          {Object.entries(item.byCountry).map(([cc, stats]) => (
                            <span
                              key={cc}
                              className={`px-2 py-0.5 rounded text-[10px] font-mono font-bold border ${
                                isErp
                                  ? "bg-[#222] border-[#333] text-neutral-200"
                                  : "bg-neutral-100 border-neutral-200 text-neutral-800"
                              }`}
                            >
                              {cc}: {stats.availableQuantity}
                            </span>
                          ))}
                        </div>
                      </td>

                      <td className="py-3 px-4">
                        <div className="flex flex-wrap gap-1.5 max-w-[320px]">
                          {item.byStore.map((st) => {
                            const out = st.availableQuantity <= 0;
                            const low = st.availableQuantity > 0 && st.availableQuantity <= st.lowStockThreshold;
                            return (
                              <span
                                key={st.storeId}
                                className={`px-2 py-0.5 rounded text-[10px] font-mono border ${
                                  out
                                    ? "bg-red-500/15 border-red-500/30 text-red-500 font-bold"
                                    : low
                                      ? "bg-amber-500/15 border-amber-500/30 text-amber-500 font-bold"
                                      : isErp
                                        ? "bg-[#161616] border-[#2e2e2e] text-neutral-300"
                                        : "bg-emerald-50 border-emerald-200 text-emerald-800"
                                }`}
                              >
                                {st.storeCode}: {st.availableQuantity}
                              </span>
                            );
                          })}
                        </div>
                      </td>

                      <td className="py-3 px-4 text-right font-mono font-bold">
                        <span className={isErp ? "text-neutral-200" : "text-neutral-800"}>
                          {item.totalPhysical}
                        </span>
                      </td>

                      <td className="py-3 px-4 text-right font-mono">
                        <span className="text-amber-500 font-semibold">{item.totalReserved}</span>
                      </td>

                      <td className="py-3 px-4 text-right font-mono font-black">
                        <span
                          className={
                            item.totalAvailable <= 0
                              ? "text-red-500"
                              : hasLow
                                ? "text-amber-500"
                                : "text-emerald-500"
                          }
                        >
                          {item.totalAvailable}
                        </span>
                      </td>

                      <td className="py-3 px-4 text-right">
                        <div className="flex items-center justify-end gap-1.5">
                          <button
                            type="button"
                            onClick={() => setDetailItem(item)}
                            className={`px-2.5 py-1.5 rounded text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer ${
                              isErp
                                ? "bg-[#262626] hover:bg-[#323232] text-neutral-200"
                                : "bg-neutral-100 hover:bg-neutral-200 text-neutral-800"
                            }`}
                          >
                            <span>Stores</span>
                            <ChevronRight size={12} />
                          </button>
                          <Link
                            href={buildTransferHref(item, selectedStoreId || item.byStore[0]?.storeId)}
                            className={`px-2.5 py-1.5 rounded text-[11px] font-bold inline-flex items-center gap-1 ${
                              isErp
                                ? "bg-[#faedcd]/15 hover:bg-[#faedcd]/25 text-[#faedcd] border border-[#faedcd]/30"
                                : "bg-[#1c1c1c] hover:bg-black text-[#faedcd]"
                            }`}
                          >
                            <ArrowLeftRight size={12} />
                            <span>Transfer</span>
                          </Link>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Store Breakdown Detail Modal */}
      {detailItem && (
        <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-xs flex items-center justify-center p-4">
          <div
            className={`rounded-[12px] w-full max-w-xl max-h-[85vh] flex flex-col overflow-hidden border shadow-2xl ${
              isErp
                ? "bg-[#1a1a1a] border-[#2e2e2e] text-white"
                : "bg-white border-neutral-200 text-neutral-900"
            }`}
          >
            <div
              className={`px-5 py-4 border-b flex items-center justify-between ${
                isErp ? "bg-[#151515] border-[#2a2a2a]" : "bg-neutral-50 border-neutral-200"
              }`}
            >
              <div>
                <h3 className="text-sm font-black">
                  {detailItem.productName}{" "}
                  {detailItem.variantName ? `(${detailItem.variantName})` : ""}
                </h3>
                <p className="text-[11px] font-mono text-neutral-500">{detailItem.sku}</p>
              </div>
              <button
                type="button"
                onClick={() => setDetailItem(null)}
                className="p-1.5 rounded hover:bg-neutral-500/20 cursor-pointer"
              >
                <X size={16} />
              </button>
            </div>

            <div className="p-5 overflow-y-auto space-y-2.5">
              {detailItem.byStore.map((st) => (
                <div
                  key={st.storeId}
                  className={`p-3 rounded-[8px] border flex items-center justify-between gap-3 ${
                    isErp ? "bg-[#141414] border-[#2a2a2a]" : "bg-neutral-50 border-neutral-200"
                  }`}
                >
                  <div>
                    <div className="text-xs font-bold flex items-center gap-2">
                      <span>{st.storeName}</span>
                      <span className="font-mono text-[10px] opacity-70">[{st.storeCode}]</span>
                    </div>
                    <div className="text-[11px] text-neutral-500">
                      {st.countryCode} · {st.regionName}
                    </div>
                  </div>

                  <div className="flex items-center gap-4 text-right font-mono text-xs">
                    <div>
                      <div className="text-[10px] text-neutral-500">Phys</div>
                      <div className="font-bold">{st.quantity}</div>
                    </div>
                    <div>
                      <div className="text-[10px] text-neutral-500">Res</div>
                      <div className="font-bold text-amber-500">{st.reservedQuantity}</div>
                    </div>
                    <div>
                      <div className="text-[10px] text-neutral-500">Avail</div>
                      <div
                        className={`font-black ${
                          st.availableQuantity <= 0
                            ? "text-red-500"
                            : st.availableQuantity <= st.lowStockThreshold
                              ? "text-amber-500"
                              : "text-emerald-500"
                        }`}
                      >
                        {st.availableQuantity}
                      </div>
                    </div>
                    <Link
                      href={buildTransferHref(detailItem, st.storeId)}
                      className={`px-2.5 py-1.5 rounded text-[11px] font-bold flex items-center gap-1 ${
                        isErp
                          ? "bg-[#faedcd] text-[#1c1c1c]"
                          : "bg-[#1c1c1c] text-[#faedcd]"
                      }`}
                    >
                      <ArrowLeftRight size={11} />
                      <span>Send</span>
                    </Link>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

function totalAvailableText(n: number) {
  return n.toLocaleString();
}
