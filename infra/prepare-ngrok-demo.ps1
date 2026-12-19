# Run in Windows PowerShell from the cloned demo/ngrok branch.
$ErrorActionPreference = 'Stop'
Set-Location (Join-Path $PSScriptRoot '..')

if ((Test-Path '.env.demo') -or (Test-Path '.env.ngrok-policy.json')) {
    throw 'Demo configuration already exists; do not regenerate credentials for an existing demo database.'
}

$domain = ((Read-Host 'Enter your assigned ngrok domain (from the ngrok dashboard)').Trim() -replace '^https://', '').TrimEnd('/')
if ($domain -notmatch '^(?:[A-Za-z0-9-]+\.)+[A-Za-z]{2,}$') {
    throw 'Enter only the actual HTTPS domain, without a path, such as the one found in your ngrok dashboard.'
}
$emails = @((Read-Host 'Enter your Google account email and optional reviewer emails, separated by commas').Split(',') | ForEach-Object { $_.Trim().ToLowerInvariant() } | Where-Object { $_ } | Select-Object -Unique)
if ($emails.Count -lt 1 -or $emails.Count -gt 3) {
    throw 'Enter one to three unique email addresses (ngrok free plan identity limit).'
}
foreach ($email in $emails) {
    if ($email -notmatch '^[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}$') {
        throw 'Each entry must be a valid email address.'
    }
}
function New-Hex([int]$Bytes = 32) {
    $buffer = New-Object byte[] $Bytes
    $rng = [System.Security.Cryptography.RandomNumberGenerator]::Create()
    try { $rng.GetBytes($buffer) } finally { $rng.Dispose() }
    return ([BitConverter]::ToString($buffer)).Replace('-', '').ToLowerInvariant()
}
$otp = Get-Random -Minimum 100000 -Maximum 1000000
$settings = @(
    "POSTGRES_PASSWORD=$(New-Hex)"
    "DEMO_PASSWORD=$(New-Hex 16)"
    "DEMO_OTP=$otp"
    "WEBHOOK_SECRET=$(New-Hex)"
    "INTERNAL_KEY=$(New-Hex)"
    "WEB_ORIGINS=http://localhost:8096,http://127.0.0.1:8096,https://$domain"
    "FINCORE_NGROK_DOMAIN=$domain"
    "NEXT_PUBLIC_API_URL=/api/v1"
    "AI_ENABLED=true"
    "SEED_DEMO=true"
    "SIMULATOR_ENABLED=true"
    "ALLOW_REGISTRATION=false"
    "MODEL_URL="
    "MODEL_NAME="
    "MODEL_KEY="
)
$allowed = ($emails | ForEach-Object { "'$_'" }) -join ', '
$policy = @{
    on_http_request = @(
        @{ actions = @(@{ type = 'oauth'; config = @{ provider = 'google' } }) }
        @{
            expressions = @("!(actions.ngrok.oauth.identity.email in [$allowed])")
            actions = @(@{ type = 'deny'; config = @{ status_code = 403 } })
        }
    )
}
$settings | Set-Content -LiteralPath '.env.demo' -Encoding Ascii
$policy | ConvertTo-Json -Depth 10 | Set-Content -LiteralPath '.env.ngrok-policy.json' -Encoding Ascii
Write-Host 'Created demo configuration and email allowlist. Both files are gitignored.'
Write-Host 'Do not paste their contents or your sandbox credentials into chat or GitHub.'
Write-Host 'Start the separate local stack using the command in docs/NGROK-DEMO.md. Do not expose the tunnel until the local checks pass.'
