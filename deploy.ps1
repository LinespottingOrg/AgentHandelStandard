# Deploy the docs site as a Worker with static assets.
# Pages on this account is at the project limit (8000027), so this is not a Pages project.
# Auth comes from the environment: CLOUDFLARE_API_KEY + CLOUDFLARE_EMAIL,
# or CLOUDFLARE_API_TOKEN. This script does not store a key.
$ErrorActionPreference = "Stop"
Set-Location $PSScriptRoot
$env:CLOUDFLARE_ACCOUNT_ID = "dfb283fd1d2c9792a94419d68eeb1cc3"
npx wrangler@latest deploy
