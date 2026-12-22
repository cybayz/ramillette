"use client";

import React, { useState } from "react";
import Link from "next/link";
import {
  MessageSquare,
  Save,
  Loader2,
  Check,
  RefreshCw,
  Send,
  ShieldCheck,
  Clock,
  Copy,
  ExternalLink,
} from "lucide-react";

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

export interface WhatsAppFeedbackStats {
  scheduled: number;
  sent: number;
  failed: number;
}

interface WhatsAppSettingsCardProps {
  settings: Record<string, string>;
  stats?: WhatsAppFeedbackStats;
}

const DELAY_PRESETS = [
  { value: "0", label: "Immediately (when marked Delivered)" },
  { value: "1", label: "After 1 day" },
  { value: "2", label: "After 2 days" },
  { value: "3", label: "After 3 days" },
  { value: "5", label: "After 5 days" },
  { value: "7", label: "After 7 days" },
];

export function WhatsAppSettingsCard({ settings, stats }: WhatsAppSettingsCardProps) {
  const [whatsappEnabled, setWhatsappEnabled] = useState(settings.whatsappEnabled === "true");
  const [feedbackEnabled, setFeedbackEnabled] = useState(settings.whatsappFeedbackEnabled !== "false");
  const [phoneNumberId, setPhoneNumberId] = useState(settings.whatsappPhoneNumberId || "");
  const [wabaId, setWabaId] = useState(settings.whatsappWabaId || "888702550919137");
  const [accessToken, setAccessToken] = useState(settings.whatsappAccessToken || "");
  const [showToken, setShowToken] = useState(false);
  const [webhookVerifyToken, setWebhookVerifyToken] = useState(
    settings.whatsappWebhookVerifyToken || "ramillette_wa_verify_2026"
  );
  const [copiedWebhookUrl, setCopiedWebhookUrl] = useState(false);

  const [orderScope, setOrderScope] = useState<"WEBSITE" | "ERP" | "BOTH">(
    (settings.whatsappFeedbackOrderScope as "WEBSITE" | "ERP" | "BOTH") || "WEBSITE"
  );
  const [delayDays, setDelayDays] = useState(settings.whatsappFeedbackDelayDays || "0");
  const [templateName, setTemplateName] = useState(settings.whatsappFeedbackTemplateName || "feedback");
  const [templateLanguage, setTemplateLanguage] = useState(
    settings.whatsappFeedbackTemplateLanguage || "en"
  );
  const [parameterFormat, setParameterFormat] = useState<"NAMED" | "POSITIONAL">(
    (settings.whatsappFeedbackParameterFormat as "NAMED" | "POSITIONAL") || "NAMED"
  );
  const [templateVars, setTemplateVars] = useState(
    settings.whatsappFeedbackTemplateVars || "product_name, discount_percent"
  );
  const [discountPercent, setDiscountPercent] = useState(
    settings.whatsappFeedbackDiscountPercent || "10"
  );
  const [reviewUrl, setReviewUrl] = useState(settings.whatsappFeedbackReviewUrl || "");

  // Live Meta template selector state
  const [templates, setTemplates] = useState<MetaTemplateItem[]>([]);
  const [loadingTemplates, setLoadingTemplates] = useState(false);
  const [templateFetchError, setTemplateFetchError] = useState<string | null>(null);
  const [selectedTemplatePreview, setSelectedTemplatePreview] = useState<MetaTemplateItem | null>(null);

  // Save state
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);

  // Test send state
  const [testPhone, setTestPhone] = useState("");
  const [testProduct, setTestProduct] = useState("Amber Code");
  const [testingSend, setTestingSend] = useState(false);
  const [testResult, setTestResult] = useState<{ success: boolean; message: string } | null>(null);

  // Manual queue sweep state
  const [runningQueue, setRunningQueue] = useState(false);
  const [queueResult, setQueueResult] = useState<string | null>(null);
  const [copiedCronUrl, setCopiedCronUrl] = useState(false);

  const isPresetDelay = DELAY_PRESETS.some((p) => p.value === String(delayDays));

  const handleFetchTemplates = async () => {
    setLoadingTemplates(true);
    setTemplateFetchError(null);

    try {
      const res = await fetch("/api/admin/whatsapp/templates", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ wabaId, accessToken }),
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        setTemplateFetchError(data.error || "Failed to fetch templates from Meta");
        return;
      }

      const list: MetaTemplateItem[] = Array.isArray(data.templates) ? data.templates : [];
      setTemplates(list);

      const currentMatch =
        list.find((t) => t.name === templateName && t.language === templateLanguage) ||
        list.find((t) => t.name === templateName);
      if (currentMatch) {
        setSelectedTemplatePreview(currentMatch);
      }
    } catch (err: any) {
      setTemplateFetchError(err?.message || "Network error fetching templates");
    } finally {
      setLoadingTemplates(false);
    }
  };

  const handleSelectMetaTemplate = (compositeKey: string) => {
    const picked = templates.find((t) => `${t.name}:::${t.language}` === compositeKey);
    if (!picked) return;
    setSelectedTemplatePreview(picked);
    setTemplateName(picked.name);
    setTemplateLanguage(picked.language);
    setParameterFormat(picked.parameterFormat);
    setTemplateVars(
      picked.variables.length > 0 ? picked.variables.join(", ") : ""
    );
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setSaved(false);
    setSaveError(null);

    const parsedDelay = Math.max(0, Number.parseInt(String(delayDays || "0"), 10) || 0);

    try {
      const res = await fetch("/api/admin/settings", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          whatsappEnabled: String(whatsappEnabled),
          whatsappPhoneNumberId: phoneNumberId.trim(),
          whatsappWabaId: wabaId.trim(),
          whatsappAccessToken: accessToken.trim(),
          whatsappWebhookVerifyToken: webhookVerifyToken.trim() || "ramillette_wa_verify_2026",
          whatsappFeedbackEnabled: String(feedbackEnabled),
          whatsappFeedbackOrderScope: orderScope,
          whatsappFeedbackDelayDays: String(parsedDelay),
          whatsappFeedbackTemplateName: templateName.trim() || "feedback",
          whatsappFeedbackTemplateLanguage: templateLanguage.trim() || "en",
          whatsappFeedbackParameterFormat: parameterFormat,
          whatsappFeedbackTemplateVars: templateVars.trim(),
          whatsappFeedbackDiscountPercent: String(discountPercent || "10").trim(),
          whatsappFeedbackReviewUrl: reviewUrl.trim(),
        }),
      });

      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setSaveError(data.error || "Failed to save WhatsApp settings");
        return;
      }

      setDelayDays(String(parsedDelay));
      setSaved(true);
      setTimeout(() => setSaved(false), 2500);
    } catch (err: any) {
      setSaveError(err?.message || "Network error saving WhatsApp settings");
    } finally {
      setSaving(false);
    }
  };

  const handleTestSend = async () => {
    setTestingSend(true);
    setTestResult(null);

    try {
      const varsArray = templateVars
        .split(",")
        .map((v) => v.trim())
        .filter(Boolean);

      const res = await fetch("/api/admin/whatsapp/test", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          to: testPhone,
          sampleProductName: testProduct,
          phoneNumberId,
          accessToken,
          templateName,
          languageCode: templateLanguage,
          parameterFormat,
          templateVars: varsArray,
          discountPercent,
          reviewUrl,
        }),
      });

      const data = await res.json();
      if (res.ok && data.success) {
        setTestResult({ success: true, message: data.message });
      } else {
        setTestResult({
          success: false,
          message: data.error || "Failed to send test message",
        });
      }
    } catch (err: any) {
      setTestResult({
        success: false,
        message: err?.message || "Network error sending test WhatsApp",
      });
    } finally {
      setTestingSend(false);
    }
  };

  const handleRunScheduledQueue = async () => {
    setRunningQueue(true);
    setQueueResult(null);
    try {
      const res = await fetch("/api/cron/whatsapp-feedback", { method: "POST" });
      const data = await res.json();
      if (res.ok) {
        setQueueResult(
          `Processed ${data.checked || 0} due order(s): ${data.sent || 0} sent, ${data.failed || 0} failed, ${data.skipped || 0} skipped.`
        );
      } else {
        setQueueResult(data.error || "Failed to process queue");
      }
    } catch (err: any) {
      setQueueResult(err?.message || "Network error processing queue");
    } finally {
      setRunningQueue(false);
    }
  };

  const handleCopyCronUrl = () => {
    const url =
      typeof window !== "undefined"
        ? `${window.location.origin}/api/cron/whatsapp-feedback`
        : "https://ramillette.com/api/cron/whatsapp-feedback";
    navigator.clipboard.writeText(url);
    setCopiedCronUrl(true);
    setTimeout(() => setCopiedCronUrl(false), 2000);
  };

  return (
    <div
      id="whatsapp-settings-section"
      className="bg-white rounded-[10px] border border-[#e5e5e5] shadow-xs overflow-hidden"
    >
      <div className="px-6 py-4 border-b border-[#e5e5e5] bg-[#ecfdf5]/60 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <div className="w-8 h-8 rounded-lg bg-[#16a34a]/10 border border-[#16a34a]/20 flex items-center justify-center shrink-0">
            <MessageSquare size={16} className="text-[#16a34a]" />
          </div>
          <div>
            <h2 className="text-sm font-bold text-[#1c1c1c] flex items-center gap-2">
              <span>WhatsApp Cloud API &amp; Post-Delivery Feedback</span>
              <span
                className={`text-[10px] uppercase font-bold tracking-wider px-2 py-0.5 rounded-full ${
                  whatsappEnabled && feedbackEnabled
                    ? "bg-emerald-100 text-emerald-800"
                    : "bg-neutral-200 text-neutral-600"
                }`}
              >
                {whatsappEnabled && feedbackEnabled ? "Active" : "Paused"}
              </span>
            </h2>
            <p className="text-[11px] text-neutral-500">
              Automatically request Google reviews on WhatsApp using your Meta-approved template when orders are marked Delivered.
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {stats && (
            <div className="flex items-center gap-2 text-[11px] bg-white border border-neutral-200 rounded-lg px-2.5 py-1">
              <span className="text-amber-700 font-semibold">{stats.scheduled} Scheduled</span>
              <span className="text-neutral-300">|</span>
              <span className="text-emerald-700 font-semibold">{stats.sent} Sent</span>
              {stats.failed > 0 && (
                <>
                  <span className="text-neutral-300">|</span>
                  <span className="text-red-600 font-semibold">{stats.failed} Failed</span>
                </>
              )}
            </div>
          )}

          <button
            type="button"
            onClick={handleRunScheduledQueue}
            disabled={runningQueue}
            className="h-8 px-3 text-[11px] font-semibold text-neutral-700 bg-white border border-neutral-300 rounded-lg hover:bg-neutral-50 inline-flex items-center gap-1.5 transition-colors cursor-pointer"
          >
            {runningQueue ? (
              <Loader2 size={12} className="animate-spin text-emerald-600" />
            ) : (
              <Clock size={12} className="text-emerald-600" />
            )}
            <span>{runningQueue ? "Processing..." : "Send Due Now"}</span>
          </button>

          <Link
            href="/admin/whatsapp"
            className="h-8 px-3 text-[11px] font-semibold text-white bg-emerald-600 rounded-lg hover:bg-emerald-700 inline-flex items-center gap-1.5 transition-colors"
          >
            <span>Open Reviews Dashboard</span>
            <ExternalLink size={12} />
          </Link>
        </div>
      </div>

      {queueResult && (
        <div className="mx-6 mt-4 p-3 rounded-lg bg-neutral-50 border border-neutral-200 text-xs text-neutral-800 flex items-center justify-between">
          <span>{queueResult}</span>
          <button
            type="button"
            onClick={() => setQueueResult(null)}
            className="font-bold ml-2 opacity-60 hover:opacity-100 cursor-pointer"
          >
            ×
          </button>
        </div>
      )}

      <form onSubmit={handleSave} className="p-6 space-y-6">
        {/* Enable Toggles & Order Scope + Delay */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
          <div className="p-4 rounded-xl border border-neutral-200 bg-neutral-50/50 space-y-4">
            <div className="flex items-center justify-between">
              <div>
                <span className="text-xs font-bold text-[#1c1c1c] block">
                  Enable WhatsApp Cloud API
                </span>
                <span className="text-[11px] text-neutral-500">
                  Master switch for automated Meta WhatsApp dispatches
                </span>
              </div>
              <label className="relative inline-flex items-center cursor-pointer">
                <input
                  type="checkbox"
                  checked={whatsappEnabled}
                  onChange={(e) => setWhatsappEnabled(e.target.checked)}
                  className="sr-only peer"
                />
                <div className="w-9 h-5 bg-neutral-200 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-neutral-300 after:border after:rounded-full after:h-4 after:w-4 after:transition-all peer-checked:bg-emerald-600"></div>
              </label>
            </div>

            <div className="flex items-center justify-between pt-3 border-t border-neutral-200">
              <div>
                <span className="text-xs font-bold text-[#1c1c1c] block">
                  Send Review Request After Delivery
                </span>
                <span className="text-[11px] text-neutral-500">
                  Trigger feedback template automatically when order becomes Delivered
                </span>
              </div>
              <label className="relative inline-flex items-center cursor-pointer">
                <input
                  type="checkbox"
                  checked={feedbackEnabled}
                  onChange={(e) => setFeedbackEnabled(e.target.checked)}
                  className="sr-only peer"
                />
                <div className="w-9 h-5 bg-neutral-200 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-neutral-300 after:border after:rounded-full after:h-4 after:w-4 after:transition-all peer-checked:bg-emerald-600"></div>
              </label>
            </div>

            <div className="pt-3 border-t border-neutral-200">
              <label className="block text-[11px] font-semibold text-neutral-700 mb-1">
                Which Orders Should Receive Feedback Message?
              </label>
              <select
                value={orderScope}
                onChange={(e) => setOrderScope(e.target.value as "WEBSITE" | "ERP" | "BOTH")}
                className="w-full text-xs px-3 py-2 border border-neutral-300 rounded bg-white focus:outline-none focus:border-emerald-600"
              >
                <option value="WEBSITE">Website Orders Only</option>
                <option value="ERP">POS / ERP Orders Only</option>
                <option value="BOTH">Both Website &amp; POS / ERP Orders</option>
              </select>
              <p className="text-[10px] text-neutral-500 mt-1">
                Orders without a valid customer phone number (e.g. walk-in placeholders) are safely skipped.
              </p>
            </div>

            <div>
              <label className="block text-[11px] font-semibold text-neutral-700 mb-1">
                When to Send After Order is Marked Delivered
              </label>
              <div className="flex gap-2">
                <select
                  value={isPresetDelay ? String(delayDays) : "CUSTOM"}
                  onChange={(e) => {
                    if (e.target.value !== "CUSTOM") {
                      setDelayDays(e.target.value);
                    }
                  }}
                  className="flex-1 text-xs px-3 py-2 border border-neutral-300 rounded bg-white focus:outline-none focus:border-emerald-600"
                >
                  {DELAY_PRESETS.map((p) => (
                    <option key={p.value} value={p.value}>
                      {p.label}
                    </option>
                  ))}
                  <option value="CUSTOM">Custom delay (days)...</option>
                </select>
                <div className="w-28 flex items-center gap-1.5">
                  <input
                    type="number"
                    min="0"
                    max="90"
                    value={delayDays}
                    onChange={(e) => setDelayDays(e.target.value)}
                    className="w-full text-xs px-2.5 py-2 border border-neutral-300 rounded bg-white focus:outline-none focus:border-emerald-600 text-center font-semibold"
                  />
                  <span className="text-[11px] text-neutral-500 shrink-0">days</span>
                </div>
              </div>
              <p className="text-[10px] text-neutral-500 mt-1">
                Set to <strong>0</strong> to send immediately when marked Delivered, or <strong>1, 2, 3+</strong> days to wait after delivery.
              </p>
            </div>
          </div>

          {/* Meta API Credentials */}
          <div className="p-4 rounded-xl border border-neutral-200 bg-neutral-50/50 space-y-3">
            <div>
              <label className="block text-[11px] font-semibold text-neutral-700 mb-1">
                Production Phone Number ID
              </label>
              <input
                type="text"
                value={phoneNumberId}
                onChange={(e) => setPhoneNumberId(e.target.value)}
                placeholder="e.g. 123456789012345 (from WhatsApp Manager → Phone numbers)"
                className="w-full text-xs px-3 py-2 border border-neutral-300 rounded bg-white focus:outline-none focus:border-emerald-600 font-mono"
              />
              <p className="text-[10px] text-neutral-400 mt-1">
                Use your live Qatar sender Phone Number ID (not the +1 555 test number).
              </p>
            </div>

            <div>
              <label className="block text-[11px] font-semibold text-neutral-700 mb-1">
                WhatsApp Business Account ID (WABA ID)
              </label>
              <input
                type="text"
                value={wabaId}
                onChange={(e) => setWabaId(e.target.value)}
                placeholder="888702550919137"
                className="w-full text-xs px-3 py-2 border border-neutral-300 rounded bg-white focus:outline-none focus:border-emerald-600 font-mono"
              />
              <p className="text-[10px] text-neutral-400 mt-1">
                Used to fetch and select your approved templates from Meta.
              </p>
            </div>

            <div>
              <label className="block text-[11px] font-semibold text-neutral-700 mb-1 flex items-center justify-between">
                <span>Permanent System User Access Token</span>
                <button
                  type="button"
                  onClick={() => setShowToken(!showToken)}
                  className="text-[10px] text-emerald-700 font-semibold hover:underline cursor-pointer"
                >
                  {showToken ? "Hide" : "Show"}
                </button>
              </label>
              <input
                type={showToken ? "text" : "password"}
                value={accessToken}
                onChange={(e) => setAccessToken(e.target.value)}
                placeholder="EAA... (System User token from Business Suite → System users)"
                className="w-full text-xs px-3 py-2 border border-neutral-300 rounded bg-white focus:outline-none focus:border-emerald-600 font-mono"
              />
              <p className="text-[10px] text-neutral-400 mt-1">
                Stored securely in settings; falls back to <code className="bg-neutral-100 px-1 rounded">WHATSAPP_ACCESS_TOKEN</code> env var if empty.
              </p>
            </div>

            <div className="pt-1 space-y-2.5">
              <div>
                <label className="block text-[11px] font-semibold text-neutral-700 mb-1">
                  Meta Webhook Callback URL (Live Delivery &amp; Failure Statuses)
                </label>
                <div className="flex gap-2">
                  <input
                    type="text"
                    readOnly
                    value={
                      typeof window !== "undefined"
                        ? `${window.location.origin}/api/whatsapp/webhook`
                        : "https://ramillette.com/api/whatsapp/webhook"
                    }
                    className="w-full text-[11px] px-2.5 py-1.5 border border-neutral-300 rounded bg-neutral-100 font-mono text-neutral-700 select-all"
                  />
                  <button
                    type="button"
                    onClick={() => {
                      const u =
                        typeof window !== "undefined"
                          ? `${window.location.origin}/api/whatsapp/webhook`
                          : "https://ramillette.com/api/whatsapp/webhook";
                      navigator.clipboard.writeText(u);
                      setCopiedWebhookUrl(true);
                      setTimeout(() => setCopiedWebhookUrl(false), 2000);
                    }}
                    className="px-2.5 py-1.5 text-[11px] font-semibold bg-white border border-neutral-300 rounded hover:bg-neutral-50 flex items-center gap-1 shrink-0 cursor-pointer text-emerald-700"
                  >
                    {copiedWebhookUrl ? <Check size={12} /> : <Copy size={12} />}
                    <span>{copiedWebhookUrl ? "Copied" : "Copy"}</span>
                  </button>
                </div>
              </div>

              <div>
                <label className="block text-[11px] font-semibold text-neutral-700 mb-1">
                  Webhook Verify Token
                </label>
                <input
                  type="text"
                  value={webhookVerifyToken}
                  onChange={(e) => setWebhookVerifyToken(e.target.value)}
                  className="w-full text-[11px] px-2.5 py-1.5 border border-neutral-300 rounded bg-white font-mono focus:outline-none focus:border-emerald-600"
                />
                <p className="text-[10px] text-neutral-400 mt-1">
                  Paste Callback URL &amp; Verify Token into Meta App &rarr; WhatsApp &rarr; Configuration (subscribe to <code className="bg-neutral-100 px-1 rounded">messages</code>) to see live Delivered / Read / Failed codes.
                </p>
              </div>

              <div>
                <label className="block text-[11px] font-semibold text-neutral-700 mb-1">
                  Cron Endpoint (For Delayed Sends)
                </label>
                <div className="flex gap-2">
                  <input
                    type="text"
                    readOnly
                    value={
                      typeof window !== "undefined"
                        ? `${window.location.origin}/api/cron/whatsapp-feedback`
                        : "https://ramillette.com/api/cron/whatsapp-feedback"
                    }
                    className="w-full text-[11px] px-2.5 py-1.5 border border-neutral-300 rounded bg-neutral-100 font-mono text-neutral-700 select-all"
                  />
                  <button
                    type="button"
                    onClick={handleCopyCronUrl}
                    className="px-2.5 py-1.5 text-[11px] font-semibold bg-white border border-neutral-300 rounded hover:bg-neutral-50 flex items-center gap-1 shrink-0 cursor-pointer text-emerald-700"
                  >
                    {copiedCronUrl ? <Check size={12} /> : <Copy size={12} />}
                    <span>{copiedCronUrl ? "Copied" : "Copy"}</span>
                  </button>
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* Template Selector & Variables */}
        <div className="p-4 rounded-xl border border-neutral-200 bg-[#fbf9f5] space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div>
              <h3 className="text-xs font-bold text-[#1c1c1c]">
                Message Template Configuration
              </h3>
              <p className="text-[11px] text-neutral-500">
                Fetch your templates from Meta to pick any approved template, or enter the template name directly.
              </p>
            </div>
            <button
              type="button"
              onClick={handleFetchTemplates}
              disabled={loadingTemplates}
              className="h-8 px-3 text-[11px] font-semibold bg-white border border-neutral-300 rounded-lg hover:bg-neutral-50 inline-flex items-center gap-1.5 shrink-0 cursor-pointer text-[#1c1c1c]"
            >
              {loadingTemplates ? (
                <Loader2 size={12} className="animate-spin text-emerald-600" />
              ) : (
                <RefreshCw size={12} className="text-emerald-600" />
              )}
              <span>{loadingTemplates ? "Loading Templates..." : "Fetch Templates from Meta"}</span>
            </button>
          </div>

          {templateFetchError && (
            <div className="p-2.5 bg-red-50 border border-red-200 text-red-700 text-[11px] rounded">
              {templateFetchError}
            </div>
          )}

          {templates.length > 0 && (
            <div>
              <label className="block text-[11px] font-semibold text-neutral-700 mb-1">
                Select Template from Meta ({templates.length} found)
              </label>
              <select
                value={
                  templates.some((t) => t.name === templateName && t.language === templateLanguage)
                    ? `${templateName}:::${templateLanguage}`
                    : ""
                }
                onChange={(e) => handleSelectMetaTemplate(e.target.value)}
                className="w-full text-xs px-3 py-2 border border-neutral-300 rounded bg-white focus:outline-none focus:border-emerald-600"
              >
                <option value="">-- Choose a Meta template --</option>
                {templates.map((t) => (
                  <option key={t.id} value={`${t.name}:::${t.language}`}>
                    {t.name} ({t.language}) — {t.status} [{t.category}]
                  </option>
                ))}
              </select>
            </div>
          )}

          {selectedTemplatePreview && (
            <div className="p-3 bg-white border border-emerald-200 rounded-lg text-xs space-y-1">
              <div className="flex items-center justify-between text-[11px] text-emerald-800 font-semibold">
                <span>
                  Preview: {selectedTemplatePreview.name} ({selectedTemplatePreview.language})
                </span>
                <span className="uppercase">{selectedTemplatePreview.status}</span>
              </div>
              {selectedTemplatePreview.headerText && (
                <p className="font-bold text-[#1c1c1c]">{selectedTemplatePreview.headerText}</p>
              )}
              <p className="text-neutral-700 whitespace-pre-line">{selectedTemplatePreview.bodyText}</p>
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            <div>
              <label className="block text-[11px] font-semibold text-neutral-700 mb-1">
                Template Name
              </label>
              <input
                type="text"
                value={templateName}
                onChange={(e) => setTemplateName(e.target.value)}
                placeholder="feedback"
                className="w-full text-xs px-3 py-2 border border-neutral-300 rounded bg-white focus:outline-none focus:border-emerald-600 font-mono"
              />
            </div>

            <div>
              <label className="block text-[11px] font-semibold text-neutral-700 mb-1">
                Language Code
              </label>
              <input
                type="text"
                value={templateLanguage}
                onChange={(e) => setTemplateLanguage(e.target.value)}
                placeholder="en"
                className="w-full text-xs px-3 py-2 border border-neutral-300 rounded bg-white focus:outline-none focus:border-emerald-600 font-mono"
              />
            </div>

            <div>
              <label className="block text-[11px] font-semibold text-neutral-700 mb-1">
                Parameter Format
              </label>
              <select
                value={parameterFormat}
                onChange={(e) =>
                  setParameterFormat(e.target.value as "NAMED" | "POSITIONAL")
                }
                className="w-full text-xs px-3 py-2 border border-neutral-300 rounded bg-white focus:outline-none focus:border-emerald-600"
              >
                <option value="NAMED">Named ({"{{product_name}}"})</option>
                <option value="POSITIONAL">Numbered ({"{{1}}"}, {"{{2}}"})</option>
              </select>
            </div>

            <div>
              <label className="block text-[11px] font-semibold text-neutral-700 mb-1">
                Discount % ({"{{discount_percent}}"})
              </label>
              <input
                type="text"
                value={discountPercent}
                onChange={(e) => setDiscountPercent(e.target.value)}
                placeholder="10"
                className="w-full text-xs px-3 py-2 border border-neutral-300 rounded bg-white focus:outline-none focus:border-emerald-600"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            <div>
              <label className="block text-[11px] font-semibold text-neutral-700 mb-1">
                Body Variables Order (comma-separated)
              </label>
              <input
                type="text"
                value={templateVars}
                onChange={(e) => setTemplateVars(e.target.value)}
                placeholder="product_name, discount_percent"
                className="w-full text-xs px-3 py-2 border border-neutral-300 rounded bg-white focus:outline-none focus:border-emerald-600 font-mono"
              />
              <p className="text-[10px] text-neutral-500 mt-1">
                Supported keys: <code>customer_name</code>, <code>order_number</code>, <code>items_summary</code>, <code>product_name</code>, <code>discount_percent</code>, <code>review_link</code>.
              </p>
            </div>

            <div>
              <label className="block text-[11px] font-semibold text-neutral-700 mb-1">
                Google Review URL (optional if static in template button)
              </label>
              <input
                type="url"
                value={reviewUrl}
                onChange={(e) => setReviewUrl(e.target.value)}
                placeholder="https://g.page/r/.../review"
                className="w-full text-xs px-3 py-2 border border-neutral-300 rounded bg-white focus:outline-none focus:border-emerald-600 font-mono"
              />
              <p className="text-[10px] text-neutral-500 mt-1">
                Used only if the selected template has a <code>{"{{review_link}}"}</code> variable.
              </p>
            </div>
          </div>
        </div>

        {/* Inline Test Message Box */}
        <div className="p-4 rounded-xl border border-dashed border-neutral-300 bg-neutral-50/40 space-y-3">
          <div className="flex flex-col sm:flex-row sm:items-end gap-3">
            <div className="flex-1">
              <label className="block text-[11px] font-semibold text-neutral-700 mb-1">
                Test Recipient WhatsApp Number
              </label>
              <input
                type="text"
                value={testPhone}
                onChange={(e) => setTestPhone(e.target.value)}
                placeholder="+97455123456"
                className="w-full text-xs px-3 py-2 border border-neutral-300 rounded bg-white focus:outline-none focus:border-emerald-600 font-mono"
              />
            </div>

            <div className="flex-1">
              <label className="block text-[11px] font-semibold text-neutral-700 mb-1">
                Sample Perfume Name
              </label>
              <input
                type="text"
                value={testProduct}
                onChange={(e) => setTestProduct(e.target.value)}
                placeholder="Amber Code"
                className="w-full text-xs px-3 py-2 border border-neutral-300 rounded bg-white focus:outline-none focus:border-emerald-600"
              />
            </div>

            <button
              type="button"
              onClick={handleTestSend}
              disabled={testingSend}
              className="h-9 px-4 text-xs font-semibold bg-white border border-neutral-300 rounded-lg hover:bg-neutral-50 inline-flex items-center justify-center gap-1.5 shrink-0 cursor-pointer text-emerald-700"
            >
              {testingSend ? (
                <Loader2 size={13} className="animate-spin" />
              ) : (
                <Send size={13} />
              )}
              <span>{testingSend ? "Sending Test..." : "Send Test WhatsApp"}</span>
            </button>
          </div>

          {testResult && (
            <div
              className={`p-3 rounded-lg text-xs flex items-center justify-between border ${
                testResult.success
                  ? "bg-emerald-50 border-emerald-200 text-emerald-900"
                  : "bg-red-50 border-red-200 text-red-900"
              }`}
            >
              <div className="flex items-center gap-2">
                {testResult.success ? (
                  <Check size={15} className="text-emerald-600 shrink-0" />
                ) : (
                  <ShieldCheck size={15} className="text-red-600 shrink-0" />
                )}
                <span>{testResult.message}</span>
              </div>
              <button
                type="button"
                onClick={() => setTestResult(null)}
                className="font-bold ml-2 opacity-70 hover:opacity-100 cursor-pointer"
              >
                ×
              </button>
            </div>
          )}
        </div>

        {saveError && (
          <div className="p-3 bg-red-50 border border-red-200 text-red-800 text-xs rounded-lg flex items-center justify-between">
            <span>{saveError}</span>
            <button
              type="button"
              onClick={() => setSaveError(null)}
              className="font-bold ml-2 text-red-600 hover:text-red-800"
            >
              ×
            </button>
          </div>
        )}

        <div className="pt-2 flex items-center gap-3">
          <button
            type="submit"
            disabled={saving}
            className="btn-primary h-9 px-5 text-xs font-bold inline-flex items-center gap-2 cursor-pointer"
          >
            {saving ? (
              <>
                <Loader2 size={13} className="animate-spin" />
                <span>Saving WhatsApp Settings...</span>
              </>
            ) : saved ? (
              <>
                <Check size={14} />
                <span>WhatsApp Settings Saved!</span>
              </>
            ) : (
              <>
                <Save size={14} />
                <span>Save WhatsApp Settings</span>
              </>
            )}
          </button>
        </div>
      </form>
    </div>
  );
}
