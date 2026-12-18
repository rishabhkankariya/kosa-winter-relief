"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { HeartHandshake, CheckCircle2, ShieldAlert, Search, LocateFixed } from "lucide-react";
import { Shelter, createBundleApi, fetchShelters } from "@/lib/api";
import { useLang } from "@/lib/i18n";
import { useAuth } from "@/lib/auth";
import Sticker3D from "@/components/Sticker3D";

export default function DonatePage() {
  const { t } = useLang();
  const { token, user } = useAuth();
  const [type, setType] = useState<"FOOD" | "GEAR">("GEAR");
  const [title, setTitle] = useState("");
  const [donor, setDonor] = useState(user?.name || "");
  const [landmark, setLandmark] = useState("");
  const [citySearch, setCitySearch] = useState("");
  const [coords, setCoords] = useState<[number, number]>([28.6675, 77.2273]);
  const [cityLabel, setCityLabel] = useState("Delhi (or search any Indian city below)");
  const [nearbyShelters, setNearbyShelters] = useState<Shelter[]>([]);
  const [targetShelterId, setTargetShelterId] = useState("sh-mori-gate");
  const [qty, setQty] = useState(20);
  const [hours, setHours] = useState(2.5);
  const [foodCategory, setFoodCategory] = useState<"Pure Veg" | "Mixed">("Pure Veg");
  const [fssaiReg, setFssaiReg] = useState("");
  const [hygieneCertified, setHygieneCertified] = useState(false);
  const [dpdpConsent, setDpdpConsent] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [resolving, setResolving] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [submitted, setSubmitted] = useState(false);

  useEffect(() => {
    fetchShelters("all", coords[0], coords[1]).then((res) => {
      setNearbyShelters(res.shelters);
      if (res.shelters.length > 0) {
        setTargetShelterId(res.shelters[0].shelter_id);
      }
    });
  }, [coords]);

  const resolveCity = async () => {
    const q = citySearch.trim() || landmark.trim();
    if (!q) return;
    setResolving(true);
    try {
      const r = await fetch(
        `https://nominatim.openstreetmap.org/search?format=json&countrycodes=in&limit=1&q=${encodeURIComponent(q)}`
      );
      const hits = await r.json();
      if (Array.isArray(hits) && hits.length > 0) {
        setCoords([parseFloat(hits[0].lat), parseFloat(hits[0].lon)]);
        setCityLabel(hits[0].display_name.split(",").slice(0, 2).join(", "));
      }
    } finally {
      setResolving(false);
    }
  };

  const handleUseGps = () => {
    if (!navigator.geolocation) return;
    navigator.geolocation.getCurrentPosition((pos) => {
      setCoords([pos.coords.latitude, pos.coords.longitude]);
      setCityLabel(`GPS (${pos.coords.latitude.toFixed(3)}, ${pos.coords.longitude.toFixed(3)})`);
    });
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    if (!title.trim() || !donor.trim() || !landmark.trim()) return;
    if (!dpdpConsent) {
      setErrorMsg("Explicit consent under India DPDP Act, 2023 is required.");
      return;
    }
    if (type === "FOOD" && !hygieneCertified) {
      setErrorMsg("FSSAI Surplus Food Rules (2019) require certifying untouched, hygienically stored food.");
      return;
    }
    if (type === "FOOD" && hours > 4) {
      setErrorMsg("FSSAI safety rules cap unrefrigerated cooked food pickup window at 4 hours.");
      return;
    }

    setSubmitting(true);
    try {
      await createBundleApi(
        {
          type,
          title,
          donor_name: donor,
          pickup_landmark: landmark,
          lat: coords[0],
          lng: coords[1],
          target_shelter_id: targetShelterId,
          total_qty: qty,
          best_before_hours: type === "FOOD" ? hours : 48,
          dpdp_consent: dpdpConsent,
          hygiene_certified: type === "FOOD" ? hygieneCertified : true,
          food_category: type === "FOOD" ? foodCategory : "Winter Gear",
          fssai_reg_no: type === "FOOD" ? fssaiReg : "",
        },
        token
      );
      setSubmitted(true);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Could not submit donation.");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <main className="max-w-3xl mx-auto px-4 sm:px-6 py-8 space-y-6">
      <div>
        <h1 className="font-display text-3xl sm:text-4xl text-plum">{t.donate.title}</h1>
        <p className="text-sm text-plum-muted">{t.donate.sub}</p>
      </div>

      {submitted ? (
        <div className="goo-capsule rounded-3xl p-6 text-center space-y-4">
          <CheckCircle2 className="w-12 h-12 text-emerald-600 mx-auto" />
          <h2 className="font-display text-2xl text-plum">{t.donate.successMsg}</h2>
          <p className="text-xs text-plum-muted">
            Saved persistently at <strong>{cityLabel}</strong> ({coords[0].toFixed(3)}, {coords[1].toFixed(3)}). Manage data anytime under{" "}
            <Link href="/privacy" className="underline font-bold text-plum">
              Privacy &amp; DPDP Rights
            </Link>
            .
          </p>
          <div className="flex flex-wrap justify-center gap-3">
            <Link href="/dispatch" className="clean-btn goo-plum rounded-full px-6 py-2.5 text-xs font-bold">
              {t.nav.dispatch} →
            </Link>
            <button
              type="button"
              onClick={() => {
                setSubmitted(false);
                setTitle("");
                setDpdpConsent(false);
                setHygieneCertified(false);
              }}
              className="clean-btn bg-white border border-plum/15 rounded-full px-5 py-2.5 text-xs font-bold text-plum"
            >
              + Post Another
            </button>
          </div>
        </div>
      ) : (
        <form onSubmit={handleSubmit} className="goo-capsule rounded-3xl p-5 sm:p-7 space-y-4">
          <div className="space-y-1.5">
            <label className="text-xs font-bold text-plum">{t.donate.typeLabel}</label>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => setType("FOOD")}
                className={`py-2.5 px-3 rounded-2xl text-xs font-extrabold border inline-flex items-center justify-center gap-2 transition ${
                  type === "FOOD"
                    ? "bg-coral text-white border-coral"
                    : "bg-white text-plum border-plum/10"
                }`}
              >
                <Sticker3D kind="meal" size={28} />
                {t.donate.typeFood}
              </button>
              <button
                type="button"
                onClick={() => setType("GEAR")}
                className={`py-2.5 px-3 rounded-2xl text-xs font-extrabold border inline-flex items-center justify-center gap-2 transition ${
                  type === "GEAR"
                    ? "bg-plum text-white border-plum"
                    : "bg-white text-plum border-plum/10"
                }`}
              >
                <Sticker3D kind="blanket" size={28} />
                {t.donate.typeGear}
              </button>
            </div>
          </div>

          {/* Pan-India City / GPS Location Pinning */}
          <div className="rounded-2xl bg-lilac/80 p-3.5 space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs font-extrabold text-plum">
              <span>Pickup City / Coordinates (All India)</span>
              <span className="text-[11px] text-emerald-800">{cityLabel}</span>
            </div>
            <div className="flex flex-col sm:flex-row gap-2">
              <div className="flex items-center gap-2 flex-1 bg-white rounded-full px-3 border border-plum/10">
                <Search className="w-3.5 h-3.5 text-plum-muted shrink-0" />
                <input
                  type="text"
                  value={citySearch}
                  onChange={(e) => setCitySearch(e.target.value)}
                  placeholder="Enter your Indian city/area (e.g. Jaipur, Pune, Patna)..."
                  className="w-full bg-transparent py-1.5 text-xs text-plum focus:outline-none"
                />
              </div>
              <button
                type="button"
                onClick={resolveCity}
                disabled={resolving}
                className="clean-btn goo-plum rounded-full px-4 py-1.5 text-xs font-bold shrink-0"
              >
                {resolving ? "Locating..." : "Set City"}
              </button>
              <button
                type="button"
                onClick={handleUseGps}
                className="clean-btn bg-white border border-plum/15 rounded-full px-3.5 py-1.5 text-xs font-bold text-plum inline-flex items-center gap-1 shrink-0"
              >
                <LocateFixed className="w-3.5 h-3.5 text-amber" />
                GPS
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <label className="space-y-1 block">
              <span className="text-xs font-bold text-plum">{t.donate.titleLabel}</span>
              <input
                required
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder={type === "FOOD" ? "30 Hot Veg Meal Boxes" : "25 Wool Blankets"}
                className="w-full rounded-2xl bg-white border border-plum/15 px-3.5 py-2.5 text-sm text-plum focus:outline-none focus:ring-2 focus:ring-amber"
              />
            </label>

            <label className="space-y-1 block">
              <span className="text-xs font-bold text-plum">{t.donate.donorLabel}</span>
              <input
                required
                value={donor}
                onChange={(e) => setDonor(e.target.value)}
                placeholder="Hostel 4 Mess / RWA"
                className="w-full rounded-2xl bg-white border border-plum/15 px-3.5 py-2.5 text-sm text-plum focus:outline-none focus:ring-2 focus:ring-amber"
              />
            </label>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <label className="space-y-1 block">
              <span className="text-xs font-bold text-plum">{t.donate.landmarkLabel}</span>
              <input
                required
                value={landmark}
                onChange={(e) => setLandmark(e.target.value)}
                placeholder="Exact Pickup Gate / Street Landmark"
                className="w-full rounded-2xl bg-white border border-plum/15 px-3.5 py-2.5 text-sm text-plum focus:outline-none focus:ring-2 focus:ring-amber"
              />
            </label>

            <label className="space-y-1 block">
              <span className="text-xs font-bold text-plum">{t.donate.qtyLabel}</span>
              <input
                type="number"
                min={1}
                max={500}
                value={qty}
                onChange={(e) => setQty(Number(e.target.value))}
                className="w-full rounded-2xl bg-white border border-plum/15 px-3.5 py-2.5 text-sm text-plum focus:outline-none focus:ring-2 focus:ring-amber"
              />
            </label>
          </div>

          {nearbyShelters.length > 0 && (
            <label className="space-y-1 block">
              <span className="text-xs font-bold text-plum">Suggested Target Shelter in {cityLabel}</span>
              <select
                value={targetShelterId}
                onChange={(e) => setTargetShelterId(e.target.value)}
                className="w-full rounded-2xl bg-white border border-plum/15 px-3.5 py-2.5 text-xs font-bold text-plum"
              >
                {nearbyShelters.slice(0, 6).map((sh) => (
                  <option key={sh.shelter_id} value={sh.shelter_id}>
                    {sh.name} ({sh.distance_km ?? 0} km)
                  </option>
                ))}
              </select>
            </label>
          )}

          {type === "FOOD" && (
            <div className="rounded-2xl bg-rose-50/70 border border-coral/25 p-4 space-y-3">
              <div className="text-xs font-extrabold text-coral">
                FSSAI Surplus Food Safety Declaration (Save Food, Share Food Rules 2019)
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <label className="space-y-1 block">
                  <span className="text-[11px] font-bold text-plum">Safe Window (Max 4h)</span>
                  <input
                    type="number"
                    step="0.5"
                    min={0.5}
                    max={4}
                    value={hours}
                    onChange={(e) => setHours(Number(e.target.value))}
                    className="w-full rounded-xl bg-white border border-coral/30 px-3 py-2 text-xs font-bold text-plum"
                  />
                </label>
                <label className="space-y-1 block">
                  <span className="text-[11px] font-bold text-plum">Food Category</span>
                  <select
                    value={foodCategory}
                    onChange={(e) => setFoodCategory(e.target.value as "Pure Veg" | "Mixed")}
                    className="w-full rounded-xl bg-white border border-coral/30 px-3 py-2 text-xs font-bold text-plum"
                  >
                    <option value="Pure Veg">Pure Veg</option>
                    <option value="Mixed">Contains Egg / Non-Veg</option>
                  </select>
                </label>
                <label className="space-y-1 block">
                  <span className="text-[11px] font-bold text-plum">FSSAI Reg (Optional FBO)</span>
                  <input
                    value={fssaiReg}
                    onChange={(e) => setFssaiReg(e.target.value)}
                    placeholder="e.g. 2152019..."
                    className="w-full rounded-xl bg-white border border-coral/30 px-3 py-2 text-xs text-plum"
                  />
                </label>
              </div>
              <label className="flex items-start gap-2 text-xs text-plum cursor-pointer">
                <input
                  type="checkbox"
                  checked={hygieneCertified}
                  onChange={(e) => setHygieneCertified(e.target.checked)}
                  className="mt-0.5 rounded border-coral/40"
                />
                <span>
                  I confirm this is <strong>untouched excess food</strong> (never served/plate waste), packed cleanly and stored at safe serving temperature.
                </span>
              </label>
            </div>
          )}

          {/* Mandatory DPDP Act 2023 Explicit Consent */}
          <label className="flex items-start gap-2.5 rounded-2xl bg-lilac/80 p-3.5 text-xs text-plum cursor-pointer">
            <input
              type="checkbox"
              checked={dpdpConsent}
              onChange={(e) => setDpdpConsent(e.target.checked)}
              className="mt-0.5 rounded border-plum/30"
            />
            <span>
              <strong>DPDP Act 2023 Consent:</strong> I consent to Kosa processing this donor label and pickup landmark strictly for coordinating relief dispatch.{" "}
              <Link href="/privacy" className="underline font-bold">
                View Privacy &amp; Erasure Rights
              </Link>
            </span>
          </label>

          {errorMsg && (
            <div className="rounded-2xl bg-rose-50 border border-rose-300 p-3 text-xs font-bold text-rose-900 inline-flex items-center gap-2 w-full">
              <ShieldAlert className="w-4 h-4 shrink-0" />
              {errorMsg}
            </div>
          )}

          <button
            type="submit"
            disabled={submitting}
            className="clean-btn goo-amber w-full rounded-full py-3 text-sm font-extrabold inline-flex items-center justify-center gap-2"
          >
            <HeartHandshake className="w-4 h-4" />
            {submitting ? "Saving..." : t.donate.submitBtn}
          </button>
        </form>
      )}
    </main>
  );
}
