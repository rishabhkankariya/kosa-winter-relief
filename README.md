<p align="center">
  <img src="frontend/public/images/kosa-logo.jpg" alt="Kosa Logo" width="84" />
</p>

<h1 align="center">Kosa (कोसा)</h1>

<p align="center">
  <strong>Pan-India Night Shelter Discovery, Blanket Dispatch, and Surplus Meal Rescue Platform</strong>
</p>

<p align="center">
  <a href="https://kosa.projectsbyrishabh.xyz"><img src="https://img.shields.io/badge/Live-kosa.projectsbyrishabh.xyz-2a1150?style=flat-square" alt="Live Demo" /></a>
  <a href="https://github.com/rishabhkankariya/kosa-winter-relief/actions/workflows/ci-cd.yml"><img src="https://github.com/rishabhkankariya/kosa-winter-relief/actions/workflows/ci-cd.yml/badge.svg" alt="AWS CI/CD" /></a>
  <img src="https://img.shields.io/badge/AWS-Serverless%20%28ap--south--1%29-ff9900?style=flat-square" alt="AWS Serverless" />
  <img src="https://img.shields.io/badge/Hackathon-Winter%20Hacks%202026-ff4c70?style=flat-square" alt="WeMakeDevs Winter Hacks 2026" />
  <a href="LICENSE"><img src="https://img.shields.io/badge/License-MIT-065f46?style=flat-square" alt="MIT License" /></a>
</p>

---

## Submission Links

| Resource | Link |
|---|---|
| **Live Application (CloudFront HTTPS)** | [kosa.projectsbyrishabh.xyz](https://kosa.projectsbyrishabh.xyz) |
| **Backend API (API Gateway HTTP API v2)** | [whasgxqn6c.execute-api.ap-south-1.amazonaws.com](https://whasgxqn6c.execute-api.ap-south-1.amazonaws.com/impact) |
| **Architecture & AWS Briefing (PDF)** | [docs/ARCHITECTURE_BRIEFING.pdf](docs/ARCHITECTURE_BRIEFING.pdf) |
| **AWS Cost & Deployment Guide** | [docs/DEPLOY_AWS.md](docs/DEPLOY_AWS.md) |

---

## Problem & Solution

During Indian winters, unhoused citizens struggle to locate open *Rain Basera* night shelters while nearby hostels, events, and kitchens often hold surplus blankets and hot meals that expire before reaching shelters in need.

**Kosa** bridges that gap in real time with zero-login shelter discovery, race-free volunteer dispatch, automated mid-route redirection, and Indian statutory compliance across a low-cost AWS serverless footprint (designed to operate under \$5 credit).

---

## Core Capabilities

- **Pan-India Shelter Finder (`/shelters`):** Zero-login city search and GPS lookup via OpenStreetMap Nominatim and Overpass, live cold-wave weather alerts, bilingual Hindi/English (`हिन्दी | EN`) voice directions via Amazon Polly, municipal helpline shortcuts (`14461`, `1916`, `112`), and anonymized street cold-spot reporting.
- **Conflict-Free Volunteer Dispatch (`/dispatch`):** Email OTP-verified volunteer onboarding (Amazon SES with Gmail SMTP relay), atomic batch claiming using DynamoDB `TransactWriteItems`, live OSRM road routing, 4-digit Gate PIN delivery confirmation, and automated mid-route shelter redirection.
- **Compliant Meal & Gear Donations (`/donate`):** Priority queueing for perishable hot food under FSSAI hygiene attestation rules (maximum 4-hour holding window) and automated expiry sweeps.
- **Shelter Operations & Compliance (`/admin`, `/privacy`):** Live inventory and rescue van dispatch controls, DAY-NULM SUH 15-day grievance tracking, tamper-evident SHA-256 hash-chained audit logs (CERT-In alignment), DPDP Act 2023 consent/erasure workflows, and real-time AWS infrastructure telemetry.

---

## Architecture & Tech Stack

| Layer | Implementation |
|---|---|
| **Frontend** | Next.js 15, TypeScript, Tailwind CSS, Leaflet, GSAP (static export to S3 + CloudFront OAC) |
| **Backend API** | Python 3.11, FastAPI, Mangum on AWS Lambda (`arm64` Graviton2) via API Gateway HTTP API v2 |
| **Data & Messaging** | Amazon DynamoDB (`PAY_PER_REQUEST`, Streams, TTL, GSI), Amazon SNS, Amazon EventBridge, Amazon S3, Amazon Polly (`hi-IN`), Amazon SES |
| **Security & Cost** | AWS SSM Parameter Store (`SecureString`), AWS-managed SSE, 7-day CloudWatch Log retention, AWS Budgets (\$5 guardrail) |
| **CI/CD & IaC** | AWS SAM (`backend/template.yaml`), `scripts/deploy_aws.ps1`, GitHub Actions (`.github/workflows/ci-cd.yml`) |

---

## Repository Structure

```text
kosa-winter-relief/
├── .github/workflows/ci-cd.yml     # Automated test suite and AWS deployment pipeline
├── backend/
│   ├── src/handlers/               # FastAPI Lambda API, Polly/S3 audio, Streams & EventBridge
│   ├── src/lib/                    # DynamoDB repository, security, SES/SMTP email, geo & weather
│   ├── tests/                      # Pytest concurrency, AWS integration & compliance suite
│   ├── build_lambda.py             # Cross-platform Linux ARM64 package builder
│   └── template.yaml               # AWS SAM serverless infrastructure definition
├── docs/
│   ├── ARCHITECTURE_BRIEFING.pdf   # Full architecture and AWS briefing deck
│   └── DEPLOY_AWS.md               # Cost breakdown, IAM setup, CI/CD & teardown guide
├── frontend/
│   ├── public/                     # PWA manifest, icons & visual assets
│   └── src/                        # Next.js App Router pages, map components & validators
├── scripts/
│   ├── deploy_aws.ps1              # End-to-end AWS CLI & S3/CloudFront deployment script
│   ├── seed_data.py                # Local seed helper
│   └── simulate_race.py            # Concurrent claim race condition verifier
├── .gitignore
├── LICENSE
└── README.md
```

---

## Quick Start (Local)

### Backend API
```powershell
cd backend
python -m venv .venv
.\.venv\Scripts\Activate.ps1
pip install -r requirements.txt
pytest -v
python run_local.py
```

### Frontend Web App
```powershell
cd frontend
copy .env.example .env.local
npm install
npm run dev
```

### Deploy to AWS
```powershell
.\scripts\deploy_aws.ps1 -Profile kosa -SesSenderEmail "your-email@gmail.com" -BudgetAlertEmail "your-email@gmail.com"
```

---

## Team GitIgnore (WeMakeDevs AWS Winter Hacks 2026)

| Member | Role | GitHub | LinkedIn |
|---|---|---|---|
| **Vishvajitsinh Gohil** | Team Lead & Cloud Architecture | [@Vishvajit1947](https://github.com/Vishvajit1947) | [Profile](https://www.linkedin.com/in/vishvajitsinh-gohil-42434b32b/) |
| **Rishabh Kankariya** | Full-Stack PWA & Mapping | [@rishabhkankariya](https://github.com/rishabhkankariya) | [Profile](https://www.linkedin.com/in/rishabh-kankariya/) |
| **Vraj Patel** | Security, Compliance & QA | [@VRAJPATEL621204](https://github.com/VRAJPATEL621204) | [Profile](https://www.linkedin.com/in/vraj-patel1204/) |

---

## License

Released under the [MIT License](LICENSE).
