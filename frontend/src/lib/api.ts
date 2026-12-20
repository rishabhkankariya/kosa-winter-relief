export interface Shelter {
  shelter_id: string;
  name: string;
  eloc: string;
  lat: number;
  lng: number;
  landmark: string;
  beds_open: number | null;
  blankets_needed: number | null;
  meals_needed: number | null;
  capacity_verified?: boolean;
  data_source?: string;
  tags: string[];
  last_served_at: number;
  hindi_summary: string;
  distance_km?: number;
  shelter_type?: string;
  helpline?: string;
  facilities?: string[];
  is_live?: boolean;
  suh_norms?: {
    space_sqft_per_bed: number;
    separate_women_wing: boolean;
    female_caregiver_on_duty: boolean;
    free_24x7_entry: boolean;
    grievance_resolution_days: number;
    no_unconsented_photo_policy: boolean;
  };
}

export interface GrievanceItem {
  grievance_id: string;
  shelter_id: string;
  category: string;
  description: string;
  reporter_label: string;
  status: "OPEN" | "IN_REVIEW" | "RESOLVED";
  resolution_note: string;
  created_at: number;
  sla_due_at: number;
}

export interface AuditEntry {
  audit_id: string;
  seq: number;
  timestamp_utc: string;
  timestamp_ist: string;
  actor_id: string;
  actor_role: string;
  action: string;
  resource_id: string;
  prev_hash: string;
  entry_hash: string;
}

export interface WeatherInfo {
  temp_c: number;
  feels_like_c: number;
  wind_kmh: number;
  alert_level: "CRITICAL" | "COLD_WAVE" | "MILD";
  is_live: boolean;
}

export interface ColdSpot {
  spot_id: string;
  landmark: string;
  lat: number;
  lng: number;
  headcount: number;
  needs: string[];
  status?: "REPORTED" | "DISPATCHED" | "SHELTERED";
  distance_km?: number;
}

export interface ReliefBundle {
  bundle_id: string;
  type: "FOOD" | "GEAR";
  title: string;
  donor_name: string;
  pickup_landmark: string;
  eloc: string;
  lat: number;
  lng: number;
  total_qty: number;
  available_qty: number;
  best_before_epoch: number;
  target_shelter_id: string;
  status: string;
  version: number;
  distance_km?: number;
}

export const API_URL = process.env.NEXT_PUBLIC_API_URL || "http://127.0.0.1:8000";

const FALLBACK_SHELTERS: Shelter[] = [
  {
    shelter_id: "sh-mori-gate",
    name: "Rain Basera No. 4 · Mori Gate",
    eloc: "M4K8P2",
    lat: 28.6675,
    lng: 77.2273,
    landmark: "Near Kashmere Gate Metro Gate 2 (200m)",
    beds_open: 6,
    blankets_needed: 20,
    meals_needed: 40,
    tags: ["men", "women", "family"],
    last_served_at: Math.floor(Date.now() / 1000) - 2700,
    hindi_summary: "Sabse paas Rain Basera Mori Gate ke paas 200 meter door hai. Chheh bed khaali hain.",
    distance_km: 0.4,
  },
  {
    shelter_id: "sh-gurudwara",
    name: "Seva Gurudwara Night Shelter",
    eloc: "G9R2T1",
    lat: 28.6619,
    lng: 77.2289,
    landmark: "Opposite Old Delhi Railway Exit 1 (450m)",
    beds_open: 14,
    blankets_needed: 15,
    meals_needed: 25,
    tags: ["men", "women", "food"],
    last_served_at: Math.floor(Date.now() / 1000) - 14400,
    hindi_summary: "Seva Gurudwara shelter Old Delhi railway exit ke saamne hai. Chaudah bed aur garam khaana uplabdh hai.",
    distance_km: 0.8,
  },
  {
    shelter_id: "sh-yamuna-bazar",
    name: "Yamuna Bazar Winter Tent",
    eloc: "Y7B3N5",
    lat: 28.6604,
    lng: 77.2392,
    landmark: "Near Nigambodh Ghat Bus Stand (300m)",
    beds_open: 9,
    blankets_needed: 18,
    meals_needed: 30,
    tags: ["men", "family", "food"],
    last_served_at: Math.floor(Date.now() / 1000) - 21600,
    hindi_summary: "Yamuna Bazar winter tent Nigambodh Ghat bus stand ke paas hai. Nau bed aur kambal zaroorat mein hain.",
    distance_km: 1.3,
  },
];

const FALLBACK_COLDSPOTS: ColdSpot[] = [
  {
    spot_id: "cs-metro-gate3",
    landmark: "Under Flyover Pillar 12 · Metro Gate 3 (~5 elderly)",
    lat: 28.6652,
    lng: 77.2314,
    headcount: 5,
    needs: ["blankets", "food"],
    distance_km: 0.5,
  },
];

const FALLBACK_BUNDLES: ReliefBundle[] = [
  {
    bundle_id: "bd-hot-meals-isbt",
    type: "FOOD",
    title: "30 Hot Veg Meal Boxes",
    donor_name: "Community Kitchen · ISBT",
    pickup_landmark: "ISBT Kashmere Gate Stall 2",
    eloc: "K2S9M4",
    lat: 28.6682,
    lng: 77.2291,
    total_qty: 30,
    available_qty: 30,
    best_before_epoch: Math.floor(Date.now() / 1000) + 6000,
    target_shelter_id: "sh-mori-gate",
    status: "OPEN",
    version: 1,
    distance_km: 0.6,
  },
  {
    bundle_id: "bd-blankets-gate4",
    type: "GEAR",
    title: "25 Heavy Wool Blankets",
    donor_name: "North Campus Hostel Drive",
    pickup_landmark: "Hostel Gate 4, Vishwavidyalaya",
    eloc: "V4H8L2",
    lat: 28.6881,
    lng: 77.2116,
    total_qty: 25,
    available_qty: 25,
    best_before_epoch: Math.floor(Date.now() / 1000) + 86400,
    target_shelter_id: "sh-mori-gate",
    status: "OPEN",
    version: 1,
    distance_km: 2.3,
  },
];

export async function fetchShelters(
  filter = "all",
  lat = 28.6675,
  lng = 77.2273
): Promise<{
  shelters: Shelter[];
  cold_spots: ColdSpot[];
  offlineFallback: boolean;
}> {
  try {
    const res = await fetch(
      `${API_URL}/shelters?filter=${encodeURIComponent(filter)}&lat=${lat}&lng=${lng}`,
      { cache: "no-store" }
    );
    if (!res.ok) throw new Error("API error");
    const data = await res.json();
    return { ...data, offlineFallback: false };
  } catch {
    const filtered =
      filter === "all"
        ? FALLBACK_SHELTERS
        : filter === "beds"
          ? FALLBACK_SHELTERS.filter((s) => (s.beds_open ?? 0) > 0)
          : FALLBACK_SHELTERS.filter((s) => s.tags.includes(filter));
    return { shelters: filtered, cold_spots: FALLBACK_COLDSPOTS, offlineFallback: true };
  }
}

export async function fetchBundles(lat = 28.6675, lng = 77.2273): Promise<{ bundles: ReliefBundle[]; offlineFallback: boolean }> {
  try {
    const res = await fetch(`${API_URL}/bundles?lat=${lat}&lng=${lng}`, { cache: "no-store" });
    if (!res.ok) throw new Error("API error");
    const data = await res.json();
    return { bundles: data.bundles, offlineFallback: false };
  } catch {
    return { bundles: FALLBACK_BUNDLES, offlineFallback: true };
  }
}

export interface RegisterVerificationChallenge {
  verification_required: boolean;
  email: string;
  user_id?: string;
  delivery_channel: string;
  ses_status: string;
  ses_message_id?: string | null;
  sandbox_preview_code?: string;
}

export interface AwsServiceStatus {
  region: string;
  dynamodb_tables: string[];
  total_ddb_tables: number;
  sns_topics: string[];
  s3_buckets: string[];
  ses_sender: string;
  ses_identities: string[];
  kms_mode: string;
  polly_voice: string;
  eventbridge_rule: string;
  audit_chain_entries: number;
}

function extractApiError(data: Record<string, unknown>, fallback: string): string {
  const detail = data?.detail as Record<string, unknown> | string | undefined;
  if (typeof detail === "string") return detail;
  if (detail && typeof detail === "object") {
    if (detail.error === "EMAIL_NOT_VERIFIED") {
      return `EMAIL_NOT_VERIFIED: ${detail.message || "Please verify your email OTP before signing in."}`;
    }
    return String(detail.message || detail.error || fallback);
  }
  return fallback;
}

export async function loginApi(email: string, password: string) {
  const res = await fetch(`${API_URL}/auth/login`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ email, password }),
  });
  const data = await res.json();
  if (!res.ok) throw new Error(extractApiError(data, "Login failed"));
  return data;
}

export async function registerApi(payload: {
  email: string;
  name: string;
  password: string;
  role: "volunteer" | "donor";
  dpdp_consent: boolean;
}): Promise<RegisterVerificationChallenge> {
  const res = await fetch(`${API_URL}/auth/register`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
  const data = await res.json();
  if (!res.ok) throw new Error(extractApiError(data, "Registration failed"));
  return data;
}

export async function verifyEmailApi(email: string, code: string) {
  const res = await fetch(`${API_URL}/auth/verify-email`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ email, code }),
  });
  const data = await res.json();
  if (!res.ok) throw new Error(extractApiError(data, "Email OTP verification failed"));
  return data;
}

export async function resendOtpApi(email: string): Promise<RegisterVerificationChallenge> {
  const res = await fetch(`${API_URL}/auth/resend-otp`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ email }),
  });
  const data = await res.json();
  if (!res.ok) throw new Error(extractApiError(data, "Could not resend verification email"));
  return data;
}

export async function claimBundleApi(
  bundleId: string,
  qty: number,
  token: string,
  volunteerName = "Volunteer",
  targetShelterId = "sh-mori-gate"
): Promise<{ status: number; data: Record<string, unknown> }> {
  const idemKey = `kosa-${bundleId}-${Date.now()}`;
  const res = await fetch(`${API_URL}/bundles/${bundleId}/claim`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "Idempotency-Key": idemKey,
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify({
      volunteer_name: volunteerName,
      qty,
      target_shelter_id: targetShelterId,
    }),
  });
  const data = await res.json();
  return { status: res.status, data };
}

export async function patchShelterNeedsApi(
  shelterId: string,
  patch: { beds_open?: number; blankets_needed?: number; meals_needed?: number },
  token: string
) {
  const res = await fetch(`${API_URL}/shelters/${shelterId}/needs`, {
    method: "PATCH",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify(patch),
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data?.detail?.error || "Update failed");
  return data;
}

export async function fetchManagerPinApi(shelterId: string, token: string): Promise<string> {
  const res = await fetch(`${API_URL}/shelters/${shelterId}/manager-pin`, {
    headers: { Authorization: `Bearer ${token}` },
    cache: "no-store",
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data?.detail?.error || "PIN fetch failed");
  return data.handoff_pin;
}

export async function createColdSpotApi(payload: {
  landmark: string;
  lat: number;
  lng: number;
  headcount: number;
  needs: string[];
  dpdp_consent: boolean;
}): Promise<{ cold_spot: ColdSpot }> {
  const res = await fetch(`${API_URL}/cold-spots`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data?.detail?.message || "Cold spot create failed");
  return data;
}

export async function createShelterApi(payload: {
  name: string;
  landmark: string;
  lat: number;
  lng: number;
  beds_open: number;
  blankets_needed: number;
  meals_needed: number;
  helpline: string;
  pin: string;
  dpdp_consent: boolean;
}, token?: string | null): Promise<{ shelter: Shelter }> {
  const headers: Record<string, string> = { "Content-Type": "application/json" };
  if (token) headers.Authorization = `Bearer ${token}`;
  const res = await fetch(`${API_URL}/shelters`, {
    method: "POST",
    headers,
    body: JSON.stringify(payload),
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data?.detail?.message || "Shelter registration failed");
  return data;
}

export async function createBundleApi(payload: {
  type: "FOOD" | "GEAR";
  title: string;
  donor_name: string;
  pickup_landmark: string;
  lat?: number;
  lng?: number;
  target_shelter_id?: string;
  total_qty: number;
  best_before_hours: number;
  dpdp_consent: boolean;
  hygiene_certified?: boolean;
  food_category?: "Pure Veg" | "Mixed" | "Winter Gear";
  fssai_reg_no?: string;
}, token?: string | null) {
  const headers: Record<string, string> = { "Content-Type": "application/json" };
  if (token) headers.Authorization = `Bearer ${token}`;
  const res = await fetch(`${API_URL}/bundles`, {
    method: "POST",
    headers,
    body: JSON.stringify(payload),
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data?.detail?.message || data?.detail?.error || "Donation failed");
  return data;
}

export async function deliverClaimApi(claimId: string, pin: string, token: string) {
  const res = await fetch(`${API_URL}/claims/${claimId}/deliver`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify({ pin }),
  });
  return { status: res.status, data: await res.json() };
}

export async function updateColdSpotStatusApi(
  spotId: string,
  status: "REPORTED" | "DISPATCHED" | "SHELTERED",
  token: string
): Promise<{ cold_spot: ColdSpot }> {
  const res = await fetch(`${API_URL}/cold-spots/${spotId}/status`, {
    method: "PATCH",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify({ status }),
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data?.detail?.error || "Cold spot status update failed");
  return data;
}

export async function fetchGrievancesApi(): Promise<{ grievances: GrievanceItem[] }> {
  const res = await fetch(`${API_URL}/grievances`, { cache: "no-store" });
  if (!res.ok) return { grievances: [] };
  return res.json();
}

export async function createGrievanceApi(payload: {
  shelter_id: string;
  category: string;
  description: string;
  reporter_name: string;
  dpdp_consent: boolean;
}, token?: string | null): Promise<{ grievance: GrievanceItem }> {
  const headers: Record<string, string> = { "Content-Type": "application/json" };
  if (token) headers.Authorization = `Bearer ${token}`;
  const res = await fetch(`${API_URL}/grievances`, {
    method: "POST",
    headers,
    body: JSON.stringify(payload),
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data?.detail?.message || "Grievance submission failed");
  return data;
}

export async function patchGrievanceApi(
  grievanceId: string,
  status: "OPEN" | "IN_REVIEW" | "RESOLVED",
  resolutionNote: string,
  token: string
) {
  const res = await fetch(`${API_URL}/grievances/${grievanceId}`, {
    method: "PATCH",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify({ status, resolution_note: resolutionNote }),
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data?.detail?.error || "Grievance update failed");
  return data;
}

export async function fetchAuditLogsApi(token: string): Promise<{
  chain_valid: boolean;
  total_entries: number;
  broken_at_seq: number | null;
  entries: AuditEntry[];
}> {
  const res = await fetch(`${API_URL}/audit-logs`, {
    headers: { Authorization: `Bearer ${token}` },
    cache: "no-store",
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data?.detail?.error || "Audit fetch failed");
  return data;
}

export async function fetchAwsStatusApi(token: string): Promise<AwsServiceStatus> {
  const res = await fetch(`${API_URL}/aws/status`, {
    headers: { Authorization: `Bearer ${token}` },
    cache: "no-store",
  });
  const data = await res.json();
  if (!res.ok) throw new Error(extractApiError(data, "AWS service status fetch failed"));
  return data;
}

export async function eraseMyDataApi(donorName?: string, token?: string | null) {
  const headers: Record<string, string> = { "Content-Type": "application/json" };
  if (token) headers.Authorization = `Bearer ${token}`;
  const res = await fetch(`${API_URL}/privacy/erase`, {
    method: "POST",
    headers,
    body: JSON.stringify({ donor_name: donorName || null }),
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data?.detail?.error || "Data erasure failed");
  return data;
}

export interface RouteGeometry {
  coordinates: [number, number][];
  distance_km: number;
  duration_min: number;
  road_summary: string;
  is_live: boolean;
}

export interface VerifiedDelivery {
  claim_id: string;
  bundle_title: string;
  bundle_type: "FOOD" | "GEAR";
  claimed_qty: number;
  target_shelter_id: string;
  target_shelter_name: string;
  volunteer_label: string;
  delivered_at: number;
  receipt_hash: string;
}

export interface ImpactSummary {
  blankets_delivered: number;
  meals_rescued: number;
  total_open_beds?: number;
  verified_deliveries_count?: number;
  in_transit_claims?: number;
  active_shelters: number;
  open_bundles_qty?: number;
  active_rescue_alerts?: number;
}

export async function fetchRouteApi(
  originLat: number,
  originLng: number,
  destLat: number,
  destLng: number
): Promise<RouteGeometry> {
  try {
    const res = await fetch(
      `${API_URL}/route?origin_lat=${originLat}&origin_lng=${originLng}&dest_lat=${destLat}&dest_lng=${destLng}`,
      { cache: "no-store" }
    );
    if (!res.ok) throw new Error("Route fetch failed");
    return res.json();
  } catch {
    return {
      coordinates: [
        [originLat, originLng],
        [destLat, destLng],
      ],
      distance_km: 1.5,
      duration_min: 5,
      road_summary: "City Relief Route",
      is_live: false,
    };
  }
}

export interface ActiveClaim {
  claim_id: string;
  bundle_id: string;
  bundle_title: string;
  bundle_type: "FOOD" | "GEAR";
  target_shelter_id: string;
  reroute_to_shelter_id?: string;
  claimed_qty: number;
  status: "IN_TRANSIT" | "REROUTED" | "DELIVERED";
  created_at: number;
  delivered_at?: number;
  receipt_hash?: string;
}

export async function fetchMyClaimsApi(token: string): Promise<{ claims: ActiveClaim[] }> {
  try {
    const res = await fetch(`${API_URL}/claims/mine`, {
      headers: { Authorization: `Bearer ${token}` },
      cache: "no-store",
    });
    if (!res.ok) return { claims: [] };
    return res.json();
  } catch {
    return { claims: [] };
  }
}

export async function fetchRecentDeliveriesApi(): Promise<{ deliveries: VerifiedDelivery[] }> {
  try {
    const res = await fetch(`${API_URL}/deliveries/recent`, { cache: "no-store" });
    if (!res.ok) return { deliveries: [] };
    return res.json();
  } catch {
    return { deliveries: [] };
  }
}

export async function fetchWeatherApi(lat: number, lng: number): Promise<WeatherInfo> {
  try {
    const res = await fetch(`${API_URL}/weather?lat=${lat}&lng=${lng}`, { cache: "no-store" });
    if (!res.ok) throw new Error("Weather fetch failed");
    return res.json();
  } catch {
    return {
      temp_c: 9.0,
      feels_like_c: 7.5,
      wind_kmh: 10.0,
      alert_level: "COLD_WAVE",
      is_live: false,
    };
  }
}

export async function fetchImpactApi(): Promise<ImpactSummary> {
  try {
    const res = await fetch(`${API_URL}/impact`, { cache: "no-store" });
    if (!res.ok) throw new Error("Impact fetch failed");
    return res.json();
  } catch {
    return {
      blankets_delivered: 25,
      meals_rescued: 40,
      total_open_beds: 29,
      verified_deliveries_count: 2,
      active_shelters: 3,
    };
  }
}
