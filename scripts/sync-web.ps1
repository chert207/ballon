# Syncs the shared web app (web/) into the Android project assets.
# Run before building the APK if anything in web/ changed:
#   powershell -ExecutionPolicy Bypass -File scripts\sync-web.ps1
# (ASCII-only on purpose: Windows PowerShell 5.1 reads BOM-less .ps1 as ANSI.)

$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
$src = Join-Path $root 'web'
$dst = Join-Path $root 'android\app\src\main\assets'

if (-not (Test-Path $src)) { throw "web folder not found: $src" }
if (Test-Path $dst) { Remove-Item -Recurse -Force $dst }
New-Item -ItemType Directory -Force -Path $dst | Out-Null
Copy-Item -Recurse -Path (Join-Path $src '*') -Destination $dst

$files = Get-ChildItem -Recurse -File $dst
$bytes = ($files | Measure-Object Length -Sum).Sum
Write-Host ("Synced {0} files ({1:N0} bytes) -> {2}" -f $files.Count, $bytes, $dst)
