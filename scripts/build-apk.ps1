# Builds the release APK from source and copies it to the project root
# as Ballon-1.0.apk. ASCII-only on purpose (Windows PowerShell 5.1 reads
# BOM-less .ps1 files as ANSI).
#
# Requirements:
#   - JDK 17            (-JavaHome      or JAVA_HOME)
#   - Android SDK 34    (-AndroidHome   or ANDROID_HOME), with:
#         platform-tools, platforms;android-34, build-tools;34.0.0
#   - Gradle 8.7        (-GradleExe, path to gradle.bat or gradle on PATH)
#
# Example:
#   powershell -ExecutionPolicy Bypass -File scripts\build-apk.ps1 `
#       -JavaHome 'C:\jdk\jdk-17' -AndroidHome 'C:\android-sdk' `
#       -GradleExe 'C:\gradle\gradle-8.7\bin\gradle.bat' `
#       -GradleUserHome 'C:\gradle-home'
param(
    [string]$JavaHome = $env:JAVA_HOME,
    [string]$AndroidHome = $env:ANDROID_HOME,
    [string]$GradleExe = 'gradle.bat',
    [string]$GradleUserHome = $env:GRADLE_USER_HOME
)

$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
$androidDir = Join-Path $root 'android'

if (-not $JavaHome) { throw 'JavaHome is not set (pass -JavaHome or set JAVA_HOME).' }
if (-not $AndroidHome) { throw 'AndroidHome is not set (pass -AndroidHome or set ANDROID_HOME).' }

# 1. Copy web/ into android/app/src/main/assets
& (Join-Path $PSScriptRoot 'sync-web.ps1')

# 2. Gradle on Windows chokes on non-ASCII paths (and '&' breaks its batch
#    launcher), so map android/ to a free drive letter for the build.
$drive = $null
foreach ($letter in [char[]]'BDEFGHIJKLMNOPQRSTUVWXYZ') {
    if (-not (Test-Path ($letter + ':\'))) { $drive = [string]$letter; break }
}
if (-not $drive) { throw 'No free drive letter for subst.' }
$mapped = $drive + ':\'
& subst ($drive + ':') $androidDir
if ($LASTEXITCODE -ne 0) { throw 'subst failed.' }

try {
    $env:JAVA_HOME = $JavaHome
    $env:ANDROID_HOME = $AndroidHome
    $env:ANDROID_SDK_ROOT = $AndroidHome
    if ($GradleUserHome) { $env:GRADLE_USER_HOME = $GradleUserHome }

    & $GradleExe -p $mapped assembleRelease --console=plain --no-daemon
    if ($LASTEXITCODE -ne 0) { throw "Gradle failed with exit code $LASTEXITCODE" }
} finally {
    & subst ($drive + ':') /D | Out-Null
}

# 3. Publish the APK to the project root
$apk = Join-Path $androidDir 'app\build\outputs\apk\release\app-release.apk'
$out = Join-Path $root 'Ballon-1.0.apk'
Copy-Item $apk $out -Force
Write-Host ("APK: {0} ({1:N0} bytes)" -f $out, (Get-Item $out).Length)
