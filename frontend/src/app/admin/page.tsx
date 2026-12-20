"use client";

import { useEffect, useState } from "react";
import {
  AwsServiceStatus,
  AuditEntry,
  ColdSpot,
  GrievanceItem,
  fetchAuditLogsApi,
  fetchAwsStatusApi,
  fetchGrievancesApi,
  fetchManagerPinApi,
  fetchShelters,
  patchGrievanceApi,
  patchShelterNeedsApi,
  updateColdSpotStatusApi,
} from "@/lib/api";
import { Radio, CheckCircle2, ShieldCheck, AlertTriangle, Cloud, RefreshCw } from "lucide-react";
import { useLang } from "@/lib/i18n";
import { useAuth } from "@/lib/auth";
import AuthGateCard from "@/components/AuthGateCard";
import Sticker3D from "@/components/Sticker3D";

export default function AdminPage() {
  const { t } = useLang();
  const { token, user } = useAuth();
  const isManager = Boolean(token && user?.role === "shelter_manager");

  const [selectedShelterId, setSelectedShelterId] = useState("sh-mori-gate");
  const [sheltersList, setSheltersList] = useState<{ shelter_id: string; name: string }[]>([
    { shelter_id: "sh-mori-gate", name: "Rain Basera No. 4 · Mori Gate" },
    { shelter_id: "sh-gurudwara", name: "Seva Gurudwara Night Shelter" },
    { shelter_id: "sh-yamuna-bazar", name: "Yamuna Bazar Winter Tent" },
  ]);
  const [beds, setBeds] = useState(6);
  const [blankets, setBlankets] = useState(20);
  const [meals, setMeals] = useState(40);
  const [gatePin, setGatePin] = useState<string | null>(null);
  const [coldSpots, setColdSpots] = useState<ColdSpot[]>([]);
  const [grievances, setGrievances] = useState<GrievanceItem[]>([]);
  const [auditInfo, setAuditInfo] = useState<{
    chain_valid: boolean;
    total_entries: number;
    entries: AuditEntry[];
  } | null>(null);
  const [awsStatus, setAwsStatus] = useState<AwsServiceStatus | null>(null);
  const [rerouteAlert, setRerouteAlert] = useState<string | null>(null);
  const [errMsg, setErrMsg] = useState<string | null>(null);

  const loadDashboard = (shelterId = selectedShelterId) => {
    if (!token || user?.role !== "shelter_manager") return;
    fetchShelters().then((res) => {
      const seeded = res.shelters.filter((s) => s.capacity_verified !== false && !s.is_live);
      if (seeded.length > 0) {
        setSheltersList(seeded.map((s) => ({ shelter_id: s.shelter_id, name: s.name })));
      }
      const cur = res.shelters.find((s) => s.shelter_id === shelterId) || res.shelters[0];
      if (cur) {
        setBeds(cur.beds_open ?? 0);
        setBlankets(cur.blankets_needed ?? 0);
        setMeals(cur.meals_needed ?? 0);
      }
      setColdSpots(res.cold_spots);
    });
    fetchManagerPinApi(shelterId, token)
      .then((pin) => setGatePin(pin))
      .catch(() => setGatePin(null));
    fetchGrievancesApi().then((r) => setGrievances(r.grievances));
    fetchAuditLogsApi(token)
      .then((aud) => setAuditInfo(aud))
      .catch(() => setAuditInfo(null));
    fetchAwsStatusApi(token)
      .then((aws) => setAwsStatus(aws))
      .catch(() => setAwsStatus(null));
  };

  useEffect(() => {
    loadDashboard(selectedShelterId);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [token, user?.role, selectedShelterId]);

  const toggleBlanketsFull = async () => {
    if (!token) return;
    setErrMsg(null);
    const next = blankets === 0 ? 20 : 0;
    try {
      await patchShelterNeedsApi(selectedShelterId, { blankets_needed: next }, token);
      setBlankets(next);
      loadDashboard(selectedShelterId);
      if (next === 0) {
        setRerouteAlert(
          "Mid-Route Alert Fired: En-route volunteers carrying Blankets were notified and redirected to the nearest alternate shelter in need."
        );
      } else {
        setRerouteAlert(null);
      }
    } catch (err) {
      setErrMsg(err instanceof Error ? err.message : "Could not update shelter blankets.");
    }
  };

  return (
    <main className="max-w-5xl mx-auto px-4 sm:px-6 py-8 space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="font-display text-3xl sm:text-4xl text-plum">{t.admin.title}</h1>
          <p className="text-sm text-plum-muted">{t.admin.sub}</p>
        </div>
        {isManager && gatePin && (
          <span className="px-4 py-1.5 rounded-full text-xs font-extrabold bg-[#d1fae5] text-[#065f46]">
            Verified Gate Handoff PIN: {gatePin}
          </span>
        )}
      </div>

      <AuthGateCard
        requiredRole="shelter_manager"
        title="Shelter Manager Authentication Required"
        subtitle="Sign in with your verified Shelter Manager account to update shelter beds, rescue vans, grievances & view the gate PIN."
      />

      {errMsg && (
        <div className="rounded-2xl bg-rose-50 border border-rose-300 p-3 text-xs font-bold text-rose-900">
          {errMsg}
        </div>
      )}

      {isManager && (
        <>
          <div className="goo-capsule rounded-2xl p-4 flex flex-wrap items-center justify-between gap-3">
            <span className="text-xs font-extrabold text-plum">Managing Active Shelter Facility:</span>
            <select
              value={selectedShelterId}
              onChange={(e) => setSelectedShelterId(e.target.value)}
              aria-label="Select shelter to manage"
              className="rounded-full bg-white border border-plum/15 px-4 py-1.5 text-xs font-bold text-plum"
            >
              {sheltersList.map((s) => (
                <option key={s.shelter_id} value={s.shelter_id}>
                  {s.name}
                </option>
              ))}
            </select>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div className="goo-capsule rounded-3xl p-5 space-y-3">
              <div className="flex items-center gap-2.5">
                <Sticker3D kind="shelter" size={38} />
                <div className="text-xs font-bold text-plum-muted">{t.admin.bedsLabel}</div>
              </div>
              <div className="font-display text-3xl text-plum">{beds} Beds</div>
              <button
                type="button"
                onClick={async () => {
                  if (!token) return;
                  const nextBeds = beds === 0 ? 6 : 0;
                  try {
                    await patchShelterNeedsApi(selectedShelterId, { beds_open: nextBeds }, token);
                    setBeds(nextBeds);
                    loadDashboard(selectedShelterId);
                  } catch (err) {
                    setErrMsg(err instanceof Error ? err.message : "Failed updating beds.");
                  }
                }}
                className="clean-btn w-full rounded-full py-2 text-xs font-bold bg-lilac text-plum"
              >
                {beds === 0 ? t.admin.reopenBeds : t.admin.markBedsFull}
              </button>
            </div>

            <div className="goo-capsule rounded-3xl p-5 space-y-3">
              <div className="flex items-center gap-2.5">
                <Sticker3D kind="blanket" size={38} />
                <div className="text-xs font-bold text-plum-muted">{t.admin.blanketsLabel}</div>
              </div>
              <div className="font-display text-3xl text-plum">
                {blankets === 0 ? "0 (Stocked)" : `${blankets} Needed`}
              </div>
              <button
                type="button"
                onClick={toggleBlanketsFull}
                className="clean-btn goo-amber w-full rounded-full py-2 text-xs font-extrabold"
              >
                {blankets === 0 ? t.admin.reopenBlankets : t.admin.markBlanketsFull}
              </button>
            </div>

            <div className="goo-capsule rounded-3xl p-5 space-y-3">
              <div className="flex items-center gap-2.5">
                <Sticker3D kind="meal" size={38} />
                <div className="text-xs font-bold text-plum-muted">{t.admin.mealsLabel}</div>
              </div>
              <div className="font-display text-3xl text-coral">{meals} Needed</div>
              <div className="text-xs font-semibold text-plum-muted">
                Prioritized on Volunteer Dispatch
              </div>
            </div>
          </div>

          {rerouteAlert && (
            <div className="rounded-3xl border border-amber bg-amber/10 p-5 flex items-start gap-3 text-sm text-plum">
              <Radio className="w-5 h-5 text-amber shrink-0 mt-0.5" />
              <div>
                <div className="font-extrabold">Mid-Route Re-Route Triggered</div>
                <p className="text-xs sm:text-sm text-plum-muted mt-1">{rerouteAlert}</p>
              </div>
            </div>
          )}

          {/* Live Rescue Alerts Control Queue */}
          <section className="goo-capsule rounded-3xl p-5 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <h2 className="font-extrabold text-base text-plum">Live Street Rescue Queue</h2>
              <span className="text-xs font-bold text-plum-muted">{coldSpots.length} active spots</span>
            </div>
            <div className="space-y-2.5">
              {coldSpots.map((cs) => {
                const st = cs.status || "REPORTED";
                return (
                  <div
                    key={cs.spot_id}
                    className="rounded-2xl bg-white border border-plum/10 p-3.5 flex flex-wrap items-center justify-between gap-3 text-xs"
                  >
                    <div>
                      <div className="font-extrabold text-plum">
                        {cs.landmark} ({cs.headcount} people)
                      </div>
                      <div className="text-plum-muted">Status: {st}</div>
                    </div>
                    {st !== "SHELTERED" && (
                      <button
                        type="button"
                        onClick={async () => {
                          if (!token) return;
                          const nextStatus = st === "REPORTED" ? "DISPATCHED" : "SHELTERED";
                          await updateColdSpotStatusApi(cs.spot_id, nextStatus, token);
                          loadDashboard();
                        }}
                        className="clean-btn goo-plum rounded-full px-3.5 py-1.5 text-xs font-bold inline-flex items-center gap-1.5"
                      >
                        <CheckCircle2 className="w-3.5 h-3.5" />
                        {st === "REPORTED" ? "Dispatch Rescue Van" : "Mark Sheltered"}
                      </button>
                    )}
                  </div>
                );
              })}
            </div>
          </section>

          {/* Live AWS Cloud & Messaging Infrastructure Telemetry */}
          {awsStatus && (
            <section className="goo-capsule rounded-3xl p-5 space-y-3 border border-plum/15">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <Cloud className="w-4 h-4 text-plum" />
                  <h2 className="font-extrabold text-base text-plum">
                    AWS Services &amp; Security Telemetry ({awsStatus.region})
                  </h2>
                </div>
                <button
                  type="button"
                  onClick={() => loadDashboard()}
                  className="clean-btn bg-white border border-plum/15 text-plum rounded-full px-3 py-1 text-[11px] font-bold inline-flex items-center gap-1"
                >
                  <RefreshCw className="w-3 h-3" />
                  Refresh Live Status
                </button>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 text-xs">
                <div className="rounded-2xl bg-white border border-plum/10 p-3.5 space-y-1">
                  <div className="font-extrabold text-plum">Amazon DynamoDB</div>
                  <div className="text-emerald-700 font-bold">{awsStatus.total_ddb_tables} Active Tables</div>
                  <div className="text-[11px] text-plum-muted truncate" title={awsStatus.dynamodb_tables.join(", ")}>
                    {awsStatus.dynamodb_tables.join(", ")}
                  </div>
                </div>
                <div className="rounded-2xl bg-white border border-plum/10 p-3.5 space-y-1">
                  <div className="font-extrabold text-plum">Amazon SES (Email OTP)</div>
                  <div className="text-emerald-700 font-bold">{awsStatus.ses_sender}</div>
                  <div className="text-[11px] text-plum-muted">
                    Verified identities: {awsStatus.ses_identities.length}
                  </div>
                </div>
                <div className="rounded-2xl bg-white border border-plum/10 p-3.5 space-y-1">
                  <div className="font-extrabold text-plum">Amazon SNS Alerts</div>
                  <div className="text-emerald-700 font-bold">{awsStatus.sns_topics.length} Topic Active</div>
                  <div className="text-[11px] text-plum-muted truncate" title={awsStatus.sns_topics.join(", ")}>
                    {awsStatus.sns_topics.map((t) => t.split(":").pop()).join(", ") || "Configuring"}
                  </div>
                </div>
                <div className="rounded-2xl bg-white border border-plum/10 p-3.5 space-y-1">
                  <div className="font-extrabold text-plum">Amazon S3 + Polly Hindi</div>
                  <div className="text-emerald-700 font-bold">{awsStatus.polly_voice}</div>
                  <div className="text-[11px] text-plum-muted truncate">
                    Buckets: {awsStatus.s3_buckets.join(", ") || "Local cache"}
                  </div>
                </div>
                <div className="rounded-2xl bg-white border border-plum/10 p-3.5 space-y-1">
                  <div className="font-extrabold text-plum">AWS KMS &amp; PIN Sealing</div>
                  <div className="text-emerald-700 font-bold">{awsStatus.kms_mode}</div>
                  <div className="text-[11px] text-plum-muted">
                    Audit entries logged: {awsStatus.audit_chain_entries}
                  </div>
                </div>
                <div className="rounded-2xl bg-white border border-plum/10 p-3.5 space-y-1">
                  <div className="font-extrabold text-plum">Amazon EventBridge</div>
                  <div className="text-emerald-700 font-bold">Scheduled Sweep Active</div>
                  <div className="text-[11px] text-plum-muted">{awsStatus.eventbridge_rule}</div>
                </div>
              </div>
            </section>
          )}

          {/* DAY-NULM SUH 15-Day Grievances Queue */}
          <section className="goo-capsule rounded-3xl p-5 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <h2 className="font-extrabold text-base text-plum">DAY-NULM SUH Grievance Register (15-Day SLA)</h2>
              <span className="text-xs font-bold text-plum-muted">{grievances.length} records</span>
            </div>
            {grievances.length === 0 ? (
              <p className="text-xs text-plum-muted">No open shelter grievances filed.</p>
            ) : (
              <div className="space-y-2">
                {grievances.map((g) => (
                  <div key={g.grievance_id} className="rounded-2xl bg-white border border-plum/10 p-3.5 flex flex-wrap justify-between gap-3 text-xs">
                    <div>
                      <div className="font-extrabold text-plum">
                        {g.shelter_id} · {g.category} ({g.status})
                      </div>
                      <div className="text-plum-muted">{g.description}</div>
                    </div>
                    {g.status !== "RESOLVED" && (
                      <button
                        type="button"
                        onClick={async () => {
                          if (!token) return;
                          await patchGrievanceApi(
                            g.grievance_id,
                            "RESOLVED",
                            "Resolved by Shelter Management Committee.",
                            token
                          );
                          loadDashboard();
                        }}
                        className="clean-btn goo-amber rounded-full px-3.5 py-1.5 text-xs font-extrabold h-fit"
                      >
                        Mark Resolved
                      </button>
                    )}
                  </div>
                ))}
              </div>
            )}
          </section>

          {/* CERT-In 180-Day SHA-256 Tamper-Evident Audit Ledger */}
          {auditInfo && (
            <section className="goo-capsule rounded-3xl p-5 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="font-extrabold text-base text-plum">
                  CERT-In 180-Day Hash-Chained Audit Ledger ({auditInfo.total_entries} events)
                </h2>
                <span
                  className={`px-3 py-1 rounded-full text-xs font-extrabold inline-flex items-center gap-1.5 ${
                    auditInfo.chain_valid
                      ? "bg-emerald-100 text-emerald-900"
                      : "bg-rose-100 text-rose-900"
                  }`}
                >
                  {auditInfo.chain_valid ? (
                    <>
                      <ShieldCheck className="w-3.5 h-3.5" />
                      SHA-256 Chain Intact
                    </>
                  ) : (
                    <>
                      <AlertTriangle className="w-3.5 h-3.5" />
                      Chain Tamper Alert
                    </>
                  )}
                </span>
              </div>
              <div className="space-y-1.5 max-h-60 overflow-y-auto text-[11px]">
                {auditInfo.entries.slice(0, 10).map((e) => (
                  <div key={e.audit_id} className="rounded-xl bg-white border border-plum/10 px-3 py-2 flex flex-wrap justify-between gap-2">
                    <div>
                      <span className="font-extrabold text-plum">#{e.seq} {e.action}</span>{" "}
                      <span className="text-plum-muted">· actor={e.actor_id} ({e.actor_role}) · res={e.resource_id}</span>
                    </div>
                    <div className="font-mono text-plum-muted">
                      {e.timestamp_ist.slice(0, 19)} IST · {e.entry_hash.slice(0, 12)}…
                    </div>
                  </div>
                ))}
              </div>
            </section>
          )}
        </>
      )}
    </main>
  );
}
