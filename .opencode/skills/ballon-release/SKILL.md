---
name: Ballon Release
description: Build, test and publish the Ballon graffiti drawing app (web/ + Android WebView wrapper). Use when changing web/ or android/ sources, rebuilding Ballon-1.0.apk, running the Playwright smoke suite, or pushing the project to GitHub.
---

# Ballon — сборка, проверка и публикация

## Архитектура

- `web/` — исходник редактора (чистый HTML/CSS/JS + Canvas 2D, без библиотек). Открывается в браузере как `web/index.html`.
- `android/` — тонкая нативная обёртка на Java (`android.app.Activity` + `WebView`, без AndroidX). Веб-часть попадает в APK из `android/app/src/main/assets/` (копия `web/`).
- Мост JS → Java один: `window.AndroidBridge.saveImage(base64, filename)` → `MainActivity.Bridge.saveImage` пишет PNG в `MediaStore` (`Pictures/Ballon`, `IS_PENDING`), возвращает `"OK:..."` или `"ERR:..."`. В браузере сохранение идёт через `<a download>`.
- `window.onAndroidBack()` возвращает `true`, если было открыто окно (цвет/стена/текст/подтверждение) и JS его закрыл; иначе Java вызывает `finish()`.
- Результат сборки: `Ballon-1.0.apk` в корне.

## Важные грабли этой машины

- Путь проекта содержит кириллицу и пробелы, а имя пользователя — `&`. Gradle не может хешировать файлы по такому пути (`Failed to create MD5 hash for file content`) и падает на `mergeReleaseAssets`, если `assets.srcDirs` указывает на `../web`. Поэтому:
  - `web/` копируется в `android/app/src/main/assets/` скриптом `scripts/sync-web.ps1` (PowerShell, не Gradle);
  - `scripts/build-apk.ps1` монтирует `android/` на свободную букву диска через `subst` и запускает Gradle уже по короткому ASCII-пути.
- Windows PowerShell 5.1 читает `.ps1` без BOM как ANSI → все скрипты в `scripts/` держать **только с ASCII** (комментарии и вывод на английском).
- `.cmd`/`.bat`-шимлы из `npm`/`npx` ломаются из-за `&` в `%USERPROFILE%` → запускать `node.exe <путь к .mjs>` напрямую (например, `T:\node\node-v22.11.0-win-x64\node.exe`).
- `JAVA_HOME`/`ANDROID_HOME` не должны указывать в `C:\Users\O&I\...` (batch-скрипты JDK/SDK ломаются на `&`). Использовать `T:\...`.

## Локальный тулчейн (вне проекта)

`T:\` = `%TEMP%\opencode\toolchain` (subst; если пропал — `subst T: "%TEMP%\opencode\toolchain"`).

- JDK 17: `T:\jdk\jdk-17.0.21.1+2`
- Android SDK: `T:\sdk` (`platform-tools`, `platforms;android-34`, `build-tools;34.0.0`), `T:\sdk\build-tools\34.0.0\apksigner.bat`, `aapt2.exe`
- Gradle 8.7: `T:\gradle\gradle-8.7\bin\gradle.bat`, кеш: `GRADLE_USER_HOME=T:\gradle-home`
- git: `T:\tools\git\cmd\git.exe`, GitHub CLI: `T:\tools\gh\bin\gh.exe`
- Node 22: `T:\node\node-v22.11.0-win-x64\node.exe`; `playwright-core` установлен в `T:\test\node_modules`
- Edge: `C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe`

## Пересборка APK

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File scripts\build-apk.ps1 `
  -JavaHome 'T:\jdk\jdk-17.0.21.1+2' -AndroidHome 'T:\sdk' `
  -GradleExe 'T:\gradle\gradle-8.7\bin\gradle.bat' -GradleUserHome 'T:\gradle-home'
```

Скрипт сам делает `sync-web.ps1` → `assembleRelease` → копирует APK в `Ballon-1.0.apk`. Первый запуск дольше (скачивание AGP), последующие ~40–100 с.

После сборки обязательно проверить:

```powershell
$env:JAVA_HOME='T:\jdk\jdk-17.0.21.1+2'
T:\sdk\build-tools\34.0.0\apksigner.bat verify --print-certs Ballon-1.0.apk
T:\sdk\build-tools\34.0.0\aapt2.exe dump badging Ballon-1.0.apk   # package, sdkVersion 29, targetSdk 34, нет uses-permission
```

Подпись: `android/keystore/ballon-release.jks` (alias `ballon`, пароли `ballon2026`), схема v2, DN `CN=Ballon, O=Ballon, C=RU`.

## Веб-тесты

```powershell
$node = 'T:\node\node-v22.11.0-win-x64\node.exe'
$env:NODE_PATH = 'T:\test\node_modules'
$env:BROWSER_PATH = 'C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe'
& $node tests\functional.js        # 79 проверок; ждём "RESULT: 79 passed, 0 failed"
```

Скриншоты кладутся в `%TEMP%\ballon-shots`. Тест гоняет рисование мышью (спрей, маркер, неон, ластик, текст), пикер цвета, стены, undo/redo, очистку, скачивание PNG и заглушку `AndroidBridge`, кнопку «Назад», вёрстку на 320/360/390/412 px.

## Публикация на GitHub

- Репозиторий: `gh repo create <owner>/ballon --public --source=. --remote=origin --push` (или `--private`).
- git/gh на этой машине не в PATH — вызывать по полным путям из `T:\tools\...`.
- `.gitignore` исключает `android/app/build`, `android/.gradle`, `android/build`. APK и keystore остаются в репозитории намеренно.
- После пуша проверить `gh repo view --web` или `git ls-remote origin`.
