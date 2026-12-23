@echo off
setlocal
chcp 65001 >nul
cd /d "%~dp0"
set "ALINIR_NODE=node.exe"
where node.exe >nul 2>nul
if errorlevel 1 (
  for /f "delims=" %%I in ('powershell.exe -NoProfile -Command "Get-AppxPackage -Name '*CodexPrimaryRuntime*' | ForEach-Object { Join-Path $_.InstallLocation 'dependencies\node\bin\node.exe' }"') do set "ALINIR_NODE=%%I"
)
"%ALINIR_NODE%" scripts\admin.mjs --preview --open
pause
