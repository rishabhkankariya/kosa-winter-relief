"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import dynamic from "next/dynamic";
import {
  RefreshCw,
  MapPin,
  ShieldCheck,
  KeyRound,
  Navigation,
  FileCheck2,
  Clock,
  Search,
  LocateFixed,
} from "lucide-react";
import {
  ImpactSummary,
  ReliefBundle,
  Shelter,
  VerifiedDelivery,
  ActiveClaim,
  claimBundleApi,
  deliverClaimApi,
  fetchBundles,
  fetchImpactApi,
  fetchMyClaimsApi,
  fetchRecentDeliveriesApi,
  fetchShelters,
} from "@/lib/api";
import { useLang } from "@/lib/i18n";
import { useAuth } from "@/lib/auth";
import AuthGateCard from "@/components/AuthGateCard";
import Sticker3D from "@/components/Sticker3D";

const MapViewport = dynamic(() => import("@/components/map/MapViewport"), {
  ssr: false,
  loading: () => (
    <div className="w-full h-[300px] sm:h-[340px] rounded-3xl bg-cream-deep/60 animate-pulse flex items-center justify-center text-xs font-bold text-plum-muted">
      Loading street navigation map...
    </div>
  ),
});

function formatIstTime(epochSec: number): string {
  if (!epochSec) return "";
  try {
    return new Date(epochSec * 1000).toLocaleTimeString("en-IN", {
      timeZone: "Asia/Kolkata",
      hour: "2-digit",
      minute: "2-digit",
    });
  } catch {
    return "";
  }
}

export default function DispatchPage() {
  const { t } = useLang();
  const { token, user } = useAuth();
  const [bundles, setBundles] = useState<ReliefBundle[]>([]);
  const [shelters, setShelters] = useState<Shelter[]>([]);
  const [deliveries, setDeliveries] = useState<VerifiedDelivery[]>([]);
  const [myActiveClaims, setMyActiveClaims] = useState<ActiveClaim[]>([]);
  const [claimedIds, setClaimedIds] = useState<Record<string, string>>({});
  const [selectedTargets, setSelectedTargets] = useState<Record<string, string>>({});
  const [activeClaimId, setActiveClaimId] = useState<string | null>(null);
  const [pinInput, setPinInput] = useState("");
  const [pinStatus, setPinStatus] = useState<string | null>(null);
  const [latestReceipt, setLatestReceipt] = useState<{
    claim_id: string;
    target_shelter_name: string;
    claimed_qty: number;
    receipt_hash: string;
  } | null>(null);
  const [errorBanner, setErrorBanner] = useState<string | null>(null);
  const [impact, setImpact] = useState<ImpactSummary>({
    blankets_delivered: 25,
    meals_rescued: 40,
    total_open_beds: 29,
    verified_deliveries_count: 2,
    active_shelters: 3,
    open_bundles_qty: 0,
    active_rescue_alerts: 1,
  });
  const [claimQty, setClaimQty] = useState<Record<string, number>>({});
  const [routeActive, setRouteActive] = useState(false);
  const [activeBundleId, setActiveBundleId] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [lastSyncedIst, setLastSyncedIst] = useState<string>("");
  const [center, setCenter] = useState<[number, number]>([28.6675, 77.2273]);
  const [citySearch, setCitySearch] = useState("");
  const [locationLabel, setLocationLabel] = useState("Kashmere Gate, Delhi (Search any Indian city)");
  const [searchingCity, setSearchingCity] = useState(false);

  const isVolunteer = Boolean(
    token && user && (user.role === "volunteer" || user.role === "shelter_manager")
  );

  const refreshQueue = (lat = center[0], lng = center[1]) => {
    setRefreshing(true);
    const claimsPromise =
      token && user ? fetchMyClaimsApi(token) : Promise.resolve({ claims: [] });
    Promise.all([
      fetchBundles(lat, lng),
      fetchShelters("all", lat, lng),
      fetchImpactApi(),
      fetchRecentDeliveriesApi(),
      claimsPromise,
    ])
      .then(([bRes, sRes, imp, delivRes, myRes]) => {
        setBundles(bRes.bundles);
        if (bRes.bundles.length > 0) {
          setActiveBundleId(bRes.bundles[0].bundle_id);
        }
        setShelters(sRes.shelters);
        setImpact((prev) => ({ ...prev, ...imp }));
        setDeliveries(delivRes.deliveries);
        const pending = myRes.claims.filter(
          (c) => c.status === "IN_TRANSIT" || c.status === "REROUTED"
        );
        setMyActiveClaims(pending);
        if (pending.length > 0) {
          setActiveClaimId((prev) =>
            prev && pending.some((p) => p.claim_id === prev) ? prev : pending[0].claim_id
          );
          setRouteActive(true);
        }
        setLastSyncedIst(formatIstTime(Math.floor(Date.now() / 1000)));
      })
      .finally(() => setRefreshing(false));
  };

  useEffect(() => {
    refreshQueue(center[0], center[1]);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [center, token, user?.user_id]);

  const handleCitySearch = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!citySearch.trim()) return;
    setSearchingCity(true);
    try {
      const resp = await fetch(
        `https://nominatim.openstreetmap.org/search?format=json&countrycodes=in&limit=1&q=${encodeURIComponent(
          citySearch
        )}`
      );
      const hits = await resp.json();
      if (Array.isArray(hits) && hits.length > 0) {
        const next: [number, number] = [parseFloat(hits[0].lat), parseFloat(hits[0].lon)];
        setLocationLabel(hits[0].display_name.split(",").slice(0, 2).join(", "));
        setCenter(next);
      }
    } finally {
      setSearchingCity(false);
    }
  };

  const handleUseGps = () => {
    if (!navigator.geolocation) return;
    navigator.geolocation.getCurrentPosition((pos) => {
      const next: [number, number] = [pos.coords.latitude, pos.coords.longitude];
      setLocationLabel(`GPS (${pos.coords.latitude.toFixed(3)}, ${pos.coords.longitude.toFixed(3)})`);
      setCenter(next);
    });
  };

  const handleClaim = async (b: ReliefBundle) => {
    setErrorBanner(null);
    if (!token || !user) {
      setErrorBanner("Sign in as a verified volunteer above before claiming a bundle.");
      return;
    }
    setActiveBundleId(b.bundle_id);
    setRouteActive(true);
    const targetId = selectedTargets[b.bundle_id] || b.target_shelter_id;
    const qtyToClaim = Math.min(b.available_qty, Math.max(1, claimQty[b.bundle_id] ?? b.available_qty));
    try {
      const res = await claimBundleApi(b.bundle_id, qtyToClaim, token, user.name, targetId);
      if (res.status === 200) {
        const cid = (res.data?.claim as { claim_id?: string } | undefined)?.claim_id || null;
        if (cid) setActiveClaimId(cid);
        setClaimedIds((prev) => ({ ...prev, [b.bundle_id]: `${t.dispatch.claimedMsg} (${qtyToClaim})` }));
        refreshQueue();
      } else if (res.status === 409) {
        const alt = (res.data?.detail as { alternate_bundle?: { title?: string } })?.alternate_bundle;
        setClaimedIds((prev) => ({
          ...prev,
          [b.bundle_id]: alt?.title ? `Already Claimed · Try ${alt.title}` : "Already Claimed",
        }));
      } else {
        setErrorBanner(
          (res.data?.detail as { message?: string; error?: string })?.message ||
            "Claim rejected: check volunteer verification."
        );
      }
    } catch {
      setErrorBanner("Network error communicating with backend API.");
    }
  };

  const handlePinVerify = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeClaimId || !token) return;
    setPinStatus(null);
    setLatestReceipt(null);
    try {
      const res = await deliverClaimApi(activeClaimId, pinInput, token);
      if (res.status === 200) {
        const clm = res.data?.claim as
          | {
              claim_id: string;
              target_shelter_name?: string;
              target_shelter_id: string;
              claimed_qty: number;
              receipt_hash?: string;
            }
          | undefined;
        setPinStatus(t.dispatch.pinSuccess);
        if (clm) {
          setLatestReceipt({
            claim_id: clm.claim_id,
            target_shelter_name: clm.target_shelter_name || clm.target_shelter_id,
            claimed_qty: clm.claimed_qty,
            receipt_hash: clm.receipt_hash || "",
          });
        }
        setPinInput("");
        setActiveClaimId(null);
        refreshQueue();
        return;
      }
      if (res.status === 423) {
        setPinStatus("Delivery PIN locked after 5 failed attempts. Contact Shelter Manager.");
        return;
      }
      if (res.status === 403) {
        setPinStatus("PIN mismatch: obtain the live 4-digit gate PIN from the Shelter Manager.");
        return;
      }
      setPinStatus("Could not verify delivery PIN.");
    } catch {
      setPinStatus("Network error while verifying PIN.");
    }
  };

  return (
    <main className="max-w-5xl mx-auto px-4 sm:px-6 py-8 space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-3xl sm:text-4xl text-plum">{t.dispatch.title}</h1>
          <p className="text-sm text-plum-muted">{t.dispatch.sub}</p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => refreshQueue(center[0], center[1])}
            disabled={refreshing}
            className="clean-btn goo-amber rounded-full px-5 py-2.5 text-xs sm:text-sm font-extrabold inline-flex items-center gap-2"
          >
            <RefreshCw className={`w-4 h-4 ${refreshing ? "animate-spin" : ""}`} />
            {refreshing ? "Syncing..." : "Refresh Live Queue"}
          </button>
          <Link
            href="/donate"
            className="clean-btn bg-white border border-plum/15 rounded-full px-4 py-2.5 text-xs sm:text-sm font-bold text-plum"
          >
            + Post Donation
          </Link>
        </div>
      </div>

      {/* Pan-India City / GPS Filter Bar */}
      <form
        onSubmit={handleCitySearch}
        className="goo-capsule rounded-3xl sm:rounded-full p-2 flex flex-col sm:flex-row items-stretch sm:items-center gap-2"
      >
        <div className="flex items-center gap-2 flex-1 px-3">
          <Search className="w-4 h-4 text-plum-muted shrink-0" />
          <input
            type="text"
            value={citySearch}
            onChange={(e) => setCitySearch(e.target.value)}
            placeholder="Filter pickups & shelters by any Indian city (e.g., Jaipur, Mumbai, Patna)..."
            className="w-full bg-transparent text-sm text-plum placeholder:text-plum-muted/70 focus:outline-none py-1.5"
          />
        </div>
        <div className="flex items-center gap-2">
          <button
            type="submit"
            disabled={searchingCity}
            className="clean-btn goo-plum rounded-full px-4 py-2 text-xs font-bold shrink-0"
          >
            {searchingCity ? "..." : "Set City"}
          </button>
          <button
            type="button"
            onClick={handleUseGps}
            className="clean-btn bg-white border border-plum/15 rounded-full px-4 py-2 text-xs font-bold text-plum inline-flex items-center gap-1.5 shrink-0"
          >
            <LocateFixed className="w-3.5 h-3.5 text-amber" />
            GPS
          </button>
        </div>
      </form>
      <div className="text-xs font-bold text-plum-muted">
        📍 Active Dispatch Area: <span className="text-plum">{locationLabel}</span>
      </div>

      {/* Auditable Real-Time Database Metrics */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
        <div className="goo-capsule rounded-2xl p-3.5 space-y-1">
          <div className="text-plum-muted font-bold">Verified Blankets Delivered</div>
          <div className="font-display text-2xl text-plum">{impact.blankets_delivered}</div>
        </div>
        <div className="goo-capsule rounded-2xl p-3.5 space-y-1">
          <div className="text-plum-muted font-bold">Verified Meals Delivered</div>
          <div className="font-display text-2xl text-coral">{impact.meals_rescued}</div>
        </div>
        <div className="goo-capsule rounded-2xl p-3.5 space-y-1">
          <div className="text-plum-muted font-bold">Open Shelter Beds</div>
          <div className="font-display text-2xl text-emerald-700">{impact.total_open_beds ?? 29}</div>
        </div>
        <div className="goo-capsule rounded-2xl p-3.5 space-y-1">
          <div className="text-plum-muted font-bold">
            Active Rescue Alerts {lastSyncedIst ? `· ${lastSyncedIst} IST` : ""}
          </div>
          <div className="font-display text-2xl text-plum">{impact.active_rescue_alerts ?? 1}</div>
        </div>
      </div>

      {/* Volunteer Sign-In / Registration Gate */}
      <AuthGateCard
        requiredRole="volunteer"
        title="Volunteer Sign-In Required for Claims & PIN Verification"
        subtitle="Sign in with your verified volunteer account (or register with DPDP consent) to lock pickup bundles and generate signed delivery receipts."
      />

      {errorBanner && (
        <div className="rounded-2xl p-3.5 bg-rose-50 border border-rose-300 text-rose-900 text-xs sm:text-sm font-bold">
          {errorBanner}
        </div>
      )}

      {/* Real OSRM Street Navigation Map (Pickup -> Selected Destination Shelter) */}
      {(() => {
        const activeBundle = bundles.find((b) => b.bundle_id === activeBundleId) || bundles[0];
        const chosenShelterId =
          (activeBundle && selectedTargets[activeBundle.bundle_id]) ||
          activeBundle?.target_shelter_id;
        const targetShelter =
          shelters.find((s) => s.shelter_id === chosenShelterId) || shelters[0];

        const mapPins = [
          ...bundles.map((b) => ({
            id: b.bundle_id,
            kind: "bundle" as const,
            title: b.title,
            subtitle: `${b.available_qty} available · ${b.pickup_landmark}`,
            lat: b.lat,
            lng: b.lng,
          })),
          ...(targetShelter
            ? [
                {
                  id: targetShelter.shelter_id,
                  kind: "shelter" as const,
                  title: targetShelter.name,
                  subtitle:
                    targetShelter.capacity_verified !== false && targetShelter.beds_open !== null
                      ? `${targetShelter.beds_open} beds open`
                      : "OpenStreetMap Directory",
                  lat: targetShelter.lat,
                  lng: targetShelter.lng,
                },
              ]
            : []),
        ];
        const liveRoute =
          activeBundle && targetShelter
            ? {
                origin: [activeBundle.lat, activeBundle.lng] as [number, number],
                dest: [targetShelter.lat, targetShelter.lng] as [number, number],
                originLabel: activeBundle.pickup_landmark,
                destLabel: targetShelter.name,
                animate: routeActive,
              }
            : null;
        return (
          <section className="goo-capsule rounded-3xl p-4 sm:p-5 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-xs sm:text-sm font-extrabold text-plum">
                <Navigation className="w-4 h-4 text-coral shrink-0" />
                <span>
                  {activeBundle && targetShelter
                    ? `${activeBundle.pickup_landmark} → ${targetShelter.name}`
                    : "Live Volunteer Street Route"}
                </span>
              </div>
              <span
                className={`px-3 py-1 rounded-full text-[11px] font-bold ${
                  routeActive ? "bg-emerald-100 text-emerald-800" : "bg-lilac text-plum"
                }`}
              >
                {routeActive ? "Volunteer En Route" : "OSRM Street Preview"}
              </span>
            </div>
            <MapViewport
              center={
                activeBundle
                  ? [activeBundle.lat, activeBundle.lng]
                  : center
              }
              pins={mapPins}
              selectedId={activeBundle?.bundle_id}
              activeRoute={liveRoute}
              onSelectPin={(id) => {
                const clicked = bundles.find((b) => b.bundle_id === id);
                if (clicked) setActiveBundleId(clicked.bundle_id);
              }}
            />
          </section>
        );
      })()}

      {/* Volunteer Persisted Active Deliveries & Mid-Route Redirects */}
      {isVolunteer && myActiveClaims.length > 0 && (
        <section className="goo-capsule rounded-3xl p-4 sm:p-5 space-y-3 border border-emerald-300">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-xs sm:text-sm font-extrabold text-plum">
              Your Active Deliveries In Transit ({myActiveClaims.length})
            </span>
            <span className="text-[11px] font-bold text-emerald-800 bg-emerald-50 px-2.5 py-0.5 rounded-full">
              Persisted Across Reloads
            </span>
          </div>
          <div className="space-y-2">
            {myActiveClaims.map((clm) => {
              const targetId = clm.reroute_to_shelter_id || clm.target_shelter_id;
              const targetSh = shelters.find((s) => s.shelter_id === targetId);
              const isSelected = activeClaimId === clm.claim_id;
              return (
                <div
                  key={clm.claim_id}
                  onClick={() => setActiveClaimId(clm.claim_id)}
                  role="button"
                  tabIndex={0}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" || e.key === " ") setActiveClaimId(clm.claim_id);
                  }}
                  className={`rounded-2xl p-3 text-xs border flex flex-wrap items-center justify-between gap-2 cursor-pointer transition ${
                    isSelected
                      ? "bg-white border-plum ring-1 ring-plum/20"
                      : "bg-white/75 border-plum/10 hover:bg-white"
                  }`}
                >
                  <div>
                    <div className="font-extrabold text-plum">
                      {clm.claimed_qty} units · {clm.bundle_title} → {targetSh?.name || targetId}
                    </div>
                    {clm.status === "REROUTED" && (
                      <div className="text-amber font-bold mt-0.5">
                        Mid-Route Alert: Original shelter stocked, redirected to {targetSh?.name || targetId}!
                      </div>
                    )}
                  </div>
                  <span
                    className={`px-2.5 py-1 rounded-full font-bold ${
                      clm.status === "REROUTED"
                        ? "bg-amber/20 text-plum"
                        : "bg-emerald-100 text-emerald-800"
                    }`}
                  >
                    {clm.status === "REROUTED" ? "Redirected" : "Enter Gate PIN Below"}
                  </span>
                </div>
              );
            })}
          </div>
        </section>
      )}

      {/* 4-Digit Handoff PIN Verification Card */}
      {activeClaimId && isVolunteer && (
        <form
          onSubmit={handlePinVerify}
          className="goo-capsule rounded-3xl p-4 sm:p-5 flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3 border border-emerald-300"
        >
          <div className="flex items-center gap-2 text-xs sm:text-sm font-bold text-plum">
            <KeyRound className="w-4 h-4 text-emerald-600 shrink-0" />
            <span>{t.dispatch.pinTitle}</span>
          </div>
          <div className="flex items-center gap-2">
            <input
              required
              type="text"
              maxLength={4}
              value={pinInput}
              onChange={(e) => setPinInput(e.target.value)}
              placeholder="4-digit PIN"
              className="w-28 text-center font-extrabold rounded-full bg-white border border-plum/20 py-1.5 text-sm text-plum"
            />
            <button type="submit" className="clean-btn goo-plum rounded-full px-4 py-2 text-xs font-bold">
              {t.dispatch.pinBtn}
            </button>
          </div>
        </form>
      )}

      {pinStatus && (
        <div className="rounded-2xl p-4 bg-emerald-50 border border-emerald-300 text-emerald-950 text-xs sm:text-sm space-y-1">
          <div className="font-extrabold">{pinStatus}</div>
          {latestReceipt && (
            <div className="text-xs font-mono text-emerald-900">
              Signed Receipt {latestReceipt.claim_id} · {latestReceipt.claimed_qty} units →{" "}
              {latestReceipt.target_shelter_name} · SHA-256: {latestReceipt.receipt_hash.slice(0, 18)}…
            </div>
          )}
        </div>
      )}

      {/* Open Pickup Bundles */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
        {bundles.map((b) => {
          const minsLeft = Math.max(
            15,
            Math.round((b.best_before_epoch - Date.now() / 1000) / 60)
          );
          const isFood = b.type === "FOOD";
          const claimedText = claimedIds[b.bundle_id];
          const chosenTarget = selectedTargets[b.bundle_id] || b.target_shelter_id;

          return (
            <article key={b.bundle_id} className="goo-capsule rounded-3xl p-5 space-y-3.5">
              <div className="flex items-start justify-between gap-3">
                <div className="flex items-start gap-3">
                  <Sticker3D kind={isFood ? "meal" : "blanket"} size={48} />
                  <div>
                    <h2 className="font-extrabold text-lg text-plum">{b.title}</h2>
                    <p className="text-xs text-plum-muted mt-0.5">
                      {b.donor_name} · {b.pickup_landmark}
                    </p>
                  </div>
                </div>
                <span
                  className={`px-3 py-1 rounded-full text-[11px] font-bold shrink-0 ${
                    isFood ? "bg-coral text-white" : "bg-lilac text-plum"
                  }`}
                >
                  {isFood ? `FSSAI Window ~${minsLeft}m` : `${b.available_qty} Ready`}
                </span>
              </div>

              <div className="flex flex-wrap gap-2 text-[11px] font-bold text-plum">
                <button
                  type="button"
                  onClick={() => {
                    setActiveBundleId(b.bundle_id);
                    setRouteActive(true);
                  }}
                  className="px-2.5 py-1 rounded-full bg-white hover:bg-cream inline-flex items-center gap-1 transition-colors"
                >
                  <MapPin className="w-3 h-3 text-coral" />
                  Preview Road Route
                </button>
                <span className="px-2.5 py-1 rounded-full bg-white inline-flex items-center gap-1">
                  <ShieldCheck className="w-3 h-3 text-emerald-600" />
                  Shelter PIN Handoff
                </span>
              </div>

              {/* Select Destination Shelter */}
              {shelters.length > 0 && (
                <label className="block space-y-1">
                  <span className="text-[11px] font-bold text-plum-muted">Destination Rain Basera</span>
                  <select
                    value={chosenTarget}
                    onChange={(e) => {
                      setSelectedTargets((prev) => ({ ...prev, [b.bundle_id]: e.target.value }));
                      setActiveBundleId(b.bundle_id);
                    }}
                    className="w-full rounded-2xl bg-white border border-plum/15 px-3 py-1.5 text-xs font-bold text-plum"
                  >
                    {shelters.slice(0, 6).map((sh) => (
                      <option key={sh.shelter_id} value={sh.shelter_id}>
                        {sh.name} ({sh.capacity_verified !== false && sh.beds_open !== null ? `${sh.beds_open} beds open` : "OSM Directory"})
                      </option>
                    ))}
                  </select>
                </label>
              )}

              <div className="flex items-center gap-2 pt-1">
                <input
                  type="number"
                  min={1}
                  max={b.available_qty}
                  value={claimQty[b.bundle_id] ?? b.available_qty}
                  onChange={(e) =>
                    setClaimQty((prev) => ({ ...prev, [b.bundle_id]: Number(e.target.value) }))
                  }
                  aria-label="Claim quantity"
                  className="w-16 text-center rounded-full bg-white border border-plum/15 py-2 text-xs font-extrabold text-plum shrink-0"
                />
                <button
                  type="button"
                  onClick={() => handleClaim(b)}
                  className="clean-btn goo-plum flex-1 rounded-full py-2.5 text-xs sm:text-sm font-bold"
                >
                  {claimedText || (isVolunteer ? t.dispatch.claimBtn : "Sign In Above to Claim")}
                </button>
              </div>
            </article>
          );
        })}
      </div>

      {/* Auditable Verified Delivery Receipts Ledger */}
      <section className="goo-capsule rounded-3xl p-5 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 font-extrabold text-base text-plum">
            <FileCheck2 className="w-4 h-4 text-emerald-600" />
            <span>Verified Delivery Receipts Ledger</span>
          </div>
          <span className="text-xs font-bold text-emerald-800 bg-emerald-50 px-3 py-1 rounded-full">
            {deliveries.length} PIN-Confirmed Handovers
          </span>
        </div>
        <div className="space-y-2">
          {deliveries.map((d) => (
            <div
              key={d.claim_id}
              className="rounded-2xl bg-white border border-plum/10 px-4 py-3 flex flex-wrap items-center justify-between gap-2 text-xs"
            >
              <div>
                <div className="font-extrabold text-plum">
                  {d.claimed_qty} units · {d.bundle_title} → {d.target_shelter_name}
                </div>
                <div className="text-plum-muted inline-flex items-center gap-2 mt-0.5">
                  <span>Volunteer: {d.volunteer_label}</span>
                  <span className="inline-flex items-center gap-1">
                    <Clock className="w-3 h-3" />
                    {formatIstTime(d.delivered_at)} IST
                  </span>
                </div>
              </div>
              {d.receipt_hash && (
                <span className="font-mono text-[11px] px-2.5 py-1 rounded-full bg-lilac text-plum">
                  SHA-256: {d.receipt_hash.slice(0, 14)}…
                </span>
              )}
            </div>
          ))}
        </div>
      </section>
    </main>
  );
}
