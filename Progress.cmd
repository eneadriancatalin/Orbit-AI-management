@echo off
rem Opens the ORBIT live progress dashboard in Windows Terminal (falls back to PowerShell).
where wt >nul 2>nul
if %errorlevel%==0 (
  start "" wt.exe --size 130,58 --title ORBIT-Progress powershell.exe -NoLogo -NoProfile -ExecutionPolicy Bypass -File "%~dp0scripts\progress-dashboard.ps1"
) else (
  start "ORBIT Progress" powershell.exe -NoLogo -NoProfile -ExecutionPolicy Bypass -File "%~dp0scripts\progress-dashboard.ps1"
)
