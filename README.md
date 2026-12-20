# Kosa (कोसा) — Pan-India Winter Shelter, Blanket & Hot Meal Relief Network

> Built by **Team GitIgnore** (*Vishvajitsinh Gohil*, *Rishabh Kankariya*, *Vraj Patel*) for **WeMakeDevs AWS Winter Hacks (Dec 18–20, 2026)**

**Kosa (कोसा)** connects unhoused citizens and community volunteers across **all Indian cities** to real ***Rain Basera* night shelters**, routes **warm blankets & woollens**, and rescues **hot surplus meals** within safe temperature windows—backed by real road routing, Amazon SES OTP verification, DynamoDB `TransactWriteItems` receipts, Indian statutory compliance, and a **<\$5 AWS serverless footprint**.

## Core Capabilities
- **Pan-India Live Relief Data (Zero Mandatory Map Keys):**
  - **All-India City & GPS Search (`/shelters`):** OpenStreetMap Nominatim (`countrycodes=in`) + browser GPS geolocation.
  - **Real Shelter Directory & Self-Registration:** Live Overpass / bounded Nominatim lookup for Night Shelters, Gurudwaras, and Dharamshalas (`OSM Directory` clearly separated from `Verified Capacity` shelters registered via `POST /shelters`).
  - **Live Cold-Wave Weather:** Real-time **Open-Meteo** temperature, feels-like temperature, wind speed, and cold-wave alerts (`GET /weather`).
  - **Turn-by-Turn Road Routing (`/dispatch`):** Live **OSRM** (`router.project-osrm.org`) street polylines, distance (`km`), ETA (`min`), and road names (`GET /route`), plus automated mid-route shelter re-routing when needs drop to zero.
  - **Hindi-First (`हिन्दी | EN`) PWA:** Bilingual interface, installable `manifest.json`, Amazon Polly (`hi-IN` `Aditi`) S3-cached + browser audio guidance, and 1-tap WhatsApp / `tel:` municipal helplines (`14461`, `1916`, `112`).
- **Verification, Cybersecurity & Indian Statutory Compliance:**
  - **Strict Client + Server Validation:** RFC email format, 8+ char letter+number password rules, 4-digit Gate PINs, 6-digit numeric OTPs, and Indian helpline/phone regex checks.
  - **Amazon SES Email OTP Verification:** Unverified volunteers are blocked (`403 EMAIL_NOT_VERIFIED`) until verifying their 6-digit HMAC-hashed OTP stored with a 10-minute TTL in DynamoDB `Kosa_Verifications` (5-attempt brute-force lockout + resend flow).
  - **DPDP Act, 2023 (`/privacy`):** Explicit opt-in consent ledger (`Kosa_Consents`), 4-hour TTL on street cold spots, and live **Withdraw Consent & Erase PII** (`POST /privacy/erase`).
  - **CERT-In Directions (2022):** Synchronized UTC + IST tamper-evident **SHA-256 hash-chained audit ledger** (`Kosa_AuditLedger`, 180-day TTL) verified on `/admin`.
  - **FSSAI Surplus Food Rules (2019):** Attested food hygiene compliance and <= 4-hour cooked meal holding window (`/donate`) + 15-minute EventBridge expiry sweep.
  - **DAY-NULM SUH Operational Guidelines:** 50 sq.ft/bed space & women's wing indicators, zero unconsented resident photography rule, and **15-day Grievance Redressal** (`Kosa_Grievances`).
  - **Defense in Depth:** PBKDF2-HMAC-SHA256 passwords, HMAC-SHA256 JWT RBAC (`volunteer`, `donor`, `shelter_manager`), sealed + hashed delivery Gate PINs with 5-attempt lockouts, sliding-window rate limits, XSS sanitization, and strict CORS.

## AWS Architecture (<\$5 Budget Optimized)
- **Compute:** **AWS Lambda** (`arm64` Graviton2, Python 3.11 + FastAPI + Mangum):
  - `ApiFunction` (`256 MB`, HTTP API v2 proxy)
  - `ReRouteDispatcherFunction` (`128 MB`, DynamoDB Streams -> **Amazon SNS** `Kosa_MidRouteAlerts`)
  - `ExpirySweepFunction` (`128 MB`, **Amazon EventBridge** `rate(15 minutes)`)
- **API & CDN:** **Amazon API Gateway (HTTP API v2)** with burst throttling + **Amazon S3 + CloudFront** (Origin Access Control + `SpaRewriteFunction` edge JS for clean static Next.js routing over HTTPS).
- **Database & Security:** **Amazon DynamoDB** (10 `PAY_PER_REQUEST` tables with AWS-managed SSE, TTLs, `by_shelter` GSI, and atomic `TransactWriteItems`). Optional KMS CMK flag (`UseCustomerKmsKey=false` saves \$1/month).
- **Messaging & Voice:** **Amazon SES** OTP emails + **Amazon Polly** (`hi-IN`) cached in S3 (90-day lifecycle expiry).
- **Cost Controls:** **CloudWatch LogGroups** (`7-day` retention) + **AWS Budgets** (\$5 guardrail alerting at 50%, 80%, and 95% forecasted). See [DEPLOY_AWS.md](DEPLOY_AWS.md).

## Project Structure
- `frontend/` — Next.js 15 (TypeScript, Tailwind CSS, GSAP, Leaflet) PWA & static export (`/`, `/shelters`, `/dispatch`, `/donate`, `/privacy`, `/admin`)
- `backend/` — AWS SAM (`template.yaml`), `build_lambda.py` (`arm64` Linux wheel packager), FastAPI + Mangum Lambdas (`src/handlers/`), DynamoDB & SQLite persistence (`src/lib/`), `pytest` suite (`tests/`)
- `deploy_aws.ps1` & `DEPLOY_AWS.md` — One-command AWS CLI deployment & cost guide
- `.github/workflows/ci-cd.yml` — Automated GitHub Actions CI/CD (test + ARM64 Lambda + CloudFormation + CloudFront sync on `git push`)
- `scripts/` — `seed_data.py` & `simulate_race.py`

## Quick Start (Local)
### 1. Backend (Python 3.11 + FastAPI + Moto/SQLite WAL)
```powershell
cd backend
python -m venv .venv
.\.venv\Scripts\Activate.ps1
pip install -r requirements.txt
pytest -v
python run_local.py
```

### 2. Frontend (Next.js PWA)
```powershell
cd frontend
copy .env.example .env.local
npm install
npm run build
npm run start -- -p 3000
```

## Deploy to AWS (<\$5 Budget)
Requires only AWS CLI (`aws`), Python 3.11, and Node.js (no SAM CLI install needed):
```powershell
.\deploy_aws.ps1 -SesSenderEmail "your-email@gmail.com" -BudgetAlertEmail "your-email@gmail.com"
```
See [DEPLOY_AWS.md](DEPLOY_AWS.md) for IAM prerequisites, SES sandbox notes, cost breakdown, and cleanup commands.
