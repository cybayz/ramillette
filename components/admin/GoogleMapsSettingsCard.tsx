"use client";

import React, { useState } from "react";
import {
  MapPin,
  Save,
  Loader2,
  Check,
  Key,
  FlaskConical,
  AlertCircle,
  CheckCircle2,
  Eye,
  EyeOff,
} from "lucide-react";

interface GoogleMapsSettingsCardProps {
  settings: Record<string, string>;
}

export function GoogleMapsSettingsCard({ settings }: GoogleMapsSettingsCardProps) {
  const [enabled, setEnabled] = useState(settings.googleMapsEnabled === "true");
  const [browserKey, setBrowserKey] = useState(settings.googleMapsBrowserKey || "");
  const [serverKey, setServerKey] = useState(settings.googleMapsServerKey || "");
  const [showServerKey, setShowServerKey] = useState(false);

  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);

  const [testing, setTesting] = useState(false);
  const [testResult, setTestResult] = useState<{ success: boolean; message: string } | null>(null);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setSaved(false);
    setSaveError(null);

    try {
      const res = await fetch("/api/admin/settings", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          googleMapsEnabled: String(enabled),
          googleMapsBrowserKey: browserKey.trim(),
          googleMapsServerKey: serverKey.trim(),
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to save Google Maps settings");

      setSaved(true);
      setTimeout(() => setSaved(false), 3000);
    } catch (err: any) {
      setSaveError(err?.message || "Failed to save Google Maps settings");
    } finally {
      setSaving(false);
    }
  };

  const handleTest = async () => {
    setTesting(true);
    setTestResult(null);
    try {
      const res = await fetch("/api/admin/settings/maps-test", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          browserKey: browserKey.trim(),
          serverKey: serverKey.trim(),
        }),
      });
      const data = await res.json();
      setTestResult({
        success: Boolean(data.success),
        message: data.message || data.error || "Test finished",
      });
    } catch (err: any) {
      setTestResult({
        success: false,
        message: err?.message || "Network error testing Google Maps API",
      });
    } finally {
      setTesting(false);
    }
  };

  return (
    <div className="bg-white border border-[#e5e5e5] rounded-[10px] p-6 shadow-xs space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 pb-4 border-b border-[#f0ece1]">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-full bg-emerald-50 border border-emerald-200 flex items-center justify-center text-emerald-700 shrink-0">
            <MapPin size={20} />
          </div>
          <div>
            <h2 className="text-base font-bold text-[#1c1c1c]">
              Google Maps API &amp; Distance Delivery
            </h2>
            <p className="text-xs text-neutral-500">
              Enable interactive customer map pinning at Checkout and calculate exact road distance via Google Routes API.
            </p>
          </div>
        </div>

        <label className="inline-flex items-center gap-2 cursor-pointer bg-[#fbf9f5] px-3 py-1.5 rounded-full border border-[#e5e5e5] shrink-0">
          <input
            type="checkbox"
            checked={enabled}
            onChange={(e) => setEnabled(e.target.checked)}
            className="w-4 h-4 accent-emerald-600 cursor-pointer"
          />
          <span className="text-xs font-bold text-[#1c1c1c]">
            {enabled ? "Google Maps Enabled" : "Disabled"}
          </span>
        </label>
      </div>

      <form onSubmit={handleSave} className="space-y-4">
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs font-bold text-neutral-700 mb-1">
              Browser API Key (Maps JS + Places + Geocoding)
            </label>
            <div className="relative">
              <Key
                size={13}
                className="absolute left-3 top-1/2 -translate-y-1/2 text-neutral-400"
              />
              <input
                type="text"
                value={browserKey}
                onChange={(e) => setBrowserKey(e.target.value)}
                placeholder="AIzaSy... (HTTP Referrer restricted)"
                className="w-full text-xs pl-8 pr-3 py-2.5 border border-[#e5e5e5] rounded-[6px] font-mono focus:outline-none focus:border-[#b6713e]"
              />
            </div>
            <p className="text-[10px] text-neutral-400 mt-1">
              Used in customer Checkout &amp; ERP Store Setup maps. Restrict to{" "}
              <code className="text-neutral-600">ramillette.com/*</code>.
            </p>
          </div>

          <div>
            <label className="block text-xs font-bold text-neutral-700 mb-1">
              Server API Key (Routes API — Road Distance)
            </label>
            <div className="relative">
              <Key
                size={13}
                className="absolute left-3 top-1/2 -translate-y-1/2 text-neutral-400"
              />
              <input
                type={showServerKey ? "text" : "password"}
                value={serverKey}
                onChange={(e) => setServerKey(e.target.value)}
                placeholder="AIzaSy... (Routes API, no HTTP referrer restriction)"
                className="w-full text-xs pl-8 pr-9 py-2.5 border border-[#e5e5e5] rounded-[6px] font-mono focus:outline-none focus:border-[#b6713e]"
              />
              <button
                type="button"
                onClick={() => setShowServerKey((p) => !p)}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-neutral-400 hover:text-neutral-700 cursor-pointer"
                aria-label="Toggle server key visibility"
              >
                {showServerKey ? <EyeOff size={14} /> : <Eye size={14} />}
              </button>
            </div>
            <p className="text-[10px] text-neutral-400 mt-1">
              Called by your server to measure driving distance cleanly without exposing secret/IP restrictions.
            </p>
          </div>
        </div>

        <div className="p-3 bg-[#fbf9f5] border border-[#ecdec1] rounded-[6px] text-[11px] text-neutral-600 space-y-1">
          <p className="font-bold text-[#1c1c1c]">Quick Setup Reminder:</p>
          <p>
            1) Configure Store GPS coordinates in <strong>ERP &rarr; Branch Setup</strong>.{" "}
            2) Enable <strong>Distance-Based Delivery Pricing</strong> &amp; set your radius/thresholds in{" "}
            <strong>Admin &rarr; Countries</strong>.
          </p>
        </div>

        {saveError && (
          <div className="p-3 bg-red-50 border border-red-200 text-red-700 text-xs rounded-[6px] flex items-center gap-2">
            <AlertCircle size={15} className="shrink-0" />
            <span>{saveError}</span>
          </div>
        )}

        {testResult && (
          <div
            className={`p-3 border text-xs rounded-[6px] flex items-start gap-2 ${
              testResult.success
                ? "bg-emerald-50 border-emerald-200 text-emerald-800"
                : "bg-red-50 border-red-200 text-red-800"
            }`}
          >
            {testResult.success ? (
              <CheckCircle2 size={15} className="shrink-0 mt-0.5 text-emerald-600" />
            ) : (
              <AlertCircle size={15} className="shrink-0 mt-0.5 text-red-600" />
            )}
            <span>{testResult.message}</span>
          </div>
        )}

        <div className="flex flex-wrap items-center gap-3 pt-1">
          <button
            type="submit"
            disabled={saving}
            className="btn-primary h-9 px-5 text-xs font-bold inline-flex items-center gap-2 cursor-pointer"
          >
            {saving ? (
              <>
                <Loader2 size={13} className="animate-spin" />
                <span>Saving Google Maps Settings...</span>
              </>
            ) : saved ? (
              <>
                <Check size={14} />
                <span>Google Maps Settings Saved!</span>
              </>
            ) : (
              <>
                <Save size={14} />
                <span>Save Google Maps Settings</span>
              </>
            )}
          </button>

          <button
            type="button"
            onClick={handleTest}
            disabled={testing}
            className="h-9 px-4 text-xs font-bold rounded-[6px] border border-[#e5e5e5] bg-white hover:bg-neutral-50 text-[#1c1c1c] inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
          >
            {testing ? (
              <Loader2 size={13} className="animate-spin" />
            ) : (
              <FlaskConical size={13} className="text-[#b6713e]" />
            )}
            <span>Test Routes API Connection</span>
          </button>
        </div>
      </form>
    </div>
  );
}
