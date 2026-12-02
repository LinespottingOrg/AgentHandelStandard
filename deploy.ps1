# Deploy zite_deployment to Cloudflare Pages project sacp-linespotting.
# Auth comes from the environment: CLOUDFLARE_API_KEY + CLOUDFLARE_EMAIL,
# or CLOUDFLARE_API_TOKEN. This script does not store a key.
$ErrorActionPreference = "Stop"
Set-Location $PSScriptRoot
$env:CLOUDFLARE_ACCOUNT_ID = "dfb283fd1d2c9792a94419d68eeb1cc3"
npx wrangler@latest pages deploy ".\zite_deployment" --project-name=sacp-linespotting --branch=main --commit-dirty=true
npx wrangler@latest pages domain add sacp.linespotting.com --project-name=sacp-linespotting
