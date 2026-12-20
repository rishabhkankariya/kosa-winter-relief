<p align="center">
  <img src="frontend/public/images/kosa-logo.jpg" alt="Kosa Logo" width="84" />
</p>

<h1 align="center">Kosa (कोसा)</h1>

<p align="center">
  <strong>Pan-India Night Shelter Discovery, Blanket Dispatch, and Surplus Meal Rescue Platform</strong>
</p>

<p align="center">
  Live Application: <a href="https://kosa.projectsbyrishabh.xyz">kosa.projectsbyrishabh.xyz</a>
</p>

---

## Overview

**Kosa** connects unhoused individuals, community volunteers, food donors, and *Rain Basera* shelter managers across Indian cities. It surfaces verified night shelter availability alongside live municipal/community listings, prevents duplicate relief pickups through atomic inventory transactions, enforces statutory Indian food and data-privacy controls, and runs on a low-cost AWS serverless stack.

---

## Core Capabilities

- **Pan-India Shelter Finder (`/shelters`):** Zero-login city search and GPS lookup powered by OpenStreetMap Nominatim and Overpass, live cold-wave weather alerts, bilingual Hindi/English (`हिन्दी | EN`) voice directions via Amazon Polly, municipal helpline shortcuts (`14461`, `1916`, `112`), and anonymized street cold-spot reporting.
- **Conflict-Free Volunteer Dispatch (`/dispatch`):** Email OTP-verified volunteer onboarding (Amazon SES with Gmail SMTP relay), atomic batch claiming using DynamoDB `TransactWriteItems`, live OSRM road routing, 4-digit Gate PIN delivery confirmation, and automated mid-route shelter redirection.
- **Compliant Meal & Gear Donations (`/donate`):** Priority queueing for perishable hot food under FSSAI hygiene attestation rules (maximum 4-hour holding window) and automated expiry sweeps.
- **Shelter Operations & Compliance (`/admin`, `/privacy`):** Live inventory and rescue van dispatch controls, DAY-NULM SUH 15-day grievance tracking, tamper-evident SHA-256 hash-chained audit logs (CERT-In alignment), DPDP Act 2023 consent/erasure workflows, and real-time AWS infrastructure telemetry.

---

## Architecture & Tech Stack

| Layer | Implementation |
|---|---|
| **Frontend** | Next.js 15, TypeScript, Tailwind CSS, Leaflet, GSAP (static export to S3 + CloudFront) |
| **Backend API** | Python 3.11, FastAPI, Mangum on AWS Lambda (`arm64` Graviton2) via API Gateway HTTP API v2 |
| **Data & Messaging** | Amazon DynamoDB (`PAY_PER_REQUEST`, Streams, TTL, GSI), Amazon SNS, Amazon EventBridge, Amazon S3, Amazon Polly (`hi-IN`), Amazon SES |
| **Local Development** | Moto AWS simulation backed by durable SQLite WAL (`backend/run_local.py`) |
| **CI/CD & IaC** | AWS SAM (`backend/template.yaml`), `deploy_aws.ps1`, GitHub Actions (`.github/workflows/ci-cd.yml`) |

---

## Project Structure

```text
kosa/
├── .github/workflows/ci-cd.yml   # Automated test suite and AWS deployment pipeline
├── backend/
│   ├── src/handlers/             # FastAPI Lambda entry points, Polly/S3 audio, Streams & EventBridge
│   ├── src/lib/                  # DynamoDB repository, security, SES/SMTP email, geo & weather
│   ├── tests/                    # Pytest concurrency, AWS integration & compliance suite
│   ├── build_lambda.py           # Cross-platform Linux ARM64 package builder
│   └── template.yaml             # AWS SAM serverless infrastructure definition
├── frontend/
│   ├── public/                   # PWA manifest, icons & visual assets
│   └── src/                      # Next.js App Router pages, map components & validators
├── scripts/                      # Data seeding and concurrency race verification scripts
├── DEPLOY_AWS.md                 # AWS deployment cost breakdown and teardown guide
└── deploy_aws.ps1                # End-to-end AWS CLI & S3/CloudFront deployment script
```

---

## Local Development

### Prerequisites
- Python 3.11+
- Node.js 20+

### 1. Backend API
```powershell
cd backend
python -m venv .venv
.\.venv\Scripts\Activate.ps1
pip install -r requirements.txt
pytest -v
python run_local.py
```

### 2. Frontend Web App
```powershell
cd frontend
copy .env.example .env.local
npm install
npm run dev
```

---

## AWS Deployment & CI/CD

Kosa is architected to deploy within a minimal serverless budget using AWS CLI (no SAM CLI required).

```powershell
.\deploy_aws.ps1 -Profile kosa -SesSenderEmail "your-email@gmail.com" -BudgetAlertEmail "your-email@gmail.com"
```

See [DEPLOY_AWS.md](DEPLOY_AWS.md) for IAM prerequisites, SES configuration, cost estimation, and GitHub Actions Secrets setup for automated pushes on `main`.

---

## Contributors (Team GitIgnore)

- **Vishvajitsinh Gohil** ([@Vishvajit1947](https://github.com/Vishvajit1947)) - Team Lead
- **Rishabh Kankariya** ([@rishabhkankariya](https://github.com/rishabhkankariya))
- **Vraj Patel** ([@VRAJPATEL621204](https://github.com/VRAJPATEL621204))
