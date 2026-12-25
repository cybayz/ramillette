"use client";

import React, { useMemo, useState } from "react";
import { Search, Check, Ban, Layers } from "lucide-react";

export interface SimpleProductOption {
  id: string;
  name: string;
  brand?: string | null;
  basePrice?: number;
  active?: boolean;
}

interface ProductScopePickerProps {
  products: SimpleProductOption[];
  includedIds: string[];
  excludedIds: string[];
  onChange: (next: { includedIds: string[]; excludedIds: string[] }) => void;
}

export function ProductScopePicker({
  products,
  includedIds,
  excludedIds,
  onChange,
}: ProductScopePickerProps) {
  const [tab, setTab] = useState<"INCLUDE" | "EXCLUDE">("INCLUDE");
  const [query, setQuery] = useState("");

  const includedSet = useMemo(() => new Set(includedIds), [includedIds]);
  const excludedSet = useMemo(() => new Set(excludedIds), [excludedIds]);

  const filteredProducts = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return products;
    return products.filter(
      (p) =>
        p.name.toLowerCase().includes(q) ||
        (p.brand && p.brand.toLowerCase().includes(q))
    );
  }, [products, query]);

  const toggleInclude = (id: string) => {
    const nextIncluded = new Set(includedIds);
    const nextExcluded = new Set(excludedIds);
    if (nextIncluded.has(id)) {
      nextIncluded.delete(id);
    } else {
      nextIncluded.add(id);
      nextExcluded.delete(id);
    }
    onChange({
      includedIds: Array.from(nextIncluded),
      excludedIds: Array.from(nextExcluded),
    });
  };

  const toggleExclude = (id: string) => {
    const nextIncluded = new Set(includedIds);
    const nextExcluded = new Set(excludedIds);
    if (nextExcluded.has(id)) {
      nextExcluded.delete(id);
    } else {
      nextExcluded.add(id);
      nextIncluded.delete(id);
    }
    onChange({
      includedIds: Array.from(nextIncluded),
      excludedIds: Array.from(nextExcluded),
    });
  };

  return (
    <div className="p-3 bg-[#fbf9f5] border border-[#e5e5e5] rounded-[8px] space-y-2.5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
        <div className="flex items-center gap-1.5 text-xs font-bold text-[#1c1c1c]">
          <Layers size={14} className="text-[#b6713e]" />
          <span>Product Eligibility (Include / Exclude)</span>
        </div>

        <div className="flex items-center gap-1.5 text-[11px]">
          <button
            type="button"
            onClick={() => setTab("INCLUDE")}
            className={`px-2.5 py-1 rounded font-bold cursor-pointer border transition-colors ${
              tab === "INCLUDE"
                ? "bg-emerald-600 text-white border-emerald-600"
                : "bg-white text-neutral-600 border-neutral-300"
            }`}
          >
            Include ({includedIds.length === 0 ? "All" : includedIds.length})
          </button>
          <button
            type="button"
            onClick={() => setTab("EXCLUDE")}
            className={`px-2.5 py-1 rounded font-bold cursor-pointer border transition-colors ${
              tab === "EXCLUDE"
                ? "bg-red-600 text-white border-red-600"
                : "bg-white text-neutral-600 border-neutral-300"
            }`}
          >
            Exclude ({excludedIds.length})
          </button>
        </div>
      </div>

      <p className="text-[11px] text-neutral-500">
        {tab === "INCLUDE"
          ? includedIds.length === 0
            ? "Leave Include empty to apply to ALL active products (minus any excluded below)."
            : `Offer applies ONLY to the ${includedIds.length} selected product(s).`
          : excludedIds.length === 0
          ? "No products excluded. Click any product below to exclude it from this combo."
          : `${excludedIds.length} product(s) excluded — they will not count toward the combo or be gifted free.`}
      </p>

      <div className="flex items-center gap-2">
        <div className="relative flex-1">
          <Search
            size={13}
            className="absolute left-2.5 top-1/2 -translate-y-1/2 text-neutral-400"
          />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search perfumes to include or exclude..."
            className="w-full text-xs pl-8 pr-3 py-1.5 bg-white border border-neutral-300 rounded focus:outline-none focus:border-[#b6713e]"
          />
        </div>
        {tab === "INCLUDE" && includedIds.length > 0 && (
          <button
            type="button"
            onClick={() => onChange({ includedIds: [], excludedIds })}
            className="px-2.5 py-1.5 text-[11px] font-semibold bg-white border border-neutral-300 rounded hover:bg-neutral-50 cursor-pointer shrink-0"
          >
            Reset to All
          </button>
        )}
        {tab === "EXCLUDE" && excludedIds.length > 0 && (
          <button
            type="button"
            onClick={() => onChange({ includedIds, excludedIds: [] })}
            className="px-2.5 py-1.5 text-[11px] font-semibold bg-white border border-neutral-300 rounded hover:bg-neutral-50 cursor-pointer shrink-0"
          >
            Clear Exclusions
          </button>
        )}
      </div>

      <div className="max-h-44 overflow-y-auto border border-neutral-200 rounded bg-white divide-y divide-neutral-100">
        {filteredProducts.length === 0 ? (
          <div className="p-3 text-center text-[11px] text-neutral-400">
            No products match &ldquo;{query}&rdquo;
          </div>
        ) : (
          filteredProducts.map((p) => {
            const isSelected =
              tab === "INCLUDE" ? includedSet.has(p.id) : excludedSet.has(p.id);
            const isOtherSelected =
              tab === "INCLUDE" ? excludedSet.has(p.id) : includedSet.has(p.id);

            return (
              <button
                key={p.id}
                type="button"
                onClick={() =>
                  tab === "INCLUDE" ? toggleInclude(p.id) : toggleExclude(p.id)
                }
                className={`w-full text-left px-3 py-2 flex items-center justify-between gap-2 text-xs hover:bg-neutral-50 cursor-pointer transition-colors ${
                  isSelected
                    ? tab === "INCLUDE"
                      ? "bg-emerald-50/70"
                      : "bg-red-50/70"
                    : ""
                }`}
              >
                <div className="min-w-0">
                  <span className="font-semibold text-[#1c1c1c] truncate block">
                    {p.name}
                  </span>
                  <span className="text-[10px] text-neutral-400">
                    {p.brand || "Ramillette"}
                    {p.basePrice !== undefined ? ` • QAR ${p.basePrice}` : ""}
                    {isOtherSelected &&
                      (tab === "INCLUDE" ? " • (Currently excluded)" : " • (Currently included)")}
                  </span>
                </div>

                <span
                  className={`w-5 h-5 rounded flex items-center justify-center border shrink-0 ${
                    isSelected
                      ? tab === "INCLUDE"
                        ? "bg-emerald-600 border-emerald-600 text-white"
                        : "bg-red-600 border-red-600 text-white"
                      : "border-neutral-300 bg-white text-transparent"
                  }`}
                >
                  {tab === "INCLUDE" ? <Check size={12} /> : <Ban size={11} />}
                </span>
              </button>
            );
          })
        )}
      </div>
    </div>
  );
}
