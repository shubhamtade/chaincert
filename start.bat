@echo off
REM ChainCert launcher. Pass -Mock to use the simulated chain, -Reseed to reset demo data.
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0start.ps1" %*
