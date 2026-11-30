$ErrorActionPreference = 'Stop'
Write-Host 'OANDA DEMO API setup (the token is entered as a hidden secure prompt).' -ForegroundColor Cyan
$secure = Read-Host 'Paste your NEW OANDA DEMO API token' -AsSecureString
$ptr = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($secure)
try { $env:OANDA_TOKEN = [Runtime.InteropServices.Marshal]::PtrToStringBSTR($ptr) }
finally { [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($ptr) }
$env:OANDA_ACCOUNT_ID = Read-Host 'Enter your OANDA DEMO Account ID'
$env:OANDA_ENV = 'demo'
$env:PORT = '8787'
Write-Host 'Starting local app. Keep this PowerShell window open.' -ForegroundColor Green
node (Join-Path $PSScriptRoot 'server.js')
