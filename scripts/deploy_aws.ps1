<#
.SYNOPSIS
    Deploys Kosa (Backend Serverless + Frontend Static S3/CloudFront) onto AWS for under $5.
.EXAMPLE
    .\scripts\deploy_aws.ps1 -Profile "kosa" -BudgetAlertEmail "you@example.com" -SesSenderEmail "you@example.com"
#>
param(
    [string]$StackName = "kosa-prod",
    [string]$Region = "ap-south-1",
    [string]$Profile = "",
    [string]$SesSenderEmail = "noreply@kosa.org.in",
    [string]$BudgetAlertEmail = "",
    [string]$AllowedOrigin = "",
    [string]$CustomDomainName = "",
    [string]$AcmCertificateArn = "",
    [ValidateSet("0", "1")]
    [string]$LocalEmailSandboxPreview = "0",
    [switch]$RotateJwtSecret
)

$ErrorActionPreference = "Stop"
$PrevAwsProfile = $env:AWS_PROFILE
if ($Profile) { $env:AWS_PROFILE = $Profile }
try {
$ScriptDir = Split-Path -Parent $MyInvocation.MyCommand.Path
$RepoRoot = Split-Path -Parent $ScriptDir
$BackendDir = Join-Path $RepoRoot "backend"
$FrontendDir = Join-Path $RepoRoot "frontend"

Write-Host "=== Kosa (<$5 Budget) AWS Deployment ($Region) ===" -ForegroundColor Cyan

# 1. Verify AWS identity
$IdentityJson = aws sts get-caller-identity --output json | ConvertFrom-Json
$AccountId = $IdentityJson.Account
Write-Host "AWS Account: $AccountId ($($IdentityJson.Arn))" -ForegroundColor Green

# 2. Ensure private S3 artifact bucket (auto-expires build zips after 7 days -> $0 storage)
$ArtifactBucket = "kosa-cfn-artifacts-$AccountId-$Region"
$BucketExists = $true
try {
    aws s3api head-bucket --bucket $ArtifactBucket --region $Region 2>$null | Out-Null
    if ($LASTEXITCODE -ne 0) { $BucketExists = $false }
} catch {
    $BucketExists = $false
}

if (-not $BucketExists) {
    Write-Host "Creating deployment artifact bucket: s3://$ArtifactBucket"
    if ($Region -eq "us-east-1") {
        aws s3api create-bucket --bucket $ArtifactBucket --region $Region | Out-Null
    } else {
        aws s3api create-bucket --bucket $ArtifactBucket --region $Region --create-bucket-configuration LocationConstraint=$Region | Out-Null
    }
    aws s3api put-public-access-block --bucket $ArtifactBucket --public-access-block-configuration "BlockPublicAcls=true,IgnorePublicAcls=true,BlockPublicPolicy=true,RestrictPublicBuckets=true" | Out-Null
    $LifecycleJson = '{"Rules":[{"ID":"ExpireArtifacts7Days","Status":"Enabled","Filter":{"Prefix":""},"Expiration":{"Days":7}}]}'
    $LifecycleFile = [System.IO.Path]::GetTempFileName()
    Set-Content -Path $LifecycleFile -Value $LifecycleJson -Encoding Ascii
    aws s3api put-bucket-lifecycle-configuration --bucket $ArtifactBucket --lifecycle-configuration "file://$LifecycleFile" | Out-Null
    Remove-Item $LifecycleFile -ErrorAction SilentlyContinue
}

# 3. Build tiny Linux ARM64 Lambda bundle (~4-5 MB zipped, zero dev dependencies)
$VenvPython = Join-Path $BackendDir ".venv\Scripts\python.exe"
$PythonExe = if (Test-Path $VenvPython) { $VenvPython } else { "python" }
Write-Host "Building AWS Lambda ARM64 production bundle..."
Push-Location $BackendDir
& $PythonExe build_lambda.py
if ($LASTEXITCODE -ne 0) { Pop-Location; throw "Lambda bundle build failed" }

# 4. Generate or reuse persistent JWT secret (backed up in AWS SSM Standard tier $0/mo + local backend/data/)
$DataDir = Join-Path $BackendDir "data"
New-Item -ItemType Directory -Force -Path $DataDir | Out-Null
$JwtSecretFile = Join-Path $DataDir ".aws_jwt_secret"
$SsmParam = "/kosa/$StackName/jwt-secret"
if (-not $RotateJwtSecret -and (Test-Path $JwtSecretFile)) {
    $JwtSecret = (Get-Content -Path $JwtSecretFile -Raw).Trim()
} elseif (-not $RotateJwtSecret) {
    try {
        $FromSsm = aws ssm get-parameter --name $SsmParam --with-decryption --region $Region --query "Parameter.Value" --output text 2>$null
        if ($LASTEXITCODE -eq 0 -and $FromSsm) {
            $JwtSecret = $FromSsm.Trim()
            Set-Content -Path $JwtSecretFile -Value $JwtSecret -NoNewline -Encoding Ascii
        }
    } catch {}
}
if ($RotateJwtSecret -or -not $JwtSecret) {
    $Bytes = New-Object byte[] 32
    [System.Security.Cryptography.RandomNumberGenerator]::Create().GetBytes($Bytes)
    $JwtSecret = ($Bytes | ForEach-Object { $_.ToString("x2") }) -join ""
    Set-Content -Path $JwtSecretFile -Value $JwtSecret -NoNewline -Encoding Ascii
}
try { aws ssm put-parameter --name $SsmParam --type "SecureString" --value $JwtSecret --overwrite --region $Region 2>$null | Out-Null } catch {}

# 5. Verify SES sender identity if it contains '@' (non-blocking)
if ($SesSenderEmail -match "@") {
    Write-Host "Registering SES sender identity ($SesSenderEmail) in $Region..."
    try { aws ses verify-email-identity --email-address $SesSenderEmail --region $Region 2>$null | Out-Null } catch {}
}

# 6. Package & Deploy CloudFormation SAM stack
$PackagedTemplate = Join-Path $BackendDir ".aws-build\packaged.yaml"
aws cloudformation package `
    --template-file (Join-Path $BackendDir ".aws-build\template.yaml") `
    --s3-bucket $ArtifactBucket `
    --output-template-file $PackagedTemplate `
    --region $Region | Out-Null
if ($LASTEXITCODE -ne 0) { Pop-Location; throw "cloudformation package failed" }

Write-Host "Deploying CloudFormation stack '$StackName'..."
try {
    $ExistingStatus = aws cloudformation describe-stacks --stack-name $StackName --region $Region --query "Stacks[0].StackStatus" --output text 2>$null
    if ($LASTEXITCODE -eq 0 -and $ExistingStatus -eq "ROLLBACK_COMPLETE") {
        Write-Host "Cleaning up previous ROLLBACK_COMPLETE stack before fresh deploy..." -ForegroundColor Yellow
        aws cloudformation delete-stack --stack-name $StackName --region $Region
        aws cloudformation wait stack-delete-complete --stack-name $StackName --region $Region
    }
} catch {}

$ParamOverrides = @(
    "SesSenderEmail=$SesSenderEmail",
    "JwtSigningSecret=$JwtSecret",
    "UseCustomerKmsKey=false",
    "LocalEmailSandboxPreview=$LocalEmailSandboxPreview"
)
if ($AllowedOrigin) { $ParamOverrides += "AllowedOrigin=$AllowedOrigin" }
if ($BudgetAlertEmail) { $ParamOverrides += "BudgetAlertEmail=$BudgetAlertEmail" }
if ($CustomDomainName -and $AcmCertificateArn) {
    $ParamOverrides += "CustomDomainName=$CustomDomainName"
    $ParamOverrides += "AcmCertificateArn=$AcmCertificateArn"
}

aws cloudformation deploy `
    --template-file $PackagedTemplate `
    --stack-name $StackName `
    --region $Region `
    --capabilities CAPABILITY_IAM CAPABILITY_AUTO_EXPAND `
    --no-fail-on-empty-changeset `
    --parameter-overrides $ParamOverrides
if ($LASTEXITCODE -ne 0) { Pop-Location; throw "cloudformation deploy failed" }
Pop-Location

# 7. Read deployed endpoints & S3 bucket
$OutputsRaw = aws cloudformation describe-stacks --stack-name $StackName --region $Region --query "Stacks[0].Outputs" --output json | ConvertFrom-Json
$Outputs = @{}
foreach ($o in $OutputsRaw) { $Outputs[$o.OutputKey] = $o.OutputValue }

$ApiUrl = $Outputs["ApiUrl"]
$FrontendBucket = $Outputs["FrontendBucketName"]
$DistId = $Outputs["CloudFrontDistributionId"]
$FrontendUrl = $Outputs["FrontendUrl"]

# 8. Build Next.js static export pointing directly to deployed HTTP API
Write-Host "Building static Next.js frontend with NEXT_PUBLIC_API_URL=$ApiUrl ..."
Push-Location $FrontendDir
$env:NEXT_OUTPUT_EXPORT = "1"
$env:NEXT_PUBLIC_API_URL = $ApiUrl
npm run build
$BuildExit = $LASTEXITCODE
Remove-Item Env:NEXT_OUTPUT_EXPORT -ErrorAction SilentlyContinue
Remove-Item Env:NEXT_PUBLIC_API_URL -ErrorAction SilentlyContinue
if ($BuildExit -ne 0) { Pop-Location; throw "Frontend static export build failed" }

# 9. Upload static bundle to private S3 bucket & invalidate CloudFront cache
Write-Host "Syncing static bundle to s3://$FrontendBucket ..."
aws s3 sync (Join-Path $FrontendDir "out\_next\static") "s3://$FrontendBucket/_next/static" --delete --cache-control "public,max-age=31536000,immutable" --region $Region
if ($LASTEXITCODE -ne 0) { Pop-Location; throw "S3 static assets sync failed" }
aws s3 sync (Join-Path $FrontendDir "out") "s3://$FrontendBucket" --delete --exclude "_next/static/*" --cache-control "public,max-age=0,must-revalidate" --region $Region
if ($LASTEXITCODE -ne 0) { Pop-Location; throw "S3 HTML sync failed" }
aws cloudfront create-invalidation --distribution-id $DistId --paths "/*" | Out-Null
if ($LASTEXITCODE -ne 0) { Pop-Location; throw "CloudFront invalidation failed" }
Pop-Location

Write-Host "`n=== Kosa Deployed Successfully! ===" -ForegroundColor Green
Write-Host "Frontend URL (HTTPS): $FrontendUrl" -ForegroundColor Cyan
Write-Host "Backend API URL:      $ApiUrl" -ForegroundColor Cyan
if ($BudgetAlertEmail) {
    Write-Host "Budget Guardrail:     Alerts enabled at `$2.50 / `$4.00 / `$4.75 -> $BudgetAlertEmail" -ForegroundColor Yellow
}
Write-Host "Reminder: Click the verification link sent by AWS SES to '$SesSenderEmail' before sending OTP emails." -ForegroundColor Yellow
} finally {
    if ($PrevAwsProfile) {
        $env:AWS_PROFILE = $PrevAwsProfile
    } else {
        Remove-Item Env:AWS_PROFILE -ErrorAction SilentlyContinue
    }
}
