"use client";

import Link from "next/link";
import dynamic from "next/dynamic";
import { useEffect, useMemo, useState } from "react";
import {
  Volume2,
  Share2,
  MapPin,
  PlusCircle,
  LocateFixed,
  Search,
  X,
  BedDouble,
  Users,
  Utensils,
  Sparkles,
  ThermometerSnowflake,
  PhoneCall,
  CheckCircle2,
  ShieldCheck,
} from "lucide-react";
import {
  API_URL,
  ColdSpot,
  Shelter,
  WeatherInfo,
  createColdSpotApi,
  createShelterApi,
  fetchShelters,
  fetchWeatherApi,
  updateColdSpotStatusApi,
} from "@/lib/api";
import { useLang } from "@/lib/i18n";
import { useAuth } from "@/lib/auth";
import { validateIndiaPhoneClient, validatePin4Client } from "@/lib/validators";
import Sticker3D from "@/components/Sticker3D";
import type { LiveRoute, MapPin as ViewportPin } from "@/components/map/MapViewport";

const MapViewport = dynamic(() => import("@/components/map/MapViewport"), {
  ssr: false,
  loading: () => (
    <div className="w-full h-72 sm:h-80 rounded-3xl bg-lilac animate-pulse flex items-center justify-center text-sm font-semibold text-plum-muted">
      Loading map...
    </div>
  ),
});

export default function SheltersPage() {
  const { lang, t } = useLang();
  const isHi = lang === "hi";
  const { token, user } = useAuth();
  const [filter, setFilter] = useState("all");
  const [center, setCenter] = useState<[number, number]>([28.6675, 77.2273]);
  const [userLocation, setUserLocation] = useState<[number, number] | null>(null);
  const [locationLabel, setLocationLabel] = useState("Kashmere Gate, Delhi");
  const [searchQuery, setSearchQuery] = useState("");
  const [searching, setSearching] = useState(false);
  const [shelters, setShelters] = useState<Shelter[]>([]);
  const [coldSpots, setColdSpots] = useState<ColdSpot[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [speakingId, setSpeakingId] = useState<string | null>(null);
  const [speakingText, setSpeakingText] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [showColdModal, setShowColdModal] = useState(false);
  const [csLandmark, setCsLandmark] = useState("");
  const [csCount, setCsCount] = useState(4);
  const [csConsent, setCsConsent] = useState(false);
  const [csError, setCsError] = useState<string | null>(null);
  const [dispatchHint, setDispatchHint] = useState<string | null>(null);
  const [pinnedMsg, setPinnedMsg] = useState(false);
  const [weather, setWeather] = useState<WeatherInfo | null>(null);
  const [showAddShelter, setShowAddShelter] = useState(false);
  const [shName, setShName] = useState("");
  const [shLandmark, setShLandmark] = useState("");
  const [shLatLng, setShLatLng] = useState<[number, number] | null>(null);
  const [shBeds, setShBeds] = useState(10);
  const [shHelpline, setShHelpline] = useState("112");
  const [shPin, setShPin] = useState("");
  const [shConsent, setShConsent] = useState(false);
  const [shErr, setShErr] = useState<string | null>(null);
  const [shSuccess, setShSuccess] = useState<string | null>(null);

  useEffect(() => {
    fetchShelters(filter, center[0], center[1]).then((res) => {
      setShelters(res.shelters);
      setColdSpots(res.cold_spots);
    });
    fetchWeatherApi(center[0], center[1]).then((w) => setWeather(w));
  }, [filter, center]);

  const handleUseGps = () => {
    if (!navigator.geolocation) return;
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const coords: [number, number] = [pos.coords.latitude, pos.coords.longitude];
        setCenter(coords);
        setUserLocation(coords);
        setLocationLabel(
          `GPS (${pos.coords.latitude.toFixed(3)}, ${pos.coords.longitude.toFixed(3)})`
        );
      },
      () => {
        setLocationLabel("GPS permission denied · search any Indian city below");
      }
    );
  };

  const handlePlaceSearch = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!searchQuery.trim()) return;
    setSearching(true);
    try {
      const resp = await fetch(
        `https://nominatim.openstreetmap.org/search?format=json&countrycodes=in&limit=1&q=${encodeURIComponent(
          searchQuery
        )}`
      );
      const hits = await resp.json();
      if (Array.isArray(hits) && hits.length > 0) {
        const coords: [number, number] = [parseFloat(hits[0].lat), parseFloat(hits[0].lon)];
        setCenter(coords);
        setUserLocation(coords);
        setLocationLabel(hits[0].display_name.split(",").slice(0, 2).join(", "));
      }
    } finally {
      setSearching(false);
    }
  };

  const activeRoute = useMemo<LiveRoute | null>(() => {
    if (!selectedId) return null;
    const target = shelters.find((s) => s.shelter_id === selectedId);
    if (!target) return null;
    return {
      origin: userLocation || center,
      dest: [target.lat, target.lng],
      originLabel: locationLabel,
      destLabel: target.name,
      animate: true,
    };
  }, [selectedId, shelters, userLocation, center, locationLabel]);

  const mapPins = useMemo<ViewportPin[]>(() => {
    const shPins: ViewportPin[] = shelters.map((s) => ({
      id: s.shelter_id,
      title: s.name,
      subtitle:
        s.capacity_verified !== false && s.beds_open !== null
          ? `${s.beds_open} ${t.shelters.bedsOpen} · ${s.landmark}`
          : `OpenStreetMap Directory · ${s.landmark}`,
      lat: s.lat,
      lng: s.lng,
      eloc: s.eloc,
      kind: "shelter",
    }));
    const csPins: ViewportPin[] = coldSpots.map((c) => ({
      id: c.spot_id,
      title: `Cold Spot (${c.headcount})`,
      subtitle: c.landmark,
      lat: c.lat,
      lng: c.lng,
      kind: "coldspot",
    }));
    return [...shPins, ...csPins];
  }, [shelters, coldSpots, t.shelters.bedsOpen]);

  const playHindiAudio = async (s: Shelter) => {
    setSpeakingId(s.shelter_id);
    setSpeakingText(`${s.name}: ${s.hindi_summary}`);
    try {
      const resp = await fetch(`${API_URL}/shelters/${s.shelter_id}/audio`);
      if (resp.ok) {
        const data = await resp.json();
        if (data.text) setSpeakingText(`${s.name}: ${data.text}`);
        if (data.audio_url) {
          const audio = new Audio(data.audio_url);
          audio.onended = () => setSpeakingId(null);
          await audio.play();
          return;
        }
      }
    } catch {
      // Fall back to browser hi-IN speech synthesis locally
    }

    if (typeof window !== "undefined" && "speechSynthesis" in window) {
      window.speechSynthesis.cancel();
      const utter = new SpeechSynthesisUtterance(s.hindi_summary);
      utter.lang = "hi-IN";
      utter.rate = 0.95;
      utter.onend = () => setSpeakingId(null);
      window.speechSynthesis.speak(utter);
      setTimeout(() => setSpeakingId((cur) => (cur === s.shelter_id ? null : cur)), 5500);
    } else {
      setTimeout(() => setSpeakingId(null), 2500);
    }
  };

  const shareWhatsApp = (s: Shelter) => {
    const capText =
      s.capacity_verified !== false && s.beds_open !== null
        ? `${s.beds_open} beds open`
        : "Call helpline to confirm beds";
    const text = `${s.name} (${capText}) · ${s.landmark} | Helpline: ${s.helpline || "112"} | https://maps.google.com/?q=${s.lat},${s.lng}`;
    navigator.clipboard?.writeText(text);
    setCopiedId(s.shelter_id);
    setTimeout(() => setCopiedId(null), 2200);
  };

  return (
    <main className="max-w-6xl mx-auto px-4 sm:px-6 py-8 space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-3xl sm:text-4xl text-plum">{t.shelters.title}</h1>
          <p className="text-sm text-plum-muted">{t.shelters.sub}</p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => {
              setShLatLng(null);
              setShowAddShelter((v) => !v);
            }}
            className="clean-btn bg-white border border-plum/15 text-plum rounded-full px-4 py-2.5 text-xs sm:text-sm font-extrabold inline-flex items-center gap-1.5"
          >
            <PlusCircle className="w-4 h-4 text-emerald-600" />
            Add / Verify Shelter
          </button>
          <button
            type="button"
            onClick={() => setShowColdModal((v) => !v)}
            className="clean-btn goo-amber rounded-full px-5 py-2.5 text-xs sm:text-sm font-extrabold inline-flex items-center gap-2"
          >
            <PlusCircle className="w-4 h-4" />
            {t.shelters.pinBtn}
          </button>
        </div>
      </div>

      {showAddShelter && (
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            setShErr(null);
            setShSuccess(null);
            if (!shConsent) {
              setShErr("DPDP Act 2023 consent is required to register a shelter.");
              return;
            }
            if (shName.trim().length < 3 || shLandmark.trim().length < 4) {
              setShErr("Enter shelter name (3+ chars) and landmark (4+ chars).");
              return;
            }
            const phoneErr = validateIndiaPhoneClient(shHelpline);
            if (phoneErr) {
              setShErr(phoneErr);
              return;
            }
            const pinErr = validatePin4Client(shPin);
            if (pinErr) {
              setShErr(pinErr);
              return;
            }
            try {
              const targetCoords = shLatLng || center;
              await createShelterApi(
                {
                  name: shName,
                  landmark: shLandmark,
                  lat: targetCoords[0],
                  lng: targetCoords[1],
                  beds_open: shBeds,
                  blankets_needed: 15,
                  meals_needed: 25,
                  helpline: shHelpline,
                  pin: shPin,
                  dpdp_consent: shConsent,
                },
                token
              );
              setShowAddShelter(false);
              setShName("");
              setShLandmark("");
              setShPin("");
              setShConsent(false);
              setShSuccess(`Verified shelter added near ${locationLabel}!`);
              fetchShelters(filter, center[0], center[1]).then((r) => setShelters(r.shelters));
            } catch (err) {
              setShErr(err instanceof Error ? err.message : "Could not register shelter.");
            }
          }}
          className="goo-capsule rounded-3xl p-4 sm:p-5 space-y-3 border border-emerald-300"
        >
          <div className="flex items-center justify-between">
            <h2 className="font-extrabold text-sm text-plum">
              Register or Verify a Local Shelter in {locationLabel}
            </h2>
            <button type="button" onClick={() => setShowAddShelter(false)} aria-label="Close">
              <X className="w-4 h-4 text-plum-muted" />
            </button>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <input
              required
              value={shName}
              onChange={(e) => setShName(e.target.value)}
              placeholder="Shelter / Gurudwara Name"
              className="rounded-2xl bg-white border border-plum/15 px-3 py-2 text-xs sm:text-sm text-plum"
            />
            <input
              required
              value={shLandmark}
              onChange={(e) => setShLandmark(e.target.value)}
              placeholder="Street Landmark / Area"
              className="rounded-2xl bg-white border border-plum/15 px-3 py-2 text-xs sm:text-sm text-plum"
            />
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <label className="text-[11px] font-bold text-plum space-y-1">
              <span>Beds Open Now</span>
              <input
                type="number"
                min={0}
                max={500}
                value={shBeds}
                onChange={(e) => setShBeds(Number(e.target.value))}
                className="w-full rounded-xl bg-white border border-plum/15 px-3 py-2 text-xs text-plum"
              />
            </label>
            <label className="text-[11px] font-bold text-plum space-y-1">
              <span>Caretaker / Helpline Phone</span>
              <input
                required
                value={shHelpline}
                onChange={(e) => setShHelpline(e.target.value)}
                placeholder="112 or Caretaker Contact"
                className="w-full rounded-xl bg-white border border-plum/15 px-3 py-2 text-xs text-plum"
              />
            </label>
            <label className="text-[11px] font-bold text-plum space-y-1">
              <span>4-Digit Gate Delivery PIN</span>
              <input
                required
                maxLength={4}
                value={shPin}
                onChange={(e) => setShPin(e.target.value)}
                placeholder="e.g. 5291"
                className="w-full rounded-xl bg-white border border-plum/15 px-3 py-2 text-xs text-plum"
              />
            </label>
          </div>
          <label className="flex items-start gap-2 text-xs text-plum cursor-pointer">
            <input
              type="checkbox"
              checked={shConsent}
              onChange={(e) => setShConsent(e.target.checked)}
              className="mt-0.5 rounded border-plum/30"
            />
            <span>
              <strong>DPDP Act 2023 Consent:</strong> I confirm capacity details are accurate and consent to listing this public shelter on Kosa.
            </span>
          </label>
          {shErr && (
            <div className="rounded-xl bg-rose-50 border border-rose-200 px-3 py-2 text-xs font-bold text-rose-800">
              {shErr}
            </div>
          )}
          <button type="submit" className="clean-btn goo-plum rounded-full px-5 py-2 text-xs font-bold">
            Save Verified Shelter
          </button>
        </form>
      )}

      {shSuccess && (
        <div className="rounded-2xl bg-emerald-50 border border-emerald-200 p-3.5 text-xs sm:text-sm font-bold text-emerald-950">
          {shSuccess}
        </div>
      )}

      {showColdModal && (
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            setCsError(null);
            if (!csLandmark.trim()) return;
            if (!csConsent) {
              setCsError("DPDP Act 2023 consent is required before submitting a rescue landmark.");
              return;
            }
            try {
              const res = await createColdSpotApi({
                landmark: csLandmark,
                lat: center[0],
                lng: center[1],
                headcount: csCount,
                needs: ["blankets", "food"],
                dpdp_consent: csConsent,
              });
              setColdSpots((prev) => [res.cold_spot, ...prev]);
              setShowColdModal(false);
              setCsLandmark("");
              setCsConsent(false);
              setPinnedMsg(true);
            } catch (err) {
              setCsError(err instanceof Error ? err.message : "Failed to save rescue alert.");
            }
          }}
          className="goo-capsule rounded-3xl p-4 sm:p-5 space-y-3 border border-amber/30"
        >
          <div className="flex items-center justify-between">
            <h2 className="font-extrabold text-sm text-plum">{t.shelters.modalTitle}</h2>
            <button type="button" onClick={() => setShowColdModal(false)} aria-label="Close">
              <X className="w-4 h-4 text-plum-muted" />
            </button>
          </div>
          <p className="text-[11px] font-semibold text-plum-muted bg-lilac/80 rounded-xl px-3 py-1.5">
            <strong>DAY-NULM SUH Dignity Rule:</strong> Share landmark &amp; headcount only; never upload names or photos of sleeping individuals without consent.
          </p>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <input
              required
              value={csLandmark}
              onChange={(e) => setCsLandmark(e.target.value)}
              placeholder={t.shelters.modalLandmark}
              className="sm:col-span-2 rounded-2xl bg-white border border-plum/15 px-3 py-2 text-xs sm:text-sm text-plum"
            />
            <input
              type="number"
              min={1}
              max={100}
              value={csCount}
              onChange={(e) => setCsCount(Number(e.target.value))}
              aria-label={t.shelters.modalHeadcount}
              className="rounded-2xl bg-white border border-plum/15 px-3 py-2 text-xs sm:text-sm text-plum"
            />
          </div>
          <label className="flex items-start gap-2 text-xs text-plum cursor-pointer">
            <input
              type="checkbox"
              checked={csConsent}
              onChange={(e) => setCsConsent(e.target.checked)}
              className="mt-0.5 rounded border-plum/30"
            />
            <span>
              <strong>DPDP Act 2023 Consent:</strong> Report this temporary location (auto-expires in 4 hours) strictly for winter rescue dispatch.
            </span>
          </label>
          {csError && (
            <div className="rounded-xl bg-rose-50 border border-rose-200 px-3 py-2 text-xs font-bold text-rose-800">
              {csError}
            </div>
          )}
          <button type="submit" className="clean-btn goo-plum rounded-full px-5 py-2 text-xs font-bold">
            {t.shelters.modalSubmit}
          </button>
        </form>
      )}

      {/* Live Place Search + GPS Bar */}
      <form
        onSubmit={handlePlaceSearch}
        className="goo-capsule rounded-3xl sm:rounded-full p-2 flex flex-col sm:flex-row items-stretch sm:items-center gap-2"
      >
        <div className="flex items-center gap-2 flex-1 px-3">
          <Search className="w-4 h-4 text-plum-muted shrink-0" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder={t.shelters.searchPlaceholder}
            className="w-full bg-transparent text-sm text-plum placeholder:text-plum-muted/70 focus:outline-none py-1.5"
          />
        </div>
        <div className="flex items-center gap-2">
          <button
            type="submit"
            disabled={searching}
            className="clean-btn goo-plum rounded-full px-4 py-2 text-xs font-bold shrink-0"
          >
            {searching ? "..." : t.shelters.searchBtn}
          </button>
          <button
            type="button"
            onClick={handleUseGps}
            className="clean-btn bg-white border border-plum/15 rounded-full px-4 py-2 text-xs font-bold text-plum inline-flex items-center gap-1.5 shrink-0"
          >
            <LocateFixed className="w-3.5 h-3.5 text-amber" />
            {t.shelters.useGps}
          </button>
        </div>
      </form>

      <div className="flex flex-wrap items-center justify-between gap-2 text-xs font-bold text-plum-muted">
        <div>
          📍 {isHi ? "सक्रिय मैप केंद्र:" : "Active Map Center:"}{" "}
          <span className="text-plum">{locationLabel}</span>
        </div>
        {weather && (
          <div
            className={`inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full text-xs font-extrabold ${
              weather.alert_level === "CRITICAL"
                ? "bg-coral text-white"
                : weather.alert_level === "COLD_WAVE"
                ? "bg-[#fff3cd] text-[#7c2d12]"
                : "bg-[#dffaf3] text-[#065f46]"
            }`}
          >
            <ThermometerSnowflake className="w-3.5 h-3.5" />
            <span>
              {weather.temp_c}°C ({isHi ? "महसूस" : "Feels"} {weather.feels_like_c}°C · {isHi ? "हवा" : "Wind"} {weather.wind_kmh} km/h) ·{" "}
              {weather.alert_level === "CRITICAL"
                ? isHi ? "अत्यधिक शीतलहर अलर्ट" : "Critical Cold Alert"
                : weather.alert_level === "COLD_WAVE"
                ? isHi ? "सर्द रात बचाव सक्रिय" : "Winter Rescue Active"
                : isHi ? "रात्रि निगरानी" : "Night Watch"}
            </span>
          </div>
        )}
      </div>

      {speakingText && (
        <div className="rounded-2xl bg-[#fff3cd] border border-amber/40 px-4 py-3 text-xs sm:text-sm font-bold text-plum flex items-center justify-between gap-3">
          <div className="inline-flex items-center gap-2">
            <Volume2 className="w-4 h-4 text-amber shrink-0" />
            <span>{speakingText}</span>
          </div>
          <button
            type="button"
            onClick={() => setSpeakingText(null)}
            aria-label="Dismiss guidance"
            className="text-plum-muted hover:text-plum"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Real Municipal & National Rescue Helplines */}
      <div className="goo-capsule rounded-2xl px-4 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs">
        <span className="font-extrabold text-plum inline-flex items-center gap-1.5">
          <PhoneCall className="w-3.5 h-3.5 text-coral" />
          {isHi ? "24x7 रैन बसेरा व बचाव हेल्पलाइन:" : "24x7 Rain Basera & Rescue Helplines:"}
        </span>
        <div className="flex flex-wrap gap-2 font-bold">
          <a href="tel:14461" className="px-2.5 py-1 rounded-full bg-white text-plum hover:bg-lilac transition">
            Delhi DUSIB: 14461
          </a>
          <a href="tel:1916" className="px-2.5 py-1 rounded-full bg-white text-plum hover:bg-lilac transition">
            Mumbai BMC: 1916
          </a>
          <a href="tel:112" className="px-2.5 py-1 rounded-full bg-coral text-white">
            Pan-India Emergency: 112
          </a>
        </div>
      </div>

      {pinnedMsg && (
        <div className="rounded-2xl bg-emerald-50 border border-emerald-200 p-3.5 text-xs sm:text-sm font-semibold text-emerald-950">
          Cold Spot pinned near {locationLabel} for nearby volunteers.
        </div>
      )}

      {/* Filter Pills */}
      <div className="flex flex-wrap gap-2">
        {(
          [
            ["all", t.shelters.filters.all, Sparkles],
            ["beds", t.shelters.filters.beds, BedDouble],
            ["women", t.shelters.filters.women, Users],
            ["food", t.shelters.filters.food, Utensils],
          ] as const
        ).map(([key, label, Icon]) => (
          <button
            key={key}
            type="button"
            onClick={() => setFilter(key)}
            className={`px-4 py-1.5 rounded-full text-xs font-bold inline-flex items-center gap-1.5 transition ${
              filter === key ? "bg-plum text-white" : "bg-lilac text-plum hover:bg-plum/10"
            }`}
          >
            <Icon className="w-3.5 h-3.5" />
            {label}
          </button>
        ))}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <div className="lg:col-span-6 lg:sticky lg:top-20 space-y-3">
          <MapViewport
            center={center}
            userLocation={userLocation}
            pins={mapPins}
            selectedId={selectedId}
            activeRoute={activeRoute}
            onSelectPin={(id) => setSelectedId(id)}
            heightClass="h-72 sm:h-[440px]"
          />
          {coldSpots.map((cs) => {
            const status = cs.status || "REPORTED";
            return (
              <div
                key={cs.spot_id}
                className="rounded-2xl bg-[#ffe9ef] border border-coral/30 p-3.5 flex flex-wrap items-center justify-between gap-3 text-xs"
              >
                <div className="flex items-center gap-3">
                  <Sticker3D kind="coldspot" size={40} />
                  <div>
                    <div className="font-extrabold text-plum">
                      Rescue Alert · {cs.headcount} people
                    </div>
                    <div className="text-plum-muted">{cs.landmark}</div>
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  <span
                    className={`px-2.5 py-1 rounded-full font-bold shrink-0 ${
                      status === "SHELTERED"
                        ? "bg-emerald-600 text-white"
                        : status === "DISPATCHED"
                        ? "bg-amber text-plum"
                        : "bg-coral text-white"
                    }`}
                  >
                    {status === "SHELTERED"
                      ? "Sheltered"
                      : status === "DISPATCHED"
                      ? "Van Dispatched"
                      : "Reported"}
                  </span>
                  {status !== "SHELTERED" && (
                    <button
                      type="button"
                      onClick={async () => {
                        setDispatchHint(null);
                        if (!token || !user) {
                          setDispatchHint(
                            "Volunteer or Shelter Manager sign-in is required to dispatch rescue vans (/dispatch or /admin)."
                          );
                          return;
                        }
                        const nextStatus = status === "REPORTED" ? "DISPATCHED" : "SHELTERED";
                        try {
                          const updated = await updateColdSpotStatusApi(cs.spot_id, nextStatus, token);
                          setColdSpots((prev) =>
                            prev.map((x) => (x.spot_id === cs.spot_id ? updated.cold_spot : x))
                          );
                        } catch (err) {
                          setDispatchHint(err instanceof Error ? err.message : "Dispatch update rejected.");
                        }
                      }}
                      className="clean-btn px-2.5 py-1 rounded-full bg-white text-plum font-bold inline-flex items-center gap-1"
                    >
                      <CheckCircle2 className="w-3 h-3 text-emerald-600" />
                      {status === "REPORTED" ? "Dispatch Van" : "Mark Sheltered"}
                    </button>
                  )}
                </div>
              </div>
            );
          })}
          {dispatchHint && (
            <div className="rounded-2xl bg-amber/15 border border-amber p-3 text-xs font-bold text-plum">
              {dispatchHint}{" "}
              <Link href="/dispatch" className="underline text-coral">
                Sign in on Volunteer Dispatch →
              </Link>
            </div>
          )}

          {/* City Coverage & Resident Dignity Card */}
          <div className="goo-capsule rounded-3xl p-4 space-y-2 text-xs">
            <div className="flex items-center justify-between font-extrabold text-plum">
              <span>{isHi ? "क्षेत्रीय आश्रय विवरण" : "Area Coverage Summary"}</span>
              <span className="px-2.5 py-0.5 rounded-full bg-[#e6fbf5] text-[#065f46]">
                {shelters.filter((s) => s.capacity_verified !== false).length}{" "}
                {isHi ? "सत्यापित" : "Verified"} · {shelters.filter((s) => s.capacity_verified === false).length}{" "}
                OSM
              </span>
            </div>
            <p className="text-[11px] text-plum-muted leading-relaxed">
              {isHi
                ? "DAY-NULM आश्रय मानक: 24x7 निःशुल्क प्रवेश, महिलाओं व परिवारों के लिए सुरक्षित व्यवस्था, और बिना सहमति के फोटो निषेध।"
                : "DAY-NULM SUH Standards: Free 24x7 entry, 50 sq.ft/bed space norm, safe women's wings, and zero non-consented photography."}
            </p>
          </div>
        </div>

        <div className="lg:col-span-6 lg:max-h-[680px] lg:overflow-y-auto lg:pr-2 space-y-3">
          {shelters.map((s) => (
            <article
              key={s.shelter_id}
              className={`goo-capsule rounded-3xl p-4 space-y-2.5 transition ${
                selectedId === s.shelter_id ? "ring-2 ring-amber" : ""
              }`}
            >
              <div className="flex items-start justify-between gap-3">
                <div className="flex items-start gap-3">
                  <Sticker3D kind="shelter" size={48} />
                  <div>
                    <h2 className="font-extrabold text-base sm:text-lg text-plum">{s.name}</h2>
                    <p className="text-xs text-plum-muted flex items-center gap-1 mt-0.5">
                      <MapPin className="w-3.5 h-3.5 text-amber shrink-0" />
                      {s.landmark}
                    </p>
                  </div>
                </div>
                {s.capacity_verified !== false && s.beds_open !== null ? (
                  <span className="px-3 py-1 rounded-full text-xs font-bold bg-[#d1fae5] text-[#065f46] shrink-0">
                    {s.beds_open} {t.shelters.bedsOpen}
                  </span>
                ) : (
                  <span className="px-3 py-1 rounded-full text-[11px] font-bold bg-[#eef2ff] text-plum shrink-0">
                    OSM Directory
                  </span>
                )}
              </div>

              <div className="flex flex-wrap gap-2 text-[11px] font-bold">
                <span className="px-2.5 py-1 rounded-full bg-lilac text-plum">
                  {s.distance_km !== undefined ? `${s.distance_km} km away` : "Nearby"}
                </span>
                {s.shelter_type && (
                  <span className="px-2.5 py-1 rounded-full bg-[#eef2ff] text-plum">
                    {s.shelter_type}
                  </span>
                )}
                {s.capacity_verified !== false && s.blankets_needed !== null && s.meals_needed !== null ? (
                  <span className="px-2.5 py-1 rounded-full bg-lilac text-plum-muted">
                    Needs: {s.blankets_needed} Blankets · {s.meals_needed} Meals
                  </span>
                ) : (
                  <span className="px-2.5 py-1 rounded-full bg-amber/15 text-plum">
                    Live bed count unverified: call or add capacity
                  </span>
                )}
              </div>

              {s.facilities && s.facilities.length > 0 && (
                <div className="flex flex-wrap gap-1.5 text-[11px] font-semibold text-plum-muted">
                  {s.facilities.map((fac) => (
                    <span key={fac} className="px-2 py-0.5 rounded-full bg-white border border-plum/10">
                      ✓ {fac}
                    </span>
                  ))}
                </div>
              )}

              {s.suh_norms && (
                <div className="flex flex-wrap items-center gap-2 text-[11px] font-bold text-emerald-900 bg-emerald-50/70 rounded-xl px-2.5 py-1.5">
                  <ShieldCheck className="w-3.5 h-3.5 shrink-0" />
                  <span>SUH Norms: {s.suh_norms.space_sqft_per_bed} sq.ft/bed</span>
                  {s.suh_norms.separate_women_wing && <span>· Women Safe Wing</span>}
                  {s.suh_norms.free_24x7_entry && <span>· Free 24x7</span>}
                  <Link href="/privacy" className="ml-auto underline text-plum">
                    Report Issue
                  </Link>
                </div>
              )}

              <div className="flex flex-wrap gap-1.5 pt-1">
                <button
                  type="button"
                  onClick={() => setSelectedId(s.shelter_id)}
                  className="clean-btn px-3 py-1.5 rounded-full text-[11px] font-bold bg-[#e6fbf5] text-[#065f46]"
                >
                  {isHi ? "मार्ग देखें" : "Show Route"}
                </button>
                <a
                  href={`tel:${s.helpline || "112"}`}
                  className="clean-btn px-3 py-1.5 rounded-full text-[11px] font-bold bg-white border border-plum/15 text-plum inline-flex items-center gap-1"
                >
                  <PhoneCall className="w-3 h-3 text-coral" />
                  {isHi ? `कॉल ${s.helpline || "112"}` : `Call ${s.helpline || "112"}`}
                </a>
                {s.capacity_verified === false && (
                  <button
                    type="button"
                    onClick={() => {
                      setShName(s.name);
                      setShLandmark(s.landmark);
                      setShLatLng([s.lat, s.lng]);
                      setShowAddShelter(true);
                    }}
                    className="clean-btn px-3 py-1.5 rounded-full text-[11px] font-bold bg-[#fff3cd] text-[#7c2d12]"
                  >
                    {isHi ? "क्षमता जोड़ें" : "Verify Capacity"}
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => playHindiAudio(s)}
                  className="clean-btn px-3 py-1.5 rounded-full text-[11px] font-bold bg-white border border-plum/15 text-plum inline-flex items-center gap-1"
                >
                  <Volume2 className="w-3 h-3 text-amber" />
                  {speakingId === s.shelter_id ? t.shelters.playingHindi : t.shelters.listenHindi}
                </button>
                <a
                  href={`https://wa.me/?text=${encodeURIComponent(
                    `${s.name} · ${s.landmark} | Helpline: ${s.helpline || "112"} | https://maps.google.com/?q=${s.lat},${s.lng}`
                  )}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="clean-btn px-3 py-1.5 rounded-full text-[11px] font-bold bg-[#d1fae5] text-[#065f46] inline-flex items-center gap-1"
                >
                  WhatsApp
                </a>
                <button
                  type="button"
                  onClick={() => shareWhatsApp(s)}
                  className="clean-btn goo-plum px-3 py-1.5 rounded-full text-[11px] font-bold inline-flex items-center gap-1"
                >
                  <Share2 className="w-3 h-3" />
                  {copiedId === s.shelter_id ? t.shelters.copied : t.shelters.shareLoc}
                </button>
              </div>
            </article>
          ))}
        </div>
      </div>
    </main>
  );
}
