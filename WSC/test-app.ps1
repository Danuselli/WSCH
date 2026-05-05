param([switch]$Wait = $false)

Write-Host "🔧 WSCH Electron App Test" -ForegroundColor Cyan
Write-Host "=========================" -ForegroundColor Cyan
Write-Host ""

# Set location
Set-Location "C:\Users\Danuselli\Documents\WSCH\WSC"

# Clean old log
if (Test-Path "wsch-debug.log") {
    Remove-Item "wsch-debug.log" -Force
    Write-Host "✓ Removed old log file" -ForegroundColor Green
}

# Build
Write-Host ""
Write-Host "📦 Building..." -ForegroundColor Yellow
npm run build
if ($LASTEXITCODE -ne 0) {
    Write-Host "✗ Build failed!" -ForegroundColor Red
    exit 1
}
Write-Host "✓ Build complete" -ForegroundColor Green

# Start app
Write-Host ""
Write-Host "🚀 Starting Electron app..." -ForegroundColor Yellow
$process = Start-Process -FilePath "npm" -ArgumentList "run electron" -WindowStyle Normal -PassThru

# Wait for log file or timeout
Write-Host "⏳ Waiting 8 seconds for app to start..." -ForegroundColor Yellow
Start-Sleep -Seconds 8

# Kill the process
$process | Stop-Process -Force -ErrorAction SilentlyContinue
Start-Sleep -Seconds 1

# Check log
Write-Host ""
if (Test-Path "wsch-debug.log") {
    Write-Host "✓ Log file created!" -ForegroundColor Green
    Write-Host ""
    Write-Host "=== DEBUG LOG ===" -ForegroundColor Cyan
    Get-Content "wsch-debug.log"
    Write-Host "=== END LOG ===" -ForegroundColor Cyan
} else {
    Write-Host "✗ Log file NOT created - app didn't start!" -ForegroundColor Red
    Write-Host ""
    Write-Host "This means app.whenReady() was never called." -ForegroundColor Yellow
}

if ($Wait) {
    Write-Host ""
    Read-Host "Press Enter to exit"
}
