# Build Frontend Static Bundle for Shared Hosting (Hostinger LiteSpeed / Apache)
param(
  [string]$ApiUrl = "https://qaswafabrications.com",
  [string]$BridgeUrl = "http://127.0.0.1:47821"
)

$ErrorActionPreference = "Stop"
$frontendDir = "C:\Users\ibads\Desktop\qaswafabrication\frontend"
Set-Location $frontendDir

$env:VITE_API_URL = $ApiUrl
$env:VITE_BRIDGE_URL = $BridgeUrl

Write-Output "Building production bundle for Shared Hosting (API: $ApiUrl)..."
npm run build
if ($LASTEXITCODE -ne 0) { throw "Frontend Vite build failed." }

# Generate Apache/LiteSpeed .htaccess (UTF-8 without BOM + LF line endings)
$htaccess = @"
<IfModule mod_rewrite.c>
  RewriteEngine On
  RewriteBase /

  # Preserve Authorization header for PHP JWT verification on LiteSpeed / FastCGI
  RewriteCond %{HTTP:Authorization} .
  RewriteRule .* - [E=HTTP_AUTHORIZATION:%{HTTP:Authorization}]

  # Block direct web access to internal PHP library/route modules
  RewriteRule ^api/(lib|routes)/ - [F,L]

  # Route all /api/* requests to the Hostinger PHP 8.3 + SQLite WAL API
  RewriteRule ^api(/.*)?$ /api/index.php [L,QSA]

  # React SPA fallback for all other non-file routes
  RewriteRule ^index\.html$ - [L]
  RewriteCond %{REQUEST_FILENAME} !-f
  RewriteCond %{REQUEST_FILENAME} !-d
  RewriteRule . /index.html [L]
</IfModule>

<IfModule mod_headers.c>
  Header set X-Content-Type-Options "nosniff"
  Header set X-Frame-Options "SAMEORIGIN"
  Header set Referrer-Policy "strict-origin-when-cross-origin"
  <FilesMatch "^(index\.html|sw\.js|registerSW\.js|manifest\.webmanifest)$">
    Header set Cache-Control "no-cache, no-store, must-revalidate"
  </FilesMatch>
</IfModule>
"@ -replace "`r`n", "`n"

$utf8NoBom = New-Object System.Text.UTF8Encoding($false)
[System.IO.File]::WriteAllText((Join-Path $frontendDir "dist\.htaccess"), $htaccess, $utf8NoBom)
Write-Output "Ready! Production bundle generated in $frontendDir\dist\"
