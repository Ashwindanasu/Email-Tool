# Prints the current MailDesk phone link (the address changes every time the tunnel restarts).
$log = Join-Path $PSScriptRoot '..\backend\logs\tunnel.log'
if (-not (Test-Path $log)) { Write-Output 'Phone link is not running. Start it with tools\start-phone-link.vbs'; exit 1 }
$m = Select-String -Path $log -Pattern 'https://[a-z0-9-]+\.trycloudflare\.com' -AllMatches | Select-Object -Last 1
if ($m) { $url = $m.Matches[-1].Value; Write-Output $url; Set-Content -Path (Join-Path $PSScriptRoot '..\backend\logs\phone-link.txt') -Value $url -Encoding utf8 }
else { Write-Output 'Tunnel is starting... run this again in a few seconds.' }
