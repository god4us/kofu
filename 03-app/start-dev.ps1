param(
    [switch]$Seed
)

$ErrorActionPreference = "Stop"
$RootDir = Split-Path -Parent $MyInvocation.MyCommand.Path
$BackendDir = Join-Path $RootDir "backend"
$FrontendDir = Join-Path $RootDir "frontend"

Write-Host "=== Kofu (PRJ-02) Local Dev Launcher ===" -ForegroundColor Cyan

# 1. Jalankan migrasi DB (+ seed bila -Seed diberikan)
Push-Location $BackendDir
try {
    Write-Host "[1/4] Menjalankan migrasi database..." -ForegroundColor Yellow
    go run ./cmd/migrate up
    if ($Seed) {
        Write-Host "[1b/4] Menjalankan seed database..." -ForegroundColor Yellow
        go run ./cmd/seed
    }
} finally {
    Pop-Location
}

# 2. Jalankan Go Backend API (:8080) di jendela baru
Write-Host "[2/4] Menjalankan Go API di http://localhost:8080 ..." -ForegroundColor Yellow
Start-Process powershell -ArgumentList "-NoExit", "-Command", "Set-Location '$BackendDir'; go run ./cmd/api" -WindowStyle Normal | Out-Null

# 3. Jalankan Next.js Frontend (:3000) di jendela baru
Write-Host "[3/4] Menjalankan Next.js Frontend di http://localhost:3000 ..." -ForegroundColor Yellow
Start-Process powershell -ArgumentList "-NoExit", "-Command", "Set-Location '$FrontendDir'; npm run dev" -WindowStyle Normal | Out-Null

# 4. Tunggu /healthz 200 (maks 30 detik)
Write-Host "[4/4] Menunggu kesiapan Go API (/healthz)..." -ForegroundColor Yellow
$Ready = $false
for ($i = 0; $i -lt 30; $i++) {
    try {
        $resp = Invoke-WebRequest -Uri "http://127.0.0.1:8080/healthz" -UseBasicParsing -TimeoutSec 2
        if ($resp.StatusCode -eq 200) {
            $Ready = $true
            break
        }
    } catch {
        Start-Sleep -Seconds 1
    }
}

Write-Host ""
if ($Ready) {
    Write-Host "Backend API siap!" -ForegroundColor Green
} else {
    Write-Host "Backend API belum merespons dalam 30 detik. Cek jendela log backend." -ForegroundColor Red
}

Write-Host ""
Write-Host "URL Lokal:" -ForegroundColor Cyan
Write-Host "  Storefront : http://localhost:3000"
Write-Host "  Admin      : http://localhost:3000/admin"
Write-Host "  API Health : http://localhost:8080/healthz"
Write-Host "  API Ready  : http://localhost:8080/readyz"
Write-Host ""
Write-Host "Akun Demo Seed (Password: Kofu1234 | OTP Mock: 123456):" -ForegroundColor Cyan
Write-Host "  MEMBER_VIP : bunda_rina"
Write-Host "  MEMBER     : ibu_sari"
Write-Host "  ADMIN      : admin_kofu"
Write-Host ""
Write-Host "Gunakan .\stop-dev.ps1 untuk menghentikan port 3000 & 8080." -ForegroundColor DarkGray
