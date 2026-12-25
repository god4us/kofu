$ErrorActionPreference = "SilentlyContinue"
$Ports = @(3000, 8080)

Write-Host "=== Menghentikan Server Lokal Kofu (Port 3000 & 8080) ===" -ForegroundColor Cyan
foreach ($Port in $Ports) {
    $Conns = Get-NetTCPConnection -LocalPort $Port -State Listen -ErrorAction SilentlyContinue
    if ($Conns) {
        $Pids = $Conns | Select-Object -ExpandProperty OwningProcess -Unique
        foreach ($PidToKill in $Pids) {
            if ($PidToKill -gt 0) {
                Stop-Process -Id $PidToKill -Force -ErrorAction SilentlyContinue
                Write-Host "Dihentikan PID $PidToKill pada port $Port" -ForegroundColor Yellow
            }
        }
    } else {
        Write-Host "Port $Port sudah bebas." -ForegroundColor Green
    }
}
