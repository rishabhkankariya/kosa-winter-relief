"use client";

import { useEffect, useState } from "react";
import { ShieldCheck, Trash2, MessageSquareWarning, FileCheck2 } from "lucide-react";
import {
  GrievanceItem,
  createGrievanceApi,
  eraseMyDataApi,
  fetchGrievancesApi,
} from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { useLang } from "@/lib/i18n";

export default function PrivacyCompliancePage() {
  const { lang } = useLang();
  const isHi = lang === "hi";
  const { token, user, logout } = useAuth();
  const [donorLookup, setDonorLookup] = useState(user?.name || "");
  const [eraseMsg, setEraseMsg] = useState<string | null>(null);

  const [shelterId, setShelterId] = useState("sh-mori-gate");
  const [category, setCategory] = useState("shelter_access");
  const [desc, setDesc] = useState("");
  const [reporterName, setReporterName] = useState("Citizen");
  const [dpdpConsent, setDpdpConsent] = useState(false);
  const [grievances, setGrievances] = useState<GrievanceItem[]>([]);
  const [gMsg, setGMsg] = useState<string | null>(null);

  useEffect(() => {
    fetchGrievancesApi().then((r) => setGrievances(r.grievances));
  }, []);

  const handleErase = async (e: React.FormEvent) => {
    e.preventDefault();
    setEraseMsg(null);
    try {
      const res = await eraseMyDataApi(donorLookup.trim() || undefined, token);
      if (user) logout();
      setEraseMsg(
        `DPDP Erasure Completed: ${res.anonymized_bundles} donation records anonymized, ${res.removed_consents} consent logs removed, ${res.deleted_users} user profile erased.`
      );
    } catch (err) {
      setEraseMsg(err instanceof Error ? err.message : "Could not process erasure.");
    }
  };

  const handleGrievance = async (e: React.FormEvent) => {
    e.preventDefault();
    setGMsg(null);
    if (!dpdpConsent) {
      setGMsg("DPDP Act 2023 consent is required to log a shelter grievance.");
      return;
    }
    try {
      const res = await createGrievanceApi(
        {
          shelter_id: shelterId,
          category,
          description: desc,
          reporter_name: reporterName,
          dpdp_consent: dpdpConsent,
        },
        token
      );
      setGrievances((prev) => [res.grievance, ...prev]);
      setDesc("");
      setDpdpConsent(false);
      setGMsg("Grievance recorded under DAY-NULM SUH 15-day resolution SLA.");
    } catch (err) {
      setGMsg(err instanceof Error ? err.message : "Could not submit grievance.");
    }
  };

  return (
    <main className="max-w-5xl mx-auto px-4 sm:px-6 py-8 space-y-8">
      <div>
        <h1 className="font-display text-3xl sm:text-4xl text-plum">
          {isHi ? "गोपनीयता, डेटा अधिकार व सरकारी मानक" : "Privacy, Data Rights & Government Standards"}
        </h1>
        <p className="text-sm text-plum-muted mt-1">
          {isHi
            ? "भारत के नागरिकों की व्यक्तिगत डेटा सुरक्षा, आश्रय सम्मान और सुरक्षित भोजन वितरण मानकों की पारदर्शी जानकारी।"
            : "How Kosa safeguards personal data integrity, resident dignity, and safe winter relief operations in India."}
        </p>
      </div>

      {/* 4 Statutory Compliance Pillars */}
      <section className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <div className="goo-capsule rounded-3xl p-5 space-y-2">
          <div className="inline-flex items-center gap-2 text-xs font-extrabold text-emerald-800 bg-emerald-50 px-3 py-1 rounded-full">
            <ShieldCheck className="w-3.5 h-3.5" />
            DPDP Act, 2023 (India)
          </div>
          <p className="text-xs sm:text-sm text-plum-muted leading-relaxed">
            Explicit, unbundled opt-in consent before collecting pickup/rescue details, strict purpose limitation, automatic 4-hour expiry on street rescue coordinates, and immediate Right to Erasure below.
          </p>
        </div>

        <div className="goo-capsule rounded-3xl p-5 space-y-2">
          <div className="inline-flex items-center gap-2 text-xs font-extrabold text-plum bg-lilac px-3 py-1 rounded-full">
            <FileCheck2 className="w-3.5 h-3.5" />
            CERT-In Directions (April 2022)
          </div>
          <p className="text-xs sm:text-sm text-plum-muted leading-relaxed">
            Tamper-evident SHA-256 hash-chained security &amp; operational logs synchronized in UTC + IST with mandatory 180-day retention and PBKDF2-HMAC-SHA256 authentication.
          </p>
        </div>

        <div className="goo-capsule rounded-3xl p-5 space-y-2">
          <div className="inline-flex items-center gap-2 text-xs font-extrabold text-coral bg-[#ffe9ef] px-3 py-1 rounded-full">
            FSSAI Surplus Food Rules (2019)
          </div>
          <p className="text-xs sm:text-sm text-plum-muted leading-relaxed">
            Only untouched, unserved excess food is accepted, never plate waste, with mandatory hygiene certification and a strict 4-hour safe cooked-food holding cap.
          </p>
        </div>

        <div className="goo-capsule rounded-3xl p-5 space-y-2">
          <div className="inline-flex items-center gap-2 text-xs font-extrabold text-[#7c2d12] bg-[#fff3cd] px-3 py-1 rounded-full">
            DAY-NULM SUH Operational Guidelines
          </div>
          <p className="text-xs sm:text-sm text-plum-muted leading-relaxed">
            50 sq.ft/bed space standard, separate women &amp; family enclosures, zero photography of sleeping residents without consent, free 24x7 access, and mandatory 15-day grievance redressal.
          </p>
        </div>
      </section>

      {/* DPDP Right to Erasure / Consent Withdrawal */}
      <section className="goo-capsule rounded-3xl p-6 space-y-4">
        <div className="flex items-center gap-2 font-extrabold text-base text-plum">
          <Trash2 className="w-4 h-4 text-coral" />
          Withdraw Consent &amp; Erase Your Personal Data (DPDP Act 2023)
        </div>
        <p className="text-xs text-plum-muted">
          Enter the donor name you submitted (or erase while signed in). Your personal identifiers and consent records are immediately anonymized while preserving aggregate shelter totals.
        </p>
        <form onSubmit={handleErase} className="flex flex-col sm:flex-row gap-3">
          <input
            value={donorLookup}
            onChange={(e) => setDonorLookup(e.target.value)}
            placeholder="Donor Name (if not signed in)"
            className="flex-1 rounded-2xl bg-white border border-plum/15 px-3.5 py-2.5 text-sm text-plum"
          />
          <button
            type="submit"
            className="clean-btn bg-rose-600 text-white rounded-full px-5 py-2.5 text-xs font-extrabold shrink-0"
          >
            Withdraw Consent &amp; Erase PII
          </button>
        </form>
        {eraseMsg && (
          <div className="rounded-2xl bg-emerald-50 border border-emerald-200 p-3 text-xs font-bold text-emerald-950">
            {eraseMsg}
          </div>
        )}
      </section>

      {/* DAY-NULM SUH 15-Day Grievance Redressal */}
      <section className="goo-capsule rounded-3xl p-6 space-y-4">
        <div className="flex items-center gap-2 font-extrabold text-base text-plum">
          <MessageSquareWarning className="w-4 h-4 text-amber" />
          DAY-NULM SUH Shelter Grievance Redressal (15-Day SLA)
        </div>
        <form onSubmit={handleGrievance} className="space-y-3">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <select
              value={shelterId}
              onChange={(e) => setShelterId(e.target.value)}
              aria-label="Shelter"
              className="rounded-2xl bg-white border border-plum/15 px-3 py-2 text-xs font-bold text-plum"
            >
              <option value="sh-mori-gate">Rain Basera No. 4 · Mori Gate</option>
              <option value="sh-gurudwara">Seva Gurudwara Night Shelter</option>
              <option value="sh-yamuna-bazar">Yamuna Bazar Winter Tent</option>
            </select>
            <select
              value={category}
              onChange={(e) => setCategory(e.target.value)}
              aria-label="Grievance Category"
              className="rounded-2xl bg-white border border-plum/15 px-3 py-2 text-xs font-bold text-plum"
            >
              <option value="shelter_access">24x7 Shelter Access Issue</option>
              <option value="hygiene_sanitation">Water / Toilet / Bedding Hygiene</option>
              <option value="food_safety">Food Quality / Safety</option>
              <option value="women_safety">Women Wing / Caregiver Safety</option>
              <option value="other">Other Concern</option>
            </select>
            <input
              value={reporterName}
              onChange={(e) => setReporterName(e.target.value)}
              placeholder="Reporter Alias (never shown publicly)"
              className="rounded-2xl bg-white border border-plum/15 px-3 py-2 text-xs text-plum"
            />
          </div>
          <textarea
            required
            minLength={10}
            value={desc}
            onChange={(e) => setDesc(e.target.value)}
            placeholder="Describe shelter issue (minimum 10 characters)..."
            rows={2}
            className="w-full rounded-2xl bg-white border border-plum/15 px-3.5 py-2 text-xs sm:text-sm text-plum"
          />
          <label className="flex items-start gap-2 text-xs text-plum cursor-pointer">
            <input
              type="checkbox"
              checked={dpdpConsent}
              onChange={(e) => setDpdpConsent(e.target.checked)}
              className="mt-0.5 rounded border-plum/30"
            />
            <span>
              DPDP Act 2023 Consent: Record this grievance for Shelter Management Committee resolution within 15 days.
            </span>
          </label>
          <button type="submit" className="clean-btn goo-plum rounded-full px-5 py-2 text-xs font-extrabold">
            Submit Shelter Grievance
          </button>
          {gMsg && (
            <div className="rounded-2xl bg-lilac p-3 text-xs font-bold text-plum">{gMsg}</div>
          )}
        </form>

        {grievances.length > 0 && (
          <div className="space-y-2 pt-2">
            <div className="text-xs font-extrabold text-plum-muted uppercase tracking-wider">
              Public Grievance Register (Anonymized)
            </div>
            {grievances.slice(0, 5).map((g) => (
              <div key={g.grievance_id} className="rounded-2xl bg-white border border-plum/10 p-3 text-xs flex flex-wrap justify-between gap-2">
                <div>
                  <span className="font-extrabold text-plum">{g.shelter_id}</span> · {g.category}
                  <p className="text-plum-muted mt-0.5">{g.description}</p>
                  {g.resolution_note && (
                    <p className="text-emerald-800 font-bold mt-1">Resolution: {g.resolution_note}</p>
                  )}
                </div>
                <span className={`px-2.5 py-1 rounded-full font-bold h-fit ${g.status === "RESOLVED" ? "bg-emerald-100 text-emerald-800" : "bg-amber/20 text-plum"}`}>
                  {g.status}
                </span>
              </div>
            ))}
          </div>
        )}
      </section>
    </main>
  );
}
