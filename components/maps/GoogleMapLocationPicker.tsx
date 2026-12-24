"use client";

import React, { useEffect, useRef, useState } from "react";
import { MapPin, Navigation, Search, Loader2, CheckCircle2, AlertTriangle } from "lucide-react";

declare global {
  interface Window {
    google?: any;
    __ramilletteGoogleMapsPromise?: Promise<any>;
  }
}

interface LocationPayload {
  latitude: number;
  longitude: number;
  formattedAddress?: string;
  areaHint?: string;
}

interface GoogleMapLocationPickerProps {
  latitude?: number | null;
  longitude?: number | null;
  defaultCenter?: { lat: number; lng: number };
  countryBias?: string; // e.g. "QA", "AE", "BH"
  onChange: (loc: LocationPayload) => void;
  theme?: "light" | "dark";
  isAr?: boolean;
  heightClass?: string;
  allowManualCoords?: boolean;
}

let cachedMapsConfig: { enabled: boolean; browserKey: string } | null = null;

function loadGoogleMapsScript(apiKey: string): Promise<any> {
  if (typeof window === "undefined") return Promise.reject(new Error("SSR"));
  if (window.google?.maps) return Promise.resolve(window.google);
  if (window.__ramilletteGoogleMapsPromise) return window.__ramilletteGoogleMapsPromise;

  window.__ramilletteGoogleMapsPromise = new Promise((resolve, reject) => {
    const existing = document.querySelector<HTMLScriptElement>(
      'script[data-ramillette-gmaps="true"]'
    );
    if (existing) {
      existing.addEventListener("load", () => resolve(window.google));
      existing.addEventListener("error", () => reject(new Error("Failed to load Google Maps")));
      return;
    }

    const script = document.createElement("script");
    script.src = `https://maps.googleapis.com/maps/api/js?key=${encodeURIComponent(
      apiKey
    )}&libraries=places`;
    script.async = true;
    script.defer = true;
    script.setAttribute("data-ramillette-gmaps", "true");
    script.onload = () => {
      if (window.google?.maps) {
        resolve(window.google);
      } else {
        reject(new Error("Google Maps loaded without maps namespace"));
      }
    };
    script.onerror = () => reject(new Error("Failed to load Google Maps JS SDK"));
    document.head.appendChild(script);
  });

  return window.__ramilletteGoogleMapsPromise;
}

export function GoogleMapLocationPicker({
  latitude,
  longitude,
  defaultCenter = { lat: 25.1715, lng: 51.6034 }, // Souq Al Wakra, Qatar
  countryBias = "QA",
  onChange,
  theme = "light",
  isAr = false,
  heightClass = "h-56",
  allowManualCoords = false,
}: GoogleMapLocationPickerProps) {
  const isDark = theme === "dark";
  const mapContainerRef = useRef<HTMLDivElement | null>(null);
  const searchInputRef = useRef<HTMLInputElement | null>(null);
  const mapInstanceRef = useRef<any>(null);
  const markerRef = useRef<any>(null);
  const onChangeRef = useRef(onChange);
  onChangeRef.current = onChange;

  const [mapsEnabled, setMapsEnabled] = useState(false);
  const [mapsReady, setMapsReady] = useState(false);
  const [mapsLoadError, setMapsLoadError] = useState("");
  const [loadingConfig, setLoadingConfig] = useState(true);
  const [isLocating, setIsLocating] = useState(false);
  const [isSearching, setIsSearching] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");
  const [geoError, setGeoError] = useState("");
  const [manualInput, setManualInput] = useState("");

  const hasPinned =
    typeof latitude === "number" &&
    typeof longitude === "number" &&
    Number.isFinite(latitude) &&
    Number.isFinite(longitude);

  // Keep manual coordinate preview in sync
  useEffect(() => {
    if (hasPinned) {
      setManualInput(`${latitude!.toFixed(6)}, ${longitude!.toFixed(6)}`);
    }
  }, [hasPinned, latitude, longitude]);

  // Fetch /api/maps/config once
  useEffect(() => {
    let cancelled = false;
    async function init() {
      try {
        if (!cachedMapsConfig) {
          const res = await fetch("/api/maps/config", { cache: "no-store" });
          if (res.ok) {
            cachedMapsConfig = await res.json();
          } else {
            cachedMapsConfig = { enabled: false, browserKey: "" };
          }
        }
        if (cancelled) return;
        const cfg = cachedMapsConfig!;
        setMapsEnabled(Boolean(cfg.enabled && cfg.browserKey));
        if (cfg.enabled && cfg.browserKey) {
          await loadGoogleMapsScript(cfg.browserKey);
          if (!cancelled) setMapsReady(true);
        }
      } catch (err: any) {
        if (!cancelled) {
          setMapsLoadError(err?.message || "Map failed to initialize");
        }
      } finally {
        if (!cancelled) setLoadingConfig(false);
      }
    }
    init();
    return () => {
      cancelled = true;
    };
  }, []);

  const reverseGeocodeAndEmit = (lat: number, lng: number) => {
    const g = window.google;
    if (!g?.maps?.Geocoder) {
      onChangeRef.current({ latitude: lat, longitude: lng });
      return;
    }

    const geocoder = new g.maps.Geocoder();
    geocoder.geocode({ location: { lat, lng } }, (results: any[], status: string) => {
      if (status === "OK" && Array.isArray(results) && results.length > 0) {
        const primary = results[0];
        const components: any[] = primary.address_components || [];
        const localityComp = components.find((c) =>
          c.types?.some((t: string) =>
            ["sublocality", "sublocality_level_1", "locality", "administrative_area_level_1"].includes(t)
          )
        );
        onChangeRef.current({
          latitude: lat,
          longitude: lng,
          formattedAddress: primary.formatted_address,
          areaHint: localityComp?.long_name || undefined,
        });
      } else {
        onChangeRef.current({ latitude: lat, longitude: lng });
      }
    });
  };

  // Initialize interactive Google Map when ready
  useEffect(() => {
    if (!mapsReady || !mapContainerRef.current || !window.google?.maps) return;
    if (mapInstanceRef.current) return;

    const g = window.google;
    const center = hasPinned
      ? { lat: latitude!, lng: longitude! }
      : defaultCenter;

    const map = new g.maps.Map(mapContainerRef.current, {
      center,
      zoom: hasPinned ? 15 : 11,
      mapTypeControl: false,
      streetViewControl: false,
      fullscreenControl: false,
    });

    const marker = new g.maps.Marker({
      position: center,
      map,
      draggable: true,
      visible: hasPinned,
    });

    map.addListener("click", (ev: any) => {
      const lat = ev.latLng.lat();
      const lng = ev.latLng.lng();
      marker.setPosition({ lat, lng });
      marker.setVisible(true);
      map.panTo({ lat, lng });
      reverseGeocodeAndEmit(lat, lng);
    });

    marker.addListener("dragend", (ev: any) => {
      const lat = ev.latLng.lat();
      const lng = ev.latLng.lng();
      reverseGeocodeAndEmit(lat, lng);
    });

    mapInstanceRef.current = map;
    markerRef.current = marker;

    // Attach Places Autocomplete if Places library is available
    if (g.maps.places?.Autocomplete && searchInputRef.current) {
      try {
        const autocomplete = new g.maps.places.Autocomplete(searchInputRef.current, {
          componentRestrictions: { country: countryBias.toLowerCase() },
          fields: ["geometry", "formatted_address", "address_components", "name"],
        });
        autocomplete.addListener("place_changed", () => {
          const place = autocomplete.getPlace();
          const loc = place?.geometry?.location;
          if (!loc) return;
          const lat = loc.lat();
          const lng = loc.lng();
          marker.setPosition({ lat, lng });
          marker.setVisible(true);
          map.setCenter({ lat, lng });
          map.setZoom(15);

          const components: any[] = place.address_components || [];
          const localityComp = components.find((c) =>
            c.types?.some((t: string) =>
              ["sublocality", "sublocality_level_1", "locality", "administrative_area_level_1"].includes(t)
            )
          );
          onChangeRef.current({
            latitude: lat,
            longitude: lng,
            formattedAddress: place.formatted_address || place.name,
            areaHint: localityComp?.long_name,
          });
        });
      } catch {
        // Fallback to manual Geocoder search button if Places legacy autocomplete isn't enabled
      }
    }
  }, [mapsReady]);

  // Sync external latitude/longitude changes to marker & map center
  useEffect(() => {
    const map = mapInstanceRef.current;
    const marker = markerRef.current;
    if (!map || !marker) return;

    if (hasPinned) {
      const pos = { lat: latitude!, lng: longitude! };
      marker.setPosition(pos);
      marker.setVisible(true);
      map.panTo(pos);
      if ((map.getZoom() || 11) < 14) {
        map.setZoom(15);
      }
    } else {
      marker.setVisible(false);
    }
  }, [hasPinned, latitude, longitude]);

  // Pan map when country default center changes & no pin is set
  useEffect(() => {
    const map = mapInstanceRef.current;
    if (!map || hasPinned) return;
    map.setCenter(defaultCenter);
    map.setZoom(11);
  }, [defaultCenter.lat, defaultCenter.lng, hasPinned]);

  const handleUseCurrentLocation = () => {
    setGeoError("");
    if (typeof navigator === "undefined" || !navigator.geolocation) {
      setGeoError(
        isAr
          ? "المتصفح لا يدعم تحديد الموقع تلقائياً."
          : "Geolocation is not supported by your browser."
      );
      return;
    }

    setIsLocating(true);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setIsLocating(false);
        const lat = pos.coords.latitude;
        const lng = pos.coords.longitude;
        if (mapInstanceRef.current && markerRef.current) {
          markerRef.current.setPosition({ lat, lng });
          markerRef.current.setVisible(true);
          mapInstanceRef.current.setCenter({ lat, lng });
          mapInstanceRef.current.setZoom(16);
        }
        reverseGeocodeAndEmit(lat, lng);
      },
      (err) => {
        setIsLocating(false);
        setGeoError(
          err.code === 1
            ? isAr
              ? "يرجى السماح بالوصول إلى الموقع أو النقر مباشرة على الخريطة لتحديد موقعك."
              : "Location permission denied. Please allow location access or tap directly on the map."
            : isAr
            ? "تعذر تحديد موقعك الحالي. يرجى تحديد الموقع على الخريطة."
            : "Could not determine your GPS location. Please tap your location on the map."
        );
      },
      { enableHighAccuracy: true, timeout: 10000, maximumAge: 60000 }
    );
  };

  const handleGeocodeSearch = () => {
    const q = searchQuery.trim();
    if (!q) return;
    setGeoError("");

    if (!window.google?.maps?.Geocoder) {
      setGeoError(
        isAr
          ? "خدمة البحث عبر الخريطة غير مفعلة حالياً — استخدم زر موقعي الحالي."
          : "Map search is unavailable right now — please use Current GPS Location."
      );
      return;
    }

    setIsSearching(true);
    const geocoder = new window.google.maps.Geocoder();
    geocoder.geocode(
      {
        address: q,
        componentRestrictions: { country: countryBias },
      },
      (results: any[], status: string) => {
        setIsSearching(false);
        if (status === "OK" && results && results[0]?.geometry?.location) {
          const loc = results[0].geometry.location;
          const lat = loc.lat();
          const lng = loc.lng();
          if (mapInstanceRef.current && markerRef.current) {
            markerRef.current.setPosition({ lat, lng });
            markerRef.current.setVisible(true);
            mapInstanceRef.current.setCenter({ lat, lng });
            mapInstanceRef.current.setZoom(15);
          }
          const components: any[] = results[0].address_components || [];
          const localityComp = components.find((c) =>
            c.types?.some((t: string) =>
              ["sublocality", "sublocality_level_1", "locality", "administrative_area_level_1"].includes(t)
            )
          );
          onChangeRef.current({
            latitude: lat,
            longitude: lng,
            formattedAddress: results[0].formatted_address,
            areaHint: localityComp?.long_name,
          });
        } else {
          setGeoError(
            isAr
              ? "لم يتم العثور على الموقع. حاول كتابة اسم المنطقة أو حرّك الدبوس يدوياً."
              : "Location not found. Try a nearby landmark/street or tap directly on the map."
          );
        }
      }
    );
  };

  const handleApplyManualCoords = () => {
    setGeoError("");
    const parts = manualInput.split(/[,\s]+/).map((p) => Number(p.trim()));
    if (
      parts.length >= 2 &&
      Number.isFinite(parts[0]) &&
      Number.isFinite(parts[1]) &&
      Math.abs(parts[0]) <= 90 &&
      Math.abs(parts[1]) <= 180
    ) {
      reverseGeocodeAndEmit(parts[0], parts[1]);
    } else {
      setGeoError("Enter valid coordinates as 'latitude, longitude' (e.g. 25.1715, 51.6034).");
    }
  };

  return (
    <div
      className={`rounded-[8px] border p-3.5 space-y-3 ${
        isDark
          ? "bg-[#1a1a1a] border-[#333333] text-white"
          : "bg-[#fbf9f5] border-[#e5e5e5] text-[#1c1c1c]"
      }`}
    >
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
        <div className="flex items-center gap-2">
          <MapPin size={15} className="text-[#b6713e] shrink-0" />
          <div>
            <span className="text-xs font-bold block">
              {isAr ? "تحديد الموقع الدقيق عبر الخريطة (GPS)" : "Pin Exact Delivery Location (GPS)"}
            </span>
            <span className={`text-[10px] block ${isDark ? "text-neutral-400" : "text-neutral-500"}`}>
              {isAr
                ? "يُستخدم لحساب المسافة الفعلية من المتجر وتحديد رسوم التوصيل"
                : "Used to measure driving distance from our nearest boutique & calculate delivery fee"}
            </span>
          </div>
        </div>

        <button
          type="button"
          onClick={handleUseCurrentLocation}
          disabled={isLocating}
          className="inline-flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-[6px] text-xs font-bold bg-[#16a34a] hover:bg-[#15803d] text-white transition-colors shrink-0 cursor-pointer disabled:opacity-60"
        >
          {isLocating ? (
            <Loader2 size={13} className="animate-spin" />
          ) : (
            <Navigation size={13} />
          )}
          <span>{isAr ? "استخدام موقعي الحالي" : "Use My Current Location"}</span>
        </button>
      </div>

      {/* Search bar (shown when Google Maps JS SDK is active) */}
      {mapsEnabled && (
        <div className="flex gap-2">
          <div className="relative flex-1">
            <Search
              size={13}
              className={`absolute top-1/2 -translate-y-1/2 left-3 rtl:left-auto rtl:right-3 ${
                isDark ? "text-neutral-400" : "text-neutral-400"
              }`}
            />
            <input
              ref={searchInputRef}
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  e.preventDefault();
                  handleGeocodeSearch();
                }
              }}
              placeholder={
                isAr
                  ? "ابحث عن الحي، الشارع، أو معلم قريب..."
                  : "Search area, street, or nearby landmark..."
              }
              className={`w-full text-xs pl-8 pr-3 rtl:pl-3 rtl:pr-8 py-2 rounded-[6px] border focus:outline-none ${
                isDark
                  ? "bg-[#242424] border-[#383838] text-white focus:border-[#faedcd]"
                  : "bg-white border-[#e5e5e5] text-[#1c1c1c] focus:border-[#b6713e]"
              }`}
            />
          </div>
          <button
            type="button"
            onClick={handleGeocodeSearch}
            disabled={isSearching || !searchQuery.trim()}
            className={`px-3 py-2 rounded-[6px] text-xs font-bold border transition-colors cursor-pointer disabled:opacity-50 ${
              isDark
                ? "bg-[#2a2a2a] border-[#3c3c3c] text-[#faedcd] hover:bg-[#333]"
                : "bg-white border-[#e5e5e5] text-[#1c1c1c] hover:border-[#b6713e]"
            }`}
          >
            {isSearching ? <Loader2 size={13} className="animate-spin" /> : isAr ? "بحث" : "Find"}
          </button>
        </div>
      )}

      {/* Interactive Map Canvas */}
      {loadingConfig ? (
        <div
          className={`${heightClass} rounded-[6px] border flex items-center justify-center gap-2 text-xs ${
            isDark
              ? "bg-[#141414] border-[#2e2e2e] text-neutral-400"
              : "bg-white border-[#e5e5e5] text-neutral-500"
          }`}
        >
          <Loader2 size={15} className="animate-spin text-[#b6713e]" />
          <span>{isAr ? "جاري تحميل الخريطة..." : "Loading map..."}</span>
        </div>
      ) : mapsEnabled && !mapsLoadError ? (
        <div className="relative rounded-[6px] overflow-hidden border border-[#d8d2c5]">
          <div ref={mapContainerRef} className={`w-full ${heightClass}`} />
          <div className="bg-black/75 text-white text-[10px] px-2.5 py-1 flex items-center justify-between">
            <span>
              {isAr
                ? "انقر على الخريطة أو اسحب الدبوس لتحديد الموقع بدقة"
                : "Tap anywhere on the map or drag the pin to mark exact building"}
            </span>
            {hasPinned && (
              <span className="font-mono text-emerald-300">
                {latitude!.toFixed(5)}, {longitude!.toFixed(5)}
              </span>
            )}
          </div>
        </div>
      ) : (
        <div
          className={`p-3 rounded-[6px] border text-[11px] flex items-start gap-2 ${
            isDark
              ? "bg-[#141414] border-[#2e2e2e] text-neutral-400"
              : "bg-white border-[#e5e5e5] text-neutral-600"
          }`}
        >
          <AlertTriangle size={14} className="text-amber-500 shrink-0 mt-0.5" />
          <span>
            {mapsLoadError
              ? `Map preview unavailable (${mapsLoadError}). Use "Use My Current Location" above to share GPS coordinates.`
              : isAr
              ? "اضغط على زر \"استخدام موقعي الحالي\" أعلاه لمشاركة إحداثيات GPS الخاصة بك."
              : "Click \"Use My Current Location\" above to share your exact GPS coordinates."}
          </span>
        </div>
      )}

      {/* Optional manual lat,lng entry (for ERP admin store setup) */}
      {allowManualCoords && (
        <div className="flex items-center gap-2 pt-1">
          <input
            type="text"
            value={manualInput}
            onChange={(e) => setManualInput(e.target.value)}
            placeholder="Paste lat, lng (e.g. 25.1715, 51.6034)"
            className={`flex-1 text-xs px-3 py-1.5 rounded-[6px] border font-mono ${
              isDark
                ? "bg-[#242424] border-[#383838] text-white"
                : "bg-white border-[#e5e5e5] text-[#1c1c1c]"
            }`}
          />
          <button
            type="button"
            onClick={handleApplyManualCoords}
            className={`px-3 py-1.5 rounded-[6px] text-xs font-bold cursor-pointer ${
              isDark
                ? "bg-[#faedcd] text-[#1c1c1c] hover:bg-[#ebd59f]"
                : "bg-[#1c1c1c] text-white hover:bg-black"
            }`}
          >
            Set Coords
          </button>
        </div>
      )}

      {/* Status feedback */}
      {hasPinned && (
        <div
          className={`text-[11px] font-medium flex items-center gap-1.5 ${
            isDark ? "text-emerald-400" : "text-emerald-700"
          }`}
        >
          <CheckCircle2 size={13} className="shrink-0" />
          <span>
            {isAr
              ? `تم تحديد الإحداثيات (${latitude!.toFixed(5)}, ${longitude!.toFixed(5)})`
              : `Location pinned (${latitude!.toFixed(5)}, ${longitude!.toFixed(5)})`}
          </span>
        </div>
      )}

      {geoError && (
        <p className="text-[11px] text-red-500 font-medium">{geoError}</p>
      )}
    </div>
  );
}
