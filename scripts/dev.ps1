Write-Host "Checking Scraping Studio infrastructure..." -ForegroundColor Cyan

if (!(Test-Path ".env")) {
  Copy-Item ".env.example" ".env"
  Write-Host "Created .env from .env.example" -ForegroundColor Yellow
}

$mongoOpen = (New-Object System.Net.Sockets.TcpClient).ConnectAsync("127.0.0.1", 27017).Wait(500)
$redisOpen = (New-Object System.Net.Sockets.TcpClient).ConnectAsync("127.0.0.1", 6379).Wait(500)

Write-Host "MongoDB (27017): $(if ($mongoOpen) { 'READY' } else { 'OFFLINE' })"
Write-Host "Redis   (6379) : $(if ($redisOpen) { 'READY' } else { 'OFFLINE (run docker compose up -d redis)' })"

npm run dev
