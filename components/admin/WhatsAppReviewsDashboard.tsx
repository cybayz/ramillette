"use client";

import React, { useState, useEffect, useCallback } from "react";
import Link from "next/link";
import {
  MessageSquare,
  Search,
  RefreshCw,
  Send,
  Gift,
  CheckCircle2,
  Clock,
  AlertCircle,
  ExternalLink,
  Loader2,
  Settings,
  X,
  Ticket,
  Sparkles,
} from "lucide-react";

interface WhatsAppReviewOrder {
  id: string;
  orderNumber: string;
  source: "WEBSITE" | "POS";
  country: string;
  currency: string;
  total: number;
  customerName: string;
  customerPhone: string;
  customerEmail: string;
  productSummary: string;
  deliveredAt: string | null;
  createdAt: string;
  reviewWhatsappStatus: string | null;
  reviewWhatsappScheduledFor: string | null;
  reviewWhatsappSentAt: string | null;
  reviewWhatsappDeliveredAt: string | null;
  reviewWhatsappMessageId: string | null;
  reviewWhatsappError: string | null;
  reviewCouponCode: string | null;
  reviewCouponWhatsappStatus: string | null;
  reviewCouponSentAt: string | null;
  reviewCouponMessageId: string | null;
  reviewCouponWhatsappError: string | null;
}

interface CountsSummary {
  total: number;
  scheduled: number;
  sent: number;
  delivered: number;
  failed: number;
  skipped: number;
  couponsSent: number;
}

interface CouponConfigDefaults {
  templateName: string;
  languageCode: string;
  parameterFormat: "NAMED" | "POSITIONAL";
  templateVars: string[];
  defaultDiscountPercent: string;
  hasCredentials: boolean;
  wabaId: string;
}

interface MetaTemplateItem {
  id: string;
  name: string;
  status: string;
  category: string;
  language: string;
  parameterFormat: "NAMED" | "POSITIONAL";
  bodyText: string;
  headerText: string;
  variables: string[];
}

const STATUS_BADGE_MAP: Record<string, string> = {
  SCHEDULED: "bg-amber-100 text-amber-800 border-amber-200",
  SENT: "bg-blue-100 text-blue-800 border-blue-200",
  DELIVERED: "bg-emerald-100 text-emerald-800 border-emerald-200",
  READ: "bg-emerald-200 text-emerald-900 border-emerald-300",
  FAILED: "bg-red-100 text-red-800 border-red-200",
  SKIPPED: "bg-neutral-100 text-neutral-600 border-neutral-200",
};

function formatDateTime(iso: string | null): string {
  if (!iso) return "—";
  return new Date(iso).toLocaleString("en-GB", {
    day: "2-digit",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
  });
}

function generateSuggestedCode(orderNumber: string): string {
  const cleanSuffix = orderNumber.replace(/[^A-Z0-9]/gi, "").slice(-4).toUpperCase() || "QA";
  const rand = Math.random().toString(36).substring(2, 6).toUpperCase();
  return `REV-${cleanSuffix}-${rand}`;
}

export function WhatsAppReviewsDashboard() {
  const [orders, setOrders] = useState<WhatsAppReviewOrder[]>([]);
  const [counts, setCounts] = useState<CountsSummary>({
    total: 0,
    scheduled: 0,
    sent: 0,
    delivered: 0,
    failed: 0,
    skipped: 0,
    couponsSent: 0,
  });
  const [couponDefaults, setCouponDefaults] = useState<CouponConfigDefaults>({
    templateName: "",
    languageCode: "en",
    parameterFormat: "NAMED",
    templateVars: ["customer_name", "coupon_code", "discount_percent"],
    defaultDiscountPercent: "10",
    hasCredentials: false,
    wabaId: "",
  });

  const [loading, setLoading] = useState(true);
  const [statusFilter, setStatusFilter] = useState("ALL");
  const [scope, setScope] = useState<"tracked" | "all_delivered">("tracked");
  const [searchQuery, setSearchQuery] = useState("");
  const [resendingId, setResendingId] = useState<string | null>(null);
  const [runningQueue, setRunningQueue] = useState(false);
  const [bannerMessage, setBannerMessage] = useState<{
    type: "success" | "error";
    text: string;
  } | null>(null);

  // Send Coupon Modal State
  const [couponModalOrder, setCouponModalOrder] = useState<WhatsAppReviewOrder | null>(null);
  const [couponCode, setCouponCode] = useState("");
  const [discountType, setDiscountType] = useState<"PERCENTAGE" | "FIXED_AMOUNT">("PERCENTAGE");
  const [discountValue, setDiscountValue] = useState("10");
  const [minimumOrder, setMinimumOrder] = useState("");
  const [usageLimit, setUsageLimit] = useState("1");
  const [expiryDays, setExpiryDays] = useState("30");
  const [tplName, setTplName] = useState("");
  const [tplLanguage, setTplLanguage] = useState("en");
  const [tplFormat, setTplFormat] = useState<"NAMED" | "POSITIONAL">("NAMED");
  const [tplVars, setTplVars] = useState("customer_name, coupon_code, discount_percent");
  const [deliveryMode, setDeliveryMode] = useState<"TEMPLATE" | "SERVICE_WINDOW_TEXT">("TEMPLATE");
  const [saveAsDefaultTpl, setSaveAsDefaultTpl] = useState(true);
  const [sendingCoupon, setSendingCoupon] = useState(false);
  const [modalError, setModalError] = useState<string | null>(null);

  // Meta templates cache inside modal
  const [metaTemplates, setMetaTemplates] = useState<MetaTemplateItem[]>([]);
  const [loadingTemplates, setLoadingTemplates] = useState(false);
  const [selectedPreview, setSelectedPreview] = useState<MetaTemplateItem | null>(null);

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams({
        status: statusFilter,
        scope,
      });
      if (searchQuery.trim()) params.set("q", searchQuery.trim());

      const res = await fetch(`/api/admin/whatsapp/reviews?${params.toString()}`);
      const data = await res.json();
      if (res.ok && data.success) {
        setOrders(data.orders || []);
        if (data.counts) setCounts(data.counts);
        if (data.couponConfig) setCouponDefaults(data.couponConfig);
      }
    } catch (err) {
      console.error("Failed to fetch WhatsApp reviews:", err);
    } finally {
      setLoading(false);
    }
  }, [statusFilter, scope, searchQuery]);

  useEffect(() => {
    loadData();
  }, [statusFilter, scope]);

  const handleSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    loadData();
  };

  const handleRunDueQueue = async () => {
    setRunningQueue(true);
    setBannerMessage(null);
    try {
      const res = await fetch("/api/cron/whatsapp-feedback", { method: "POST" });
      const data = await res.json();
      if (res.ok) {
        setBannerMessage({
          type: "success",
          text: `Processed ${data.checked || 0} scheduled message(s): ${data.sent || 0} sent, ${data.failed || 0} failed.`,
        });
        await loadData();
      } else {
        setBannerMessage({ type: "error", text: data.error || "Failed to process queue" });
      }
    } catch (err: any) {
      setBannerMessage({ type: "error", text: err?.message || "Network error" });
    } finally {
      setRunningQueue(false);
    }
  };

  const handleResendReview = async (ord: WhatsAppReviewOrder) => {
    setResendingId(ord.id);
    setBannerMessage(null);
    try {
      const res = await fetch(`/api/admin/whatsapp/reviews/${ord.id}/resend`, {
        method: "POST",
      });
      const data = await res.json();
      if (res.ok && data.success) {
        setBannerMessage({
          type: "success",
          text: `Review request sent to ${ord.customerName} (${ord.customerPhone})!`,
        });
      } else {
        setBannerMessage({
          type: "error",
          text: data.error || "Failed to send review request",
        });
      }
      await loadData();
    } catch (err: any) {
      setBannerMessage({ type: "error", text: err?.message || "Network error" });
    } finally {
      setResendingId(null);
    }
  };

  const handleFetchTemplates = async () => {
    setLoadingTemplates(true);
    setModalError(null);
    try {
      const res = await fetch("/api/admin/whatsapp/templates", { method: "GET" });
      const data = await res.json();
      if (!res.ok || !data.success) {
        setModalError(data.error || "Failed to load templates from Meta");
        return;
      }
      const list: MetaTemplateItem[] = Array.isArray(data.templates) ? data.templates : [];
      setMetaTemplates(list);
      const match =
        list.find((t) => t.name === tplName && t.language === tplLanguage) ||
        list.find((t) => t.name === tplName);
      if (match) setSelectedPreview(match);
    } catch (err: any) {
      setModalError(err?.message || "Network error fetching templates");
    } finally {
      setLoadingTemplates(false);
    }
  };

  const openCouponModal = (ord: WhatsAppReviewOrder) => {
    setCouponModalOrder(ord);
    setCouponCode(ord.reviewCouponCode || generateSuggestedCode(ord.orderNumber));
    setDiscountType("PERCENTAGE");
    setDiscountValue(couponDefaults.defaultDiscountPercent || "10");
    setMinimumOrder("");
    setUsageLimit("1");
    setExpiryDays("30");
    setTplName(couponDefaults.templateName || "");
    setTplLanguage(couponDefaults.languageCode || "en");
    setTplFormat(couponDefaults.parameterFormat || "NAMED");
    setTplVars((couponDefaults.templateVars || []).join(", "));
    setDeliveryMode("TEMPLATE");
    setModalError(null);
    setSelectedPreview(null);
    if (metaTemplates.length === 0 && couponDefaults.hasCredentials) {
      void handleFetchTemplates();
    }
  };

  const handleSelectCouponTemplate = (compositeKey: string) => {
    const picked = metaTemplates.find((t) => `${t.name}:::${t.language}` === compositeKey);
    if (!picked) return;
    setSelectedPreview(picked);
    setTplName(picked.name);
    setTplLanguage(picked.language);
    setTplFormat(picked.parameterFormat);
    setTplVars(picked.variables.join(", "));
  };

  const handleSubmitSendCoupon = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!couponModalOrder) return;

    setSendingCoupon(true);
    setModalError(null);
    try {
      const res = await fetch(`/api/admin/whatsapp/reviews/${couponModalOrder.id}/send-coupon`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          couponCode,
          discountType,
          discountValue: Number(discountValue),
          minimumOrder: minimumOrder ? Number(minimumOrder) : null,
          usageLimit: usageLimit ? Number(usageLimit) : 1,
          expiryDays: expiryDays ? Number(expiryDays) : 30,
          deliveryMode,
          templateName: tplName,
          languageCode: tplLanguage,
          parameterFormat: tplFormat,
          templateVars: tplVars,
          saveAsDefaultTemplate: saveAsDefaultTpl,
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        setModalError(data.error || "Failed to send coupon");
        await loadData();
        return;
      }

      setBannerMessage({
        type: "success",
        text: data.message || `Coupon ${data.couponCode} created & sent via WhatsApp!`,
      });
      setCouponModalOrder(null);
      await loadData();
    } catch (err: any) {
      setModalError(err?.message || "Network error sending coupon");
    } finally {
      setSendingCoupon(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-extrabold text-[#1c1c1c] flex items-center gap-2.5">
            <MessageSquare size={22} className="text-emerald-600" />
            <span>WhatsApp Reviews &amp; Reward Coupons</span>
          </h1>
          <p className="text-xs text-neutral-500 mt-1">
            Track post-delivery WhatsApp review requests, delivery statuses, and manually create &amp; send single-use reward coupons once a customer posts a review.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={handleRunDueQueue}
            disabled={runningQueue}
            className="h-9 px-3.5 text-xs font-semibold bg-white border border-[#e5e5e5] rounded-[6px] hover:bg-neutral-50 inline-flex items-center gap-1.5 cursor-pointer text-[#1c1c1c]"
          >
            {runningQueue ? (
              <Loader2 size={13} className="animate-spin text-emerald-600" />
            ) : (
              <Clock size={13} className="text-emerald-600" />
            )}
            <span>{runningQueue ? "Processing..." : "Process Due Queue"}</span>
          </button>

          <Link
            href="/admin/settings#whatsapp-settings-section"
            className="h-9 px-3.5 text-xs font-semibold bg-[#1c1c1c] text-white rounded-[6px] hover:bg-[#333] inline-flex items-center gap-1.5"
          >
            <Settings size={13} className="text-[#faedcd]" />
            <span>WhatsApp Settings</span>
          </Link>
        </div>
      </div>

      {bannerMessage && (
        <div
          className={`p-3.5 rounded-lg text-xs border flex items-center justify-between ${
            bannerMessage.type === "success"
              ? "bg-emerald-50 border-emerald-200 text-emerald-900"
              : "bg-red-50 border-red-200 text-red-900"
          }`}
        >
          <div className="flex items-center gap-2">
            {bannerMessage.type === "success" ? (
              <CheckCircle2 size={15} className="text-emerald-600 shrink-0" />
            ) : (
              <AlertCircle size={15} className="text-red-600 shrink-0" />
            )}
            <span>{bannerMessage.text}</span>
          </div>
          <button
            type="button"
            onClick={() => setBannerMessage(null)}
            className="font-bold ml-2 opacity-70 hover:opacity-100 cursor-pointer"
          >
            ×
          </button>
        </div>
      )}

      {/* KPI Cards */}
      <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-3">
        <div className="bg-white p-4 rounded-[8px] border border-[#e5e5e5]">
          <span className="text-[10px] font-bold uppercase text-neutral-400 block">
            Total Tracked
          </span>
          <span className="text-xl font-black text-[#1c1c1c] mt-1 block">{counts.total}</span>
        </div>
        <div className="bg-white p-4 rounded-[8px] border border-[#e5e5e5]">
          <span className="text-[10px] font-bold uppercase text-amber-600 block">
            Scheduled
          </span>
          <span className="text-xl font-black text-amber-700 mt-1 block">{counts.scheduled}</span>
        </div>
        <div className="bg-white p-4 rounded-[8px] border border-[#e5e5e5]">
          <span className="text-[10px] font-bold uppercase text-blue-600 block">
            Sent to Meta
          </span>
          <span className="text-xl font-black text-blue-700 mt-1 block">{counts.sent}</span>
        </div>
        <div className="bg-white p-4 rounded-[8px] border border-[#e5e5e5]">
          <span className="text-[10px] font-bold uppercase text-emerald-600 block">
            Delivered / Read
          </span>
          <span className="text-xl font-black text-emerald-700 mt-1 block">{counts.delivered}</span>
        </div>
        <div className="bg-white p-4 rounded-[8px] border border-[#e5e5e5]">
          <span className="text-[10px] font-bold uppercase text-red-500 block">
            Failed
          </span>
          <span className="text-xl font-black text-red-600 mt-1 block">{counts.failed}</span>
        </div>
        <div className="bg-white p-4 rounded-[8px] border border-[#e5e5e5]">
          <span className="text-[10px] font-bold uppercase text-[#b6713e] block">
            Coupons Sent
          </span>
          <span className="text-xl font-black text-[#b6713e] mt-1 block">{counts.couponsSent}</span>
        </div>
      </div>

      {/* Filters & Search */}
      <div className="bg-white p-4 rounded-[10px] border border-[#e5e5e5] flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-1.5">
          {[
            { key: "ALL", label: "All" },
            { key: "SCHEDULED", label: "Scheduled" },
            { key: "SENT", label: "Sent" },
            { key: "DELIVERED", label: "Delivered / Read" },
            { key: "FAILED", label: "Failed" },
            { key: "COUPON_PENDING", label: "Awaiting Coupon" },
            { key: "COUPON_SENT", label: "Coupon Sent" },
          ].map((tab) => (
            <button
              key={tab.key}
              type="button"
              onClick={() => setStatusFilter(tab.key)}
              className={`px-3 py-1.5 rounded-[5px] text-xs font-semibold transition-colors cursor-pointer ${
                statusFilter === tab.key
                  ? "bg-[#1c1c1c] text-white"
                  : "bg-neutral-100 text-neutral-600 hover:bg-neutral-200"
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <select
            value={scope}
            onChange={(e) => setScope(e.target.value as "tracked" | "all_delivered")}
            className="h-9 px-2.5 text-xs font-semibold border border-[#e5e5e5] rounded-[6px] bg-white"
          >
            <option value="tracked">WhatsApp Tracked Orders</option>
            <option value="all_delivered">All Delivered Orders</option>
          </select>

          <form onSubmit={handleSearchSubmit} className="flex items-center gap-1.5">
            <div className="relative">
              <Search size={13} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-neutral-400" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Order #, name, phone..."
                className="h-9 pl-8 pr-3 text-xs border border-[#e5e5e5] rounded-[6px] focus:outline-none focus:border-emerald-600"
              />
            </div>
            <button
              type="submit"
              className="h-9 px-3 text-xs font-semibold bg-neutral-100 hover:bg-neutral-200 rounded-[6px] cursor-pointer"
            >
              Search
            </button>
            <button
              type="button"
              onClick={() => loadData()}
              className="h-9 px-2.5 text-xs bg-white border border-[#e5e5e5] hover:bg-neutral-50 rounded-[6px] cursor-pointer"
              title="Refresh"
            >
              <RefreshCw size={13} className={loading ? "animate-spin" : ""} />
            </button>
          </form>
        </div>
      </div>

      {/* Main Table */}
      <div className="bg-white rounded-[10px] border border-[#e5e5e5] shadow-xs overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-[#e5e5e5] bg-[#fbf9f5] text-neutral-500 font-bold uppercase text-[10px] tracking-wider">
                <th className="py-3 px-4">Order &amp; Perfumes</th>
                <th className="py-3 px-4">Customer &amp; WhatsApp</th>
                <th className="py-3 px-4">Delivered</th>
                <th className="py-3 px-4">Review Message Status</th>
                <th className="py-3 px-4">Reward Coupon</th>
                <th className="py-3 px-4 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#f0ece1]">
              {loading ? (
                <tr>
                  <td colSpan={6} className="py-12 text-center text-neutral-500">
                    <Loader2 size={18} className="animate-spin mx-auto mb-2 text-emerald-600" />
                    Loading WhatsApp review tracking...
                  </td>
                </tr>
              ) : orders.length === 0 ? (
                <tr>
                  <td colSpan={6} className="py-12 text-center text-neutral-500">
                    No matching orders found yet. Mark an order as <strong>DELIVERED</strong> while WhatsApp feedback is enabled (or switch filter to <em>All Delivered Orders</em>).
                  </td>
                </tr>
              ) : (
                orders.map((ord) => {
                  const statusBadge =
                    STATUS_BADGE_MAP[ord.reviewWhatsappStatus || ""] ||
                    "bg-neutral-100 text-neutral-600 border-neutral-200";
                  const couponBadge =
                    STATUS_BADGE_MAP[ord.reviewCouponWhatsappStatus || ""] ||
                    "bg-neutral-100 text-neutral-600 border-neutral-200";

                  return (
                    <tr key={ord.id} className="hover:bg-[#fbf9f5]/60">
                      <td className="py-3.5 px-4 align-top">
                        <Link
                          href={`/admin/orders/${ord.id}`}
                          className="font-mono font-bold text-[#1c1c1c] hover:text-[#b6713e] inline-flex items-center gap-1"
                        >
                          <span>#{ord.orderNumber}</span>
                          <ExternalLink size={11} />
                        </Link>
                        <div className="flex items-center gap-1.5 mt-1">
                          <span className="text-[10px] px-1.5 py-0.5 rounded bg-neutral-100 text-neutral-600 font-semibold">
                            {ord.source}
                          </span>
                          <span className="text-[10px] font-semibold text-neutral-500">
                            {ord.country} • {ord.currency} {ord.total.toFixed(2)}
                          </span>
                        </div>
                        <p className="text-[11px] text-neutral-600 mt-1 line-clamp-1">
                          {ord.productSummary}
                        </p>
                      </td>

                      <td className="py-3.5 px-4 align-top">
                        <div className="font-bold text-[#1c1c1c]">{ord.customerName}</div>
                        <div className="font-mono text-[11px] text-emerald-700 font-semibold mt-0.5">
                          {ord.customerPhone || "No phone"}
                        </div>
                        {ord.customerEmail && !ord.customerEmail.endsWith(".internal") && (
                          <div className="text-[10px] text-neutral-400 truncate max-w-[180px]">
                            {ord.customerEmail}
                          </div>
                        )}
                      </td>

                      <td className="py-3.5 px-4 align-top text-[11px] text-neutral-600">
                        {formatDateTime(ord.deliveredAt || ord.createdAt)}
                      </td>

                      <td className="py-3.5 px-4 align-top space-y-1">
                        {ord.reviewWhatsappStatus ? (
                          <span
                            className={`inline-block px-2 py-0.5 rounded border text-[10px] font-bold ${statusBadge}`}
                          >
                            {ord.reviewWhatsappStatus}
                          </span>
                        ) : (
                          <span className="inline-block px-2 py-0.5 rounded border border-neutral-200 bg-neutral-50 text-neutral-500 text-[10px] font-semibold">
                            NOT SENT
                          </span>
                        )}

                        {ord.reviewWhatsappStatus === "SCHEDULED" && ord.reviewWhatsappScheduledFor && (
                          <div className="text-[10px] text-amber-700">
                            Due: {formatDateTime(ord.reviewWhatsappScheduledFor)}
                          </div>
                        )}
                        {ord.reviewWhatsappSentAt && (
                          <div className="text-[10px] text-neutral-500">
                            Sent: {formatDateTime(ord.reviewWhatsappSentAt)}
                          </div>
                        )}
                        {ord.reviewWhatsappDeliveredAt && (
                          <div className="text-[10px] text-emerald-700">
                            Delivered: {formatDateTime(ord.reviewWhatsappDeliveredAt)}
                          </div>
                        )}
                        {ord.reviewWhatsappError && (
                          <div className="text-[10px] text-red-600 max-w-[220px] break-words">
                            {ord.reviewWhatsappError}
                          </div>
                        )}
                      </td>

                      <td className="py-3.5 px-4 align-top space-y-1">
                        {ord.reviewCouponCode ? (
                          <div>
                            <div className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-[#faedcd] border border-[#ecdec1] font-mono font-bold text-[11px] text-[#8b552a]">
                              <Ticket size={11} />
                              <span>{ord.reviewCouponCode}</span>
                            </div>
                            {ord.reviewCouponWhatsappStatus && (
                              <div className="mt-1">
                                <span
                                  className={`inline-block px-2 py-0.5 rounded border text-[10px] font-bold ${couponBadge}`}
                                >
                                  {ord.reviewCouponWhatsappStatus}
                                </span>
                              </div>
                            )}
                            {ord.reviewCouponSentAt && (
                              <div className="text-[10px] text-neutral-500 mt-0.5">
                                {formatDateTime(ord.reviewCouponSentAt)}
                              </div>
                            )}
                            {ord.reviewCouponWhatsappError && (
                              <div className="text-[10px] text-red-600 max-w-[200px] break-words mt-0.5">
                                {ord.reviewCouponWhatsappError}
                              </div>
                            )}
                          </div>
                        ) : (
                          <span className="text-[11px] text-neutral-400">Not issued yet</span>
                        )}
                      </td>

                      <td className="py-3.5 px-4 align-top text-right">
                        <div className="inline-flex flex-col sm:flex-row items-end gap-1.5">
                          <button
                            type="button"
                            disabled={resendingId === ord.id}
                            onClick={() => handleResendReview(ord)}
                            className="h-7 px-2.5 rounded-[5px] border border-neutral-300 bg-white hover:bg-neutral-50 text-[11px] font-semibold text-neutral-700 inline-flex items-center gap-1 cursor-pointer disabled:opacity-50"
                            title="Send / Resend review request message now"
                          >
                            {resendingId === ord.id ? (
                              <Loader2 size={11} className="animate-spin" />
                            ) : (
                              <Send size={11} />
                            )}
                            <span>
                              {ord.reviewWhatsappStatus === "SENT" ||
                              ord.reviewWhatsappStatus === "DELIVERED" ||
                              ord.reviewWhatsappStatus === "READ"
                                ? "Resend Review"
                                : "Send Review"}
                            </span>
                          </button>

                          <button
                            type="button"
                            onClick={() => openCouponModal(ord)}
                            className={`h-7 px-2.5 rounded-[5px] text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer ${
                              ord.reviewCouponCode && ord.reviewCouponWhatsappStatus !== "FAILED"
                                ? "bg-neutral-100 hover:bg-neutral-200 text-neutral-700 border border-neutral-300"
                                : "bg-emerald-600 hover:bg-emerald-700 text-white"
                            }`}
                          >
                            <Gift size={11} />
                            <span>
                              {ord.reviewCouponCode
                                ? ord.reviewCouponWhatsappStatus === "FAILED"
                                  ? "Retry Coupon WA"
                                  : "Send New Coupon"
                                : "Create & Send Coupon"}
                            </span>
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Create & Send Coupon Modal */}
      {couponModalOrder && (
        <div className="fixed inset-0 z-[110] flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs">
          <div className="bg-white rounded-[12px] shadow-2xl w-full max-w-xl border border-[#e5e5e5] overflow-hidden max-h-[90vh] flex flex-col">
            <div className="px-6 py-4 border-b border-[#e5e5e5] bg-[#fbf9f5] flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <div className="w-8 h-8 rounded-lg bg-emerald-50 border border-emerald-200 flex items-center justify-center text-emerald-700">
                  <Sparkles size={16} />
                </div>
                <div>
                  <h3 className="text-sm font-bold text-[#1c1c1c]">
                    Create &amp; Send Review Reward Coupon
                  </h3>
                  <p className="text-[11px] text-neutral-500">
                    For <strong>{couponModalOrder.customerName}</strong> ({couponModalOrder.customerPhone}) • Order #{couponModalOrder.orderNumber}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setCouponModalOrder(null)}
                className="text-neutral-400 hover:text-neutral-700 p-1 cursor-pointer"
              >
                <X size={18} />
              </button>
            </div>

            <form onSubmit={handleSubmitSendCoupon} className="p-6 space-y-4 overflow-y-auto text-xs">
              {modalError && (
                <div className="p-3 bg-red-50 border border-red-200 text-red-800 rounded-lg text-xs">
                  {modalError}
                </div>
              )}

              {/* Coupon Details */}
              <div className="p-4 rounded-xl border border-neutral-200 bg-neutral-50/60 space-y-3">
                <h4 className="text-[11px] font-bold uppercase tracking-wider text-neutral-600">
                  1. Discount Coupon Settings
                </h4>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div className="sm:col-span-2">
                    <label className="block text-[11px] font-semibold text-neutral-700 mb-1">
                      Coupon Code *
                    </label>
                    <input
                      type="text"
                      required
                      value={couponCode}
                      onChange={(e) => setCouponCode(e.target.value.toUpperCase())}
                      className="w-full px-3 py-2 border border-neutral-300 rounded bg-white font-mono font-bold uppercase focus:outline-none focus:border-emerald-600"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold text-neutral-700 mb-1">
                      Expiry (Days)
                    </label>
                    <input
                      type="number"
                      min="1"
                      max="365"
                      value={expiryDays}
                      onChange={(e) => setExpiryDays(e.target.value)}
                      className="w-full px-3 py-2 border border-neutral-300 rounded bg-white focus:outline-none focus:border-emerald-600"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                  <div>
                    <label className="block text-[11px] font-semibold text-neutral-700 mb-1">
                      Discount Type
                    </label>
                    <select
                      value={discountType}
                      onChange={(e) =>
                        setDiscountType(e.target.value as "PERCENTAGE" | "FIXED_AMOUNT")
                      }
                      className="w-full px-2.5 py-2 border border-neutral-300 rounded bg-white"
                    >
                      <option value="PERCENTAGE">% Off</option>
                      <option value="FIXED_AMOUNT">Fixed ({couponModalOrder.currency})</option>
                    </select>
                  </div>

                  <div>
                    <label className="block text-[11px] font-semibold text-neutral-700 mb-1">
                      Discount Value *
                    </label>
                    <input
                      type="number"
                      min="1"
                      step="0.5"
                      required
                      value={discountValue}
                      onChange={(e) => setDiscountValue(e.target.value)}
                      className="w-full px-3 py-2 border border-neutral-300 rounded bg-white font-semibold"
                    />
                  </div>

                  <div>
                    <label className="block text-[11px] font-semibold text-neutral-700 mb-1">
                      Min Order ({couponModalOrder.currency})
                    </label>
                    <input
                      type="number"
                      min="0"
                      value={minimumOrder}
                      onChange={(e) => setMinimumOrder(e.target.value)}
                      placeholder="Optional"
                      className="w-full px-3 py-2 border border-neutral-300 rounded bg-white"
                    />
                  </div>

                  <div>
                    <label className="block text-[11px] font-semibold text-neutral-700 mb-1">
                      Usage Limit
                    </label>
                    <input
                      type="number"
                      min="1"
                      value={usageLimit}
                      onChange={(e) => setUsageLimit(e.target.value)}
                      className="w-full px-3 py-2 border border-neutral-300 rounded bg-white"
                    />
                  </div>
                </div>
              </div>

              {/* Delivery Mode & WhatsApp Template */}
              <div className="p-4 rounded-xl border border-neutral-200 bg-[#fbf9f5] space-y-3">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                  <h4 className="text-[11px] font-bold uppercase tracking-wider text-neutral-600">
                    2. WhatsApp Delivery Method
                  </h4>
                  {deliveryMode === "TEMPLATE" && (
                    <button
                      type="button"
                      onClick={handleFetchTemplates}
                      disabled={loadingTemplates}
                      className="h-7 px-2.5 text-[11px] font-semibold bg-white border border-neutral-300 rounded hover:bg-neutral-50 inline-flex items-center gap-1 cursor-pointer"
                    >
                      {loadingTemplates ? (
                        <Loader2 size={11} className="animate-spin text-emerald-600" />
                      ) : (
                        <RefreshCw size={11} className="text-emerald-600" />
                      )}
                      <span>Fetch Meta Templates</span>
                    </button>
                  )}
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  <label
                    className={`p-2.5 rounded-lg border cursor-pointer text-[11px] ${
                      deliveryMode === "TEMPLATE"
                        ? "border-emerald-600 bg-emerald-50/70 text-emerald-950"
                        : "border-neutral-200 bg-white text-neutral-700"
                    }`}
                  >
                    <input
                      type="radio"
                      name="waDeliveryMode"
                      checked={deliveryMode === "TEMPLATE"}
                      onChange={() => setDeliveryMode("TEMPLATE")}
                      className="mr-1.5 accent-emerald-600"
                    />
                    <strong>Approved Template</strong>
                    <span className="block text-[10px] text-neutral-500 mt-0.5">
                      Send anytime (Marketing template — e.g. review_reward_coupon)
                    </span>
                  </label>

                  <label
                    className={`p-2.5 rounded-lg border cursor-pointer text-[11px] ${
                      deliveryMode === "SERVICE_WINDOW_TEXT"
                        ? "border-emerald-600 bg-emerald-50/70 text-emerald-950"
                        : "border-neutral-200 bg-white text-neutral-700"
                    }`}
                  >
                    <input
                      type="radio"
                      name="waDeliveryMode"
                      checked={deliveryMode === "SERVICE_WINDOW_TEXT"}
                      onChange={() => setDeliveryMode("SERVICE_WINDOW_TEXT")}
                      className="mr-1.5 accent-emerald-600"
                    />
                    <strong>24h Reply Window (Text)</strong>
                    <span className="block text-[10px] text-neutral-500 mt-0.5">
                      Bypasses #131049 Marketing cap if customer messaged in last 24h
                    </span>
                  </label>
                </div>

                {deliveryMode === "SERVICE_WINDOW_TEXT" ? (
                  <div className="p-3 bg-white border border-emerald-200 rounded text-[11px] text-neutral-700 space-y-1">
                    <p className="font-semibold text-emerald-800">
                      Free-Form WhatsApp Text Preview (no Marketing cap):
                    </p>
                    <p className="whitespace-pre-line">
                      {`Hi ${couponModalOrder.customerName}, thank you so much for sharing your valuable review for Ramillette Perfumes! ✨\n\nUse your exclusive coupon code *${couponCode}* at checkout to enjoy *${discountType === "FIXED_AMOUNT" ? `${discountValue} ${couponModalOrder.currency}` : `${discountValue}%`} off* on your next order.\n\nShop now: https://ramillette.com/shop`}
                    </p>
                  </div>
                ) : (
                  <>

                {metaTemplates.length > 0 && (
                  <select
                    value={
                      metaTemplates.some((t) => t.name === tplName && t.language === tplLanguage)
                        ? `${tplName}:::${tplLanguage}`
                        : ""
                    }
                    onChange={(e) => handleSelectCouponTemplate(e.target.value)}
                    className="w-full px-3 py-2 border border-neutral-300 rounded bg-white"
                  >
                    <option value="">-- Select Meta Template --</option>
                    {metaTemplates.map((t) => (
                      <option key={t.id} value={`${t.name}:::${t.language}`}>
                        {t.name} ({t.language}) — {t.status} [{t.category}]
                      </option>
                    ))}
                  </select>
                )}

                {selectedPreview && (
                  <div className="p-2.5 bg-white border border-emerald-200 rounded text-[11px] text-neutral-700 whitespace-pre-line">
                    {selectedPreview.bodyText}
                  </div>
                )}

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                  <div>
                    <label className="block text-[11px] font-semibold text-neutral-700 mb-1">
                      Template Name *
                    </label>
                    <input
                      type="text"
                      required
                      value={tplName}
                      onChange={(e) => setTplName(e.target.value)}
                      placeholder="e.g. review_coupon"
                      className="w-full px-2.5 py-1.5 border border-neutral-300 rounded bg-white font-mono"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold text-neutral-700 mb-1">
                      Language Code
                    </label>
                    <input
                      type="text"
                      value={tplLanguage}
                      onChange={(e) => setTplLanguage(e.target.value)}
                      placeholder="en"
                      className="w-full px-2.5 py-1.5 border border-neutral-300 rounded bg-white font-mono"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold text-neutral-700 mb-1">
                      Parameter Format
                    </label>
                    <select
                      value={tplFormat}
                      onChange={(e) =>
                        setTplFormat(e.target.value as "NAMED" | "POSITIONAL")
                      }
                      className="w-full px-2.5 py-1.5 border border-neutral-300 rounded bg-white"
                    >
                      <option value="NAMED">Named</option>
                      <option value="POSITIONAL">Numbered</option>
                    </select>
                  </div>
                </div>

                <div>
                  <label className="block text-[11px] font-semibold text-neutral-700 mb-1">
                    Template Variables (comma-separated)
                  </label>
                  <input
                    type="text"
                    value={tplVars}
                    onChange={(e) => setTplVars(e.target.value)}
                    placeholder="customer_name, coupon_code, discount_percent"
                    className="w-full px-2.5 py-1.5 border border-neutral-300 rounded bg-white font-mono"
                  />
                  <p className="text-[10px] text-neutral-500 mt-1">
                    Available keys: <code>customer_name</code>, <code>coupon_code</code>, <code>discount_percent</code>, <code>expiry_date</code>, <code>product_name</code>, <code>order_number</code>.
                  </p>
                </div>

                <label className="flex items-center gap-2 text-[11px] text-neutral-600 cursor-pointer pt-1">
                  <input
                    type="checkbox"
                    checked={saveAsDefaultTpl}
                    onChange={(e) => setSaveAsDefaultTpl(e.target.checked)}
                    className="accent-emerald-600"
                  />
                  <span>Remember this template as default for future reward coupons</span>
                </label>
                  </>
                )}
              </div>

              <div className="flex items-center justify-end gap-2 pt-2 border-t border-neutral-200">
                <button
                  type="button"
                  onClick={() => setCouponModalOrder(null)}
                  className="px-4 py-2 border border-neutral-300 rounded-[6px] font-semibold text-neutral-600 hover:bg-neutral-50 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={sendingCoupon}
                  className="px-5 py-2 rounded-[6px] bg-emerald-600 hover:bg-emerald-700 text-white font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                >
                  {sendingCoupon ? (
                    <Loader2 size={13} className="animate-spin" />
                  ) : (
                    <Send size={13} />
                  )}
                  <span>{sendingCoupon ? "Sending..." : "Create Coupon & Send WhatsApp"}</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
