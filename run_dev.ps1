# TorqCMMS local development launcher (PowerShell)
$root = Split-Path -Parent $MyInvocation.MyCommand.Path
$python = Join-Path $root "venv\Scripts\python.exe"

Write-Host "Starting Django REST API on http://127.0.0.1:8000 ..." -ForegroundColor Cyan
Start-Process powershell -ArgumentList "-NoExit", "-Command", "Set-Location '$root\backend'; & '$python' manage.py runserver 127.0.0.1:8000"

Write-Host "Starting React Vite dev server on http://localhost:5173 ..." -ForegroundColor Amber
Start-Process powershell -ArgumentList "-NoExit", "-Command", "Set-Location '$root\frontend'; npm run dev"
