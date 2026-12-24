"use client";

import React, { useState, useEffect } from "react";
import { useRouter } from "next/navigation";
import {
  Sliders,
  CheckCircle2,
  Building2,
  MapPin,
  Coins,
  ShieldCheck,
  ArrowRight,
  ArrowLeft,
  Store,
  Pencil,
  Trash2,
  Power,
  X,
  Plus,
  Globe,
} from "lucide-react";
import { GoogleMapLocationPicker } from "@/components/maps/GoogleMapLocationPicker";

interface SetupCountry {
  code: string;
  name: string;
  currency: string;
  flag: string;
  taxRate: number;
}

interface SetupRegion {
  id: string;
  countryCode: string;
  name: string;
}

interface ExistingBranch {
  id: string;
  code: string;
  name: string;
  nameAr?: string | null;
  countryCode: string;
  countryName?: string;
  regionName: string;
  address?: string | null;
  latitude?: number | null;
  longitude?: number | null;
  email?: string | null;
  phone?: string | null;
  currency: string;
  taxRate: number;
  serviceAreas?: string;
  priority: number;
  isFulfillmentCenter: boolean;
  active: boolean;
  ordersCount: number;
}

export function StoreSetupWizard() {
  const router = useRouter();
  const [step, setStep] = useState(1);
  const [showWizard, setShowWizard] = useState(false);
  const [countries, setCountries] = useState<SetupCountry[]>([]);
  const [regions, setRegions] = useState<SetupRegion[]>([]);
  const [existingStores, setExistingStores] = useState<ExistingBranch[]>([]);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);

  // New branch form state
  const [selectedCountryCode, setSelectedCountryCode] = useState("QA");
  const [regionName, setRegionName] = useState("Doha");
  const [storeName, setStoreName] = useState("");
  const [storeCode, setStoreCode] = useState("");
  const [storeAddress, setStoreAddress] = useState("");
  const [storeLat, setStoreLat] = useState<number | null>(null);
  const [storeLng, setStoreLng] = useState<number | null>(null);
  const [storeServiceAreas, setStoreServiceAreas] = useState("");
  const [storePhone, setStorePhone] = useState("");
  const [storeEmail, setStoreEmail] = useState("");
  const [storeCurrency, setStoreCurrency] = useState("QAR");
  const [storeTaxRate, setStoreTaxRate] = useState(0);

  // Edit & delete state
  const [editingBranch, setEditingBranch] = useState<ExistingBranch | null>(null);
  const [editForm, setEditForm] = useState({
    name: "",
    nameAr: "",
    regionName: "",
    address: "",
    latitude: null as number | null,
    longitude: null as number | null,
    phone: "",
    email: "",
    serviceAreas: "",
    currency: "QAR",
    taxRate: 0,
    priority: 0,
    isFulfillmentCenter: true,
    active: true,
  });
  const [savingEdit, setSavingEdit] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);

  const fetchSetupData = async () => {
    try {
      const res = await fetch("/api/erp/setup");
      if (res.ok) {
        const data = await res.json();
        setCountries(data.countries || []);
        setRegions(data.regions || []);
        setExistingStores(data.stores || []);
        if ((data.stores || []).length === 0) {
          setShowWizard(true);
        }
      }
    } catch (err) {
      console.error("Setup data fetch error:", err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchSetupData();
  }, []);

  // Update defaults when country changes
  useEffect(() => {
    const c = countries.find((item) => item.code === selectedCountryCode);
    if (c) {
      setStoreCurrency(c.currency);
      setStoreTaxRate(c.taxRate);
    }
  }, [selectedCountryCode, countries]);

  const handleNext = () => {
    if (step === 1 && !selectedCountryCode) {
      alert("Please choose a Country.");
      return;
    }
    if (step === 2 && !regionName.trim()) {
      alert("Please enter a Region / Municipality name.");
      return;
    }
    if (step === 3 && (!storeName.trim() || !storeCode.trim())) {
      alert("Store Name and unique Store Code are required.");
      return;
    }
    setStep((prev) => Math.min(6, prev + 1));
  };

  const handleBack = () => {
    setStep((prev) => Math.max(1, prev - 1));
  };

  const handleCompleteSetup = async () => {
    try {
      setSubmitting(true);
      const res = await fetch("/api/erp/setup", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          countryCode: selectedCountryCode,
          regionName,
          storeName,
          storeCode,
          address: storeAddress,
          latitude: storeLat,
          longitude: storeLng,
          serviceAreas: storeServiceAreas,
          phone: storePhone,
          email: storeEmail,
          currency: storeCurrency,
          taxRate: storeTaxRate,
        }),
      });

      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to configure store");

      // Switch context to newly created store
      await fetch("/api/erp/stores/switch", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ storeId: data.store.id }),
      });

      alert(`Branch ${data.store.name} initialized successfully!`);
      setStep(1);
      setStoreName("");
      setStoreCode("");
      setStoreAddress("");
      setStoreLat(null);
      setStoreLng(null);
      setStoreServiceAreas("");
      setStorePhone("");
      setStoreEmail("");
      setShowWizard(false);
      await fetchSetupData();
      router.refresh();
    } catch (err: any) {
      alert(`Setup Error: ${err.message}`);
    } finally {
      setSubmitting(false);
    }
  };

  const openEditModal = (branch: ExistingBranch) => {
    setEditingBranch(branch);
    setEditForm({
      name: branch.name || "",
      nameAr: branch.nameAr || "",
      regionName: branch.regionName || "",
      address: branch.address || "",
      latitude: branch.latitude ?? null,
      longitude: branch.longitude ?? null,
      phone: branch.phone || "",
      email: branch.email || "",
      serviceAreas: branch.serviceAreas || "",
      currency: branch.currency || "QAR",
      taxRate: Number(branch.taxRate ?? 0),
      priority: Number(branch.priority ?? 0),
      isFulfillmentCenter: Boolean(branch.isFulfillmentCenter),
      active: Boolean(branch.active),
    });
  };

  const handleSaveEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingBranch) return;
    if (!editForm.name.trim()) {
      alert("Branch name is required.");
      return;
    }

    try {
      setSavingEdit(true);
      const res = await fetch(`/api/erp/setup/${editingBranch.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(editForm),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to update branch");

      setEditingBranch(null);
      await fetchSetupData();
      router.refresh();
    } catch (err: any) {
      alert(`Update Error: ${err.message}`);
    } finally {
      setSavingEdit(false);
    }
  };

  const handleToggleActive = async (branch: ExistingBranch) => {
    try {
      setBusyId(branch.id);
      const res = await fetch(`/api/erp/setup/${branch.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ active: !branch.active }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to update branch status");

      await fetchSetupData();
      router.refresh();
    } catch (err: any) {
      alert(`Status Error: ${err.message}`);
    } finally {
      setBusyId(null);
    }
  };

  const handleSoftDelete = async (branch: ExistingBranch) => {
    const confirmed = window.confirm(
      `Archive "${branch.name}" (${branch.code})?\n\nThis performs a soft-delete: the branch will be hidden from active ERP/pickup lists, while all ${branch.ordersCount} existing orders, invoices, stock history, and financial reports remain completely intact.`
    );
    if (!confirmed) return;

    try {
      setBusyId(branch.id);
      const res = await fetch(`/api/erp/setup/${branch.id}`, {
        method: "DELETE",
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to archive branch");

      await fetchSetupData();
      router.refresh();
    } catch (err: any) {
      alert(`Archive Error: ${err.message}`);
    } finally {
      setBusyId(null);
    }
  };

  const stepTitles = [
    "Country Selection",
    "Regional Cluster",
    "Store Name & Code",
    "Location & Contact",
    "Currency & Tax Rules",
    "Review & Launch",
  ];

  return (
    <div className="max-w-4xl mx-auto space-y-6 py-6">
      {/* Existing Branches Management */}
      <div className="bg-[#1c1c1c] border border-[#2a2a2a] rounded-[12px] p-5 shadow-xl space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <div>
            <h1 className="text-lg font-extrabold text-white tracking-tight flex items-center gap-2">
              <Store size={18} className="text-[#faedcd]" />
              <span>Branches &amp; Fulfillment Centers ({existingStores.length})</span>
            </h1>
            <p className="text-xs text-neutral-400">
              Edit branch details, configure service areas for closest-store website order routing, or archive old branches safely without affecting reports.
            </p>
          </div>
          <button
            type="button"
            onClick={() => setShowWizard((prev) => !prev)}
            className="px-3.5 py-2 rounded-[6px] bg-[#faedcd] hover:bg-[#ebd59f] text-[#1c1c1c] text-xs font-black flex items-center gap-1.5 cursor-pointer shrink-0 self-start sm:self-auto"
          >
            <Plus size={14} />
            <span>{showWizard ? "Hide New Branch Wizard" : "Add New Branch"}</span>
          </button>
        </div>

        {loading ? (
          <div className="text-xs text-neutral-500 py-6 text-center">Loading branches...</div>
        ) : existingStores.length === 0 ? (
          <div className="text-xs text-neutral-500 py-6 text-center border border-dashed border-[#303030] rounded-[8px]">
            No active branches configured yet. Use the wizard below to initialize your first branch.
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {existingStores.map((branch) => {
              const flag =
                countries.find((c) => c.code === branch.countryCode)?.flag || "🌍";
              return (
                <div
                  key={branch.id}
                  className={`p-4 rounded-[10px] border transition-colors ${
                    branch.active
                      ? "bg-[#161616] border-[#2c2c2c]"
                      : "bg-[#141414] border-[#262626] opacity-75"
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="text-sm font-bold text-white truncate">
                          {flag} {branch.name}
                        </span>
                        <span className="px-1.5 py-0.5 rounded bg-[#262626] text-[10px] font-mono font-bold text-[#faedcd]">
                          {branch.code}
                        </span>
                        <span
                          className={`px-1.5 py-0.5 rounded text-[10px] font-bold ${
                            branch.active
                              ? "bg-emerald-500/15 text-emerald-400 border border-emerald-500/30"
                              : "bg-amber-500/15 text-amber-400 border border-amber-500/30"
                          }`}
                        >
                          {branch.active ? "Active" : "Paused"}
                        </span>
                      </div>
                      <p className="text-[11px] text-neutral-400 mt-1">
                        {branch.countryName || branch.countryCode} · {branch.regionName} ·{" "}
                        <span className="font-mono">{branch.currency}</span> · Priority:{" "}
                        <strong className="text-neutral-200">{branch.priority}</strong>
                      </p>
                    </div>
                  </div>

                  {branch.address && (
                    <p className="text-[11px] text-neutral-500 mt-2 truncate">
                      {branch.address}
                    </p>
                  )}
                  {branch.latitude !== null &&
                    branch.latitude !== undefined &&
                    branch.longitude !== null &&
                    branch.longitude !== undefined && (
                      <p className="text-[10px] font-mono text-emerald-400 mt-1">
                        📍 GPS: {branch.latitude.toFixed(5)}, {branch.longitude.toFixed(5)}
                      </p>
                    )}

                  <div className="mt-2.5 flex flex-wrap items-center gap-1.5 text-[10px]">
                    <span className="px-2 py-0.5 rounded bg-[#222222] text-neutral-300 border border-[#303030]">
                      {branch.isFulfillmentCenter ? "Online Fulfillment Enabled" : "POS Only"}
                    </span>
                    <span className="px-2 py-0.5 rounded bg-[#222222] text-neutral-400 border border-[#303030]">
                      {branch.ordersCount} linked order{branch.ordersCount === 1 ? "" : "s"}
                    </span>
                    {branch.serviceAreas ? (
                      <span className="px-2 py-0.5 rounded bg-[#222222] text-[#faedcd]/90 border border-[#383838] flex items-center gap-1">
                        <Globe size={10} />
                        <span>Zones: {branch.serviceAreas}</span>
                      </span>
                    ) : (
                      <span className="px-2 py-0.5 rounded bg-[#1d1d1d] text-neutral-500 border border-[#2a2a2a]">
                        Default country-wide fallback
                      </span>
                    )}
                  </div>

                  <div className="mt-3 pt-2.5 border-t border-[#252525] flex items-center justify-end gap-2">
                    <button
                      type="button"
                      onClick={() => openEditModal(branch)}
                      disabled={busyId === branch.id}
                      className="px-2.5 py-1.5 rounded bg-[#262626] hover:bg-[#333333] text-[11px] font-bold text-neutral-200 flex items-center gap-1 cursor-pointer disabled:opacity-50"
                    >
                      <Pencil size={12} />
                      <span>Edit</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => handleToggleActive(branch)}
                      disabled={busyId === branch.id}
                      className="px-2.5 py-1.5 rounded bg-[#262626] hover:bg-[#333333] text-[11px] font-bold text-neutral-200 flex items-center gap-1 cursor-pointer disabled:opacity-50"
                    >
                      <Power size={12} />
                      <span>{branch.active ? "Pause" : "Activate"}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => handleSoftDelete(branch)}
                      disabled={busyId === branch.id}
                      className="px-2.5 py-1.5 rounded bg-red-500/10 hover:bg-red-500/20 border border-red-500/25 text-[11px] font-bold text-red-400 flex items-center gap-1 cursor-pointer disabled:opacity-50"
                    >
                      <Trash2 size={12} />
                      <span>Archive</span>
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Add New Branch Wizard */}
      {showWizard && (
        <div className="max-w-2xl mx-auto space-y-6">
          {/* Header */}
          <div className="text-center space-y-1">
            <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-[#faedcd]/10 border border-[#faedcd]/20 text-[#faedcd] text-xs font-mono font-bold">
              <Sliders size={13} />
              <span>Branch Initialization Wizard</span>
            </div>
            <h2 className="text-2xl font-black text-white">Configure Physical Store Branch</h2>
            <p className="text-xs text-neutral-400">
              Step {step} of 6: {stepTitles[step - 1]}
            </p>
          </div>

      {/* Progress Bar */}
      <div className="flex gap-1.5">
        {[1, 2, 3, 4, 5, 6].map((i) => (
          <div
            key={i}
            className={`h-1.5 flex-1 rounded-full transition-all ${
              i <= step ? "bg-[#faedcd]" : "bg-[#282828]"
            }`}
          />
        ))}
      </div>

      {/* Step Card */}
      <div className="bg-[#1c1c1c] border border-[#2a2a2a] rounded-[10px] p-6 shadow-xl space-y-5">
        {/* STEP 1: Country */}
        {step === 1 && (
          <div className="space-y-4">
            <div>
              <h3 className="text-sm font-bold text-white mb-1">Select Store Country:</h3>
              <p className="text-xs text-neutral-400">
                Determines national catalog availability, base currency, and cross-border protection.
              </p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              {countries.map((c) => (
                <button
                  key={c.code}
                  onClick={() => setSelectedCountryCode(c.code)}
                  className={`p-4 rounded-[8px] border text-left flex flex-col justify-between gap-3 transition-all cursor-pointer ${
                    selectedCountryCode === c.code
                      ? "bg-[#faedcd]/15 border-[#faedcd] text-white"
                      : "bg-[#222222] border-[#2e2e2e] text-neutral-400 hover:text-white"
                  }`}
                >
                  <span className="text-3xl">{c.flag}</span>
                  <div>
                    <span className="font-bold text-sm block text-white">{c.name}</span>
                    <span className="text-xs text-neutral-400 font-mono">{c.currency}</span>
                  </div>
                </button>
              ))}
            </div>
          </div>
        )}

        {/* STEP 2: Region */}
        {step === 2 && (
          <div className="space-y-4">
            <div>
              <h3 className="text-sm font-bold text-white mb-1">Define Store Region / Municipality:</h3>
              <p className="text-xs text-neutral-400">
                Used by the online order router to assign fulfillment to the closest store.
              </p>
            </div>

            <div className="space-y-2">
              <label className="text-xs font-bold text-neutral-300 block">Region Name:</label>
              <input
                type="text"
                value={regionName}
                onChange={(e) => setRegionName(e.target.value)}
                placeholder="e.g. Doha, Al Rayyan, Abu Dhabi, Downtown Dubai"
                className="w-full bg-[#242424] border border-[#383838] rounded-[6px] px-3.5 py-2.5 text-xs text-white"
              />
            </div>
          </div>
        )}

        {/* STEP 3: Store Name & Unique Code */}
        {step === 3 && (
          <div className="space-y-4">
            <div>
              <h3 className="text-sm font-bold text-white mb-1">Store Name & Code:</h3>
              <p className="text-xs text-neutral-400">
                The store code is stamped on receipts, POS order numbers, and stock ledger events.
              </p>
            </div>

            <div className="space-y-3">
              <div>
                <label className="text-xs font-bold text-neutral-300 block mb-1">Store Name:</label>
                <input
                  type="text"
                  value={storeName}
                  onChange={(e) => setStoreName(e.target.value)}
                  placeholder="e.g. Ramillette Place Vendôme Boutique"
                  className="w-full bg-[#242424] border border-[#383838] rounded-[6px] px-3.5 py-2.5 text-xs text-white"
                />
              </div>

              <div>
                <label className="text-xs font-bold text-neutral-300 block mb-1">
                  Store Code (Unique Identifier):
                </label>
                <input
                  type="text"
                  value={storeCode}
                  onChange={(e) => setStoreCode(e.target.value.toUpperCase())}
                  placeholder="e.g. DOH-003, DXB-002"
                  className="w-full bg-[#242424] border border-[#383838] rounded-[6px] px-3.5 py-2.5 text-xs text-white font-mono font-bold"
                />
              </div>
            </div>
          </div>
        )}

        {/* STEP 4: Physical Address & Contact */}
        {step === 4 && (
          <div className="space-y-4">
            <div>
              <h3 className="text-sm font-bold text-white mb-1">Address & Contact Info:</h3>
              <p className="text-xs text-neutral-400">
                Printed on customer thermal receipts and used for courier handoff.
              </p>
            </div>

            <div className="space-y-3">
              <div>
                <label className="text-xs font-bold text-neutral-300 block mb-1">Physical Address:</label>
                <input
                  type="text"
                  value={storeAddress}
                  onChange={(e) => setStoreAddress(e.target.value)}
                  placeholder="e.g. Ground Floor, Canal Walk, Place Vendôme Mall, Lusail"
                  className="w-full bg-[#242424] border border-[#383838] rounded-[6px] px-3.5 py-2.5 text-xs text-white"
                />
              </div>

              <div>
                <label className="text-xs font-bold text-neutral-300 block mb-1">
                  Service Areas / Covered Cities (comma-separated, optional):
                </label>
                <input
                  type="text"
                  value={storeServiceAreas}
                  onChange={(e) => setStoreServiceAreas(e.target.value)}
                  placeholder="e.g. Lusail, West Bay, The Pearl, Doha"
                  className="w-full bg-[#242424] border border-[#383838] rounded-[6px] px-3.5 py-2.5 text-xs text-white"
                />
                <p className="text-[11px] text-neutral-500 mt-1">
                  Website orders from these areas will automatically route to this branch first.
                </p>
              </div>

              <div>
                <label className="text-xs font-bold text-neutral-300 block mb-1.5">
                  Store GPS Coordinates (Used for Distance-Based Delivery):
                </label>
                <GoogleMapLocationPicker
                  theme="dark"
                  countryBias={selectedCountryCode}
                  latitude={storeLat}
                  longitude={storeLng}
                  heightClass="h-44"
                  allowManualCoords
                  onChange={(loc) => {
                    setStoreLat(loc.latitude);
                    setStoreLng(loc.longitude);
                    if (!storeAddress.trim() && loc.formattedAddress) {
                      setStoreAddress(loc.formattedAddress);
                    }
                  }}
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="text-xs font-bold text-neutral-300 block mb-1">Branch Phone:</label>
                  <input
                    type="text"
                    value={storePhone}
                    onChange={(e) => setStorePhone(e.target.value)}
                    placeholder="+974 4400 1122"
                    className="w-full bg-[#242424] border border-[#383838] rounded-[6px] px-3.5 py-2.5 text-xs text-white"
                  />
                </div>

                <div>
                  <label className="text-xs font-bold text-neutral-300 block mb-1">Branch Email:</label>
                  <input
                    type="email"
                    value={storeEmail}
                    onChange={(e) => setStoreEmail(e.target.value)}
                    placeholder="vendome@ramillette.com"
                    className="w-full bg-[#242424] border border-[#383838] rounded-[6px] px-3.5 py-2.5 text-xs text-white"
                  />
                </div>
              </div>
            </div>
          </div>
        )}

        {/* STEP 5: Currency & Tax */}
        {step === 5 && (
          <div className="space-y-4">
            <div>
              <h3 className="text-sm font-bold text-white mb-1">Currency & Tax Configuration:</h3>
              <p className="text-xs text-neutral-400">
                Inherited from country settings, customizable per physical branch.
              </p>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="text-xs font-bold text-neutral-300 block mb-1">Branch Currency:</label>
                <input
                  type="text"
                  value={storeCurrency}
                  onChange={(e) => setStoreCurrency(e.target.value.toUpperCase())}
                  className="w-full bg-[#242424] border border-[#383838] rounded-[6px] px-3.5 py-2.5 text-xs text-white font-mono font-bold"
                />
              </div>

              <div>
                <label className="text-xs font-bold text-neutral-300 block mb-1">Tax / VAT Rate (%):</label>
                <input
                  type="number"
                  value={storeTaxRate}
                  onChange={(e) => setStoreTaxRate(Number(e.target.value))}
                  className="w-full bg-[#242424] border border-[#383838] rounded-[6px] px-3.5 py-2.5 text-xs text-white font-mono font-bold"
                />
              </div>
            </div>
          </div>
        )}

        {/* STEP 6: Review & Launch */}
        {step === 6 && (
          <div className="space-y-4">
            <div>
              <h3 className="text-sm font-bold text-white mb-1">Review Branch Setup:</h3>
              <p className="text-xs text-neutral-400">
                Confirm configurations. Initial store inventory will be automatically seeded from the central catalog.
              </p>
            </div>

            <div className="p-4 bg-[#181818] border border-[#2b2b2b] rounded-[8px] space-y-2 text-xs">
              <div className="flex justify-between">
                <span className="text-neutral-400">Country:</span>
                <strong className="text-white">{selectedCountryCode}</strong>
              </div>
              <div className="flex justify-between">
                <span className="text-neutral-400">Region:</span>
                <strong className="text-white">{regionName}</strong>
              </div>
              <div className="flex justify-between">
                <span className="text-neutral-400">Store Name:</span>
                <strong className="text-white">{storeName}</strong>
              </div>
              <div className="flex justify-between">
                <span className="text-neutral-400">Store Code:</span>
                <strong className="text-white font-mono">{storeCode}</strong>
              </div>
              <div className="flex justify-between">
                <span className="text-neutral-400">Currency:</span>
                <strong className="text-white font-mono">{storeCurrency}</strong>
              </div>
              <div className="flex justify-between">
                <span className="text-neutral-400">VAT Rate:</span>
                <strong className="text-white">{storeTaxRate}%</strong>
              </div>
              <div className="flex justify-between">
                <span className="text-neutral-400">Physical Address:</span>
                <strong className="text-white truncate max-w-xs">{storeAddress || "N/A"}</strong>
              </div>
              <div className="flex justify-between">
                <span className="text-neutral-400">Service Areas:</span>
                <strong className="text-white truncate max-w-xs">{storeServiceAreas || "Country-wide"}</strong>
              </div>
            </div>
          </div>
        )}

        {/* Navigation Buttons */}
        <div className="flex justify-between items-center pt-3 border-t border-[#2a2a2a]">
          {step > 1 ? (
            <button
              onClick={handleBack}
              className="px-4 py-2 rounded-[6px] bg-[#242424] hover:bg-[#2c2c2c] text-xs font-bold text-neutral-300 flex items-center gap-1.5 cursor-pointer"
            >
              <ArrowLeft size={14} />
              <span>Back</span>
            </button>
          ) : (
            <div />
          )}

          {step < 6 ? (
            <button
              onClick={handleNext}
              className="px-5 py-2 rounded-[6px] bg-[#faedcd] hover:bg-[#ebd59f] text-[#1c1c1c] text-xs font-black flex items-center gap-1.5 cursor-pointer shadow-sm"
            >
              <span>Continue</span>
              <ArrowRight size={14} />
            </button>
          ) : (
            <button
              onClick={handleCompleteSetup}
              disabled={submitting}
              className="px-6 py-2.5 rounded-[6px] bg-emerald-500 hover:bg-emerald-400 text-black text-xs font-black flex items-center gap-2 cursor-pointer shadow-sm disabled:opacity-50"
            >
              <CheckCircle2 size={16} />
              <span>{submitting ? "Initializing Branch..." : "Launch Branch & Seed Stock"}</span>
            </button>
          )}
        </div>
        </div>
        </div>
      )}

      {/* Edit Branch Modal */}
      {editingBranch && (
        <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-[#1a1a1a] border border-[#2f2f2f] rounded-[12px] w-full max-w-lg max-h-[90vh] overflow-y-auto p-5 shadow-2xl space-y-4">
            <div className="flex items-center justify-between border-b border-[#2a2a2a] pb-3">
              <div>
                <h3 className="text-sm font-black text-white">
                  Edit Branch: {editingBranch.name} ({editingBranch.code})
                </h3>
                <p className="text-[11px] text-neutral-400">
                  Update branch contact details, routing service areas, and priority.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setEditingBranch(null)}
                className="p-1.5 rounded bg-[#242424] text-neutral-400 hover:text-white cursor-pointer"
              >
                <X size={16} />
              </button>
            </div>

            <form onSubmit={handleSaveEdit} className="space-y-3">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="text-[11px] font-bold text-neutral-300 block mb-1">
                    Branch Name *
                  </label>
                  <input
                    type="text"
                    required
                    value={editForm.name}
                    onChange={(e) => setEditForm({ ...editForm, name: e.target.value })}
                    className="w-full bg-[#242424] border border-[#383838] rounded-[6px] px-3 py-2 text-xs text-white"
                  />
                </div>
                <div>
                  <label className="text-[11px] font-bold text-neutral-300 block mb-1">
                    Arabic Name
                  </label>
                  <input
                    type="text"
                    value={editForm.nameAr}
                    onChange={(e) => setEditForm({ ...editForm, nameAr: e.target.value })}
                    className="w-full bg-[#242424] border border-[#383838] rounded-[6px] px-3 py-2 text-xs text-white"
                    dir="rtl"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="text-[11px] font-bold text-neutral-300 block mb-1">
                    Region / City
                  </label>
                  <input
                    type="text"
                    value={editForm.regionName}
                    onChange={(e) => setEditForm({ ...editForm, regionName: e.target.value })}
                    className="w-full bg-[#242424] border border-[#383838] rounded-[6px] px-3 py-2 text-xs text-white"
                  />
                </div>
                <div>
                  <label className="text-[11px] font-bold text-neutral-300 block mb-1">
                    Routing Priority (Higher = Preferred)
                  </label>
                  <input
                    type="number"
                    value={editForm.priority}
                    onChange={(e) =>
                      setEditForm({ ...editForm, priority: Number(e.target.value) || 0 })
                    }
                    className="w-full bg-[#242424] border border-[#383838] rounded-[6px] px-3 py-2 text-xs text-white font-mono"
                  />
                </div>
              </div>

              <div>
                <label className="text-[11px] font-bold text-neutral-300 block mb-1">
                  Service Areas / Covered Zones (comma-separated)
                </label>
                <input
                  type="text"
                  value={editForm.serviceAreas}
                  onChange={(e) => setEditForm({ ...editForm, serviceAreas: e.target.value })}
                  placeholder="e.g. Wakra, Al Wakrah, Doha, Lusail"
                  className="w-full bg-[#242424] border border-[#383838] rounded-[6px] px-3 py-2 text-xs text-white"
                />
                <p className="text-[10px] text-neutral-500 mt-1">
                  Used to auto-assign website orders in {editingBranch.countryCode} to the closest branch.
                </p>
              </div>

              <div>
                <label className="text-[11px] font-bold text-neutral-300 block mb-1">
                  Physical Address
                </label>
                <input
                  type="text"
                  value={editForm.address}
                  onChange={(e) => setEditForm({ ...editForm, address: e.target.value })}
                  className="w-full bg-[#242424] border border-[#383838] rounded-[6px] px-3 py-2 text-xs text-white"
                />
              </div>

              <div>
                <label className="text-[11px] font-bold text-neutral-300 block mb-1.5">
                  Store GPS Location (for Distance Delivery Fee)
                </label>
                <GoogleMapLocationPicker
                  theme="dark"
                  countryBias={editingBranch.countryCode}
                  latitude={editForm.latitude}
                  longitude={editForm.longitude}
                  heightClass="h-44"
                  allowManualCoords
                  onChange={(loc) =>
                    setEditForm((prev) => ({
                      ...prev,
                      latitude: loc.latitude,
                      longitude: loc.longitude,
                    }))
                  }
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="text-[11px] font-bold text-neutral-300 block mb-1">
                    Phone
                  </label>
                  <input
                    type="text"
                    value={editForm.phone}
                    onChange={(e) => setEditForm({ ...editForm, phone: e.target.value })}
                    className="w-full bg-[#242424] border border-[#383838] rounded-[6px] px-3 py-2 text-xs text-white"
                  />
                </div>
                <div>
                  <label className="text-[11px] font-bold text-neutral-300 block mb-1">
                    Email
                  </label>
                  <input
                    type="email"
                    value={editForm.email}
                    onChange={(e) => setEditForm({ ...editForm, email: e.target.value })}
                    className="w-full bg-[#242424] border border-[#383838] rounded-[6px] px-3 py-2 text-xs text-white"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="text-[11px] font-bold text-neutral-300 block mb-1">
                    Currency
                  </label>
                  <input
                    type="text"
                    value={editForm.currency}
                    onChange={(e) =>
                      setEditForm({ ...editForm, currency: e.target.value.toUpperCase() })
                    }
                    className="w-full bg-[#242424] border border-[#383838] rounded-[6px] px-3 py-2 text-xs text-white font-mono"
                  />
                </div>
                <div>
                  <label className="text-[11px] font-bold text-neutral-300 block mb-1">
                    Tax / VAT Rate (%)
                  </label>
                  <input
                    type="number"
                    step="0.01"
                    value={editForm.taxRate}
                    onChange={(e) =>
                      setEditForm({ ...editForm, taxRate: Number(e.target.value) || 0 })
                    }
                    className="w-full bg-[#242424] border border-[#383838] rounded-[6px] px-3 py-2 text-xs text-white font-mono"
                  />
                </div>
              </div>

              <div className="flex flex-wrap gap-4 pt-1">
                <label className="flex items-center gap-2 text-xs text-neutral-300 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={editForm.isFulfillmentCenter}
                    onChange={(e) =>
                      setEditForm({ ...editForm, isFulfillmentCenter: e.target.checked })
                    }
                    className="accent-[#faedcd]"
                  />
                  <span>Fulfillment Center (Accepts Online Orders)</span>
                </label>

                <label className="flex items-center gap-2 text-xs text-neutral-300 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={editForm.active}
                    onChange={(e) => setEditForm({ ...editForm, active: e.target.checked })}
                    className="accent-emerald-500"
                  />
                  <span>Branch Active</span>
                </label>
              </div>

              <div className="flex items-center justify-end gap-2 pt-3 border-t border-[#2a2a2a]">
                <button
                  type="button"
                  onClick={() => setEditingBranch(null)}
                  className="px-4 py-2 rounded-[6px] bg-[#242424] hover:bg-[#2c2c2c] text-xs font-bold text-neutral-300 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={savingEdit}
                  className="px-4 py-2 rounded-[6px] bg-[#faedcd] hover:bg-[#ebd59f] text-[#1c1c1c] text-xs font-black cursor-pointer disabled:opacity-50"
                >
                  {savingEdit ? "Saving..." : "Save Branch Changes"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
