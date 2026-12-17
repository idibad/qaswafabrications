# Build Frontend Static Bundle for Shared Hosting (cPanel / Apache)
param(
  [string]$ApiUrl = "https://api.qaswafabrications.com",
  [string]$BridgeUrl = "http://127.0.0.1:47821"
)

$ErrorActionPreference = "Stop"
$frontendDir = "C:\Users\ibads\Desktop\qaswafabrication\frontend"
Set-Location $frontendDir

$env:VITE_API_URL = $ApiUrl
$env:VITE_BRIDGE_URL = $BridgeUrl

Write-Output "Building production bundle for Shared Hosting (API: $ApiUrl)..."
npm run build

# Generate Apache .htaccess for SPA routing + gzip/caching on Shared Hosting
$htaccess = @"
<IfModule mod_rewrite.c>
  RewriteEngine On
  RewriteBase /
  RewriteRule ^index\.html$ - [L]
  RewriteCond %{REQUEST_FILENAME} !-f
  RewriteCond %{REQUEST_FILENAME} !-d
  RewriteRule . /index.html [L]
</IfModule>

<IfModule mod_headers.c>
  Header set X-Content-Type-Options "nosniff"
  Header set X-Frame-Options "SAMEORIGIN"
  Header set Referrer-Policy "strict-origin-when-cross-origin"
</IfModule>
"@

Set-Content -Path (Join-Path $frontendDir "dist\.htaccess") -Value $htaccess -Encoding UTF8
Write-Output "Ready! Upload contents of $frontendDir\dist\ to your Shared Hosting public_html/ folder."
