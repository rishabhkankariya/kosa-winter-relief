# Deploying Kosa on AWS Under \$5

Kosa (`backend/template.yaml` + `deploy_aws.ps1`) is configured for **ultra-low-cost serverless hosting in `ap-south-1` (Mumbai)** with zero idle servers, no NAT Gateways, no EC2 instances, and no fixed KMS key fees.

## Estimated Cost Breakdown (`ap-south-1`)

| AWS Service | Configuration | Estimated Monthly Cost (Hackathon / Moderate Traffic) |
|---|---|---|
| **Amazon S3 + CloudFront** | Private S3 static Next.js export + `PriceClass_200` HTTPS CDN (`*.cloudfront.net`) | **~\$0.00 – \$0.05** (1 TB / 10M HTTPS reqs Free Tier 12 mo) |
| **AWS Lambda (`arm64`)** | 3 Graviton2 functions (`256 MB` API, `128 MB` Events/Expiry), ~4–5 MB runtime bundle | **\$0.00** (1M requests + 400,000 GB-sec Always Free) |
| **API Gateway HTTP API v2** | HTTP API (71% cheaper than REST API) + `25 req/s` / `50` burst throttle cap | **\$0.00** (1M calls/mo Free Tier; \$1.00/M after) |
| **Amazon DynamoDB** | 10 tables in `PAY_PER_REQUEST` mode with AWS-managed SSE encryption | **~\$0.00 – \$0.10** (zero idle charge; \$0.25/M reads, \$1.25/M writes) |
| **AWS KMS Key** | Disabled by default (`UseCustomerKmsKey=false`); uses AWS-managed SSE + HMAC secret | **\$0.00** *(saves \$1.00/mo fixed fee)* |
| **Amazon SES (OTP Emails)** | Transactional 6-digit email OTP (`noreply@...`) | **~\$0.00 – \$0.02** (\$0.10–\$0.16 per 1,000 emails) |
| **Amazon Polly + S3 Media** | `hi-IN` (`Aditi`) cached in S3 with 90-day lifecycle expiry | **\$0.00** (5M chars/mo Free Tier 12 mo) |
| **SNS + EventBridge + Logs + Budgets** | 15-min expiry sweep, reroute topic, **7-day log retention**, \$5 spend alert | **\$0.00** |
| **Total Estimated Spend** | | **\$0.00 – \$0.25 / month** (well inside **\$5** credit) |

## One-Command Deployment (Windows PowerShell)

No AWS SAM CLI installation is required — `deploy_aws.ps1` uses standard **AWS CLI** (`aws`) + Python + Node already installed:

```powershell
# Replace with your real email address so AWS verifies it for SES OTP emails and $5 budget alerts:
.\scripts\deploy_aws.ps1 -SesSenderEmail "your-email@gmail.com" -BudgetAlertEmail "your-email@gmail.com"
```

### Important Note for New AWS Accounts (SES Sandbox)
1. After running `deploy_aws.ps1`, check your inbox (`your-email@gmail.com`) and **click the AWS SES verification link**.
2. New AWS accounts start in **Amazon SES Sandbox**, which only allows sending emails to verified addresses:
   - Either verify any test volunteer/judge email in SES (`aws ses verify-email-identity --email-address teammate@gmail.com --region ap-south-1`), **or**
   - Pass `-LocalEmailSandboxPreview 1` during a hackathon demo so the UI displays a fallback local preview badge if an unverified recipient is blocked by SES Sandbox (change back to `0` once AWS SES Production Access is approved).

## Automated GitHub Actions CI/CD (`git push` -> Live AWS)

[`.github/workflows/ci-cd.yml`](../.github/workflows/ci-cd.yml) runs `pytest -v`, TypeScript typecheck (`npx tsc --noEmit`), and Next.js static export checks on pull requests and pushes, and automatically updates AWS (`kosa-prod` Lambda + CloudFormation + S3/CloudFront CDN + smoke check) on every push to `main` or `master` at **\$0.00/mo** CI cost.

1. In your GitHub repo open **Settings -> Secrets and variables -> Actions -> New repository secret**:
   - Add `AWS_ACCESS_KEY_ID` and `AWS_SECRET_ACCESS_KEY` for `kosa-deployer` *(or `AWS_ROLE_ARN` if using GitHub OIDC)*.
2. Optional **Repository Variables** (*Variables* tab): `AWS_REGION` (`ap-south-1`), `KOSA_STACK_NAME` (`kosa-prod`), `KOSA_SES_SENDER`, `KOSA_BUDGET_EMAIL`, `KOSA_EMAIL_SANDBOX_PREVIEW`.
3. `JwtSigningSecret` is resolved automatically from AWS SSM Parameter Store (`/kosa/kosa-prod/jwt-secret`, Standard Tier = \$0/mo) so active volunteer sessions and shelter gate PINs remain intact across every deployment.

## Clean Teardown (Stop All Usage Anytime)

To delete all AWS resources and empty S3 buckets cleanly:

```powershell
aws s3 rm s3://<FrontendBucketName> --recursive --region ap-south-1
aws s3 rm s3://<MediaBucketName> --recursive --region ap-south-1
aws cloudformation delete-stack --stack-name kosa-prod --region ap-south-1
```
