# Ktav (כתב) — Architecture & Windows Build Guide

## Overview
**Ktav** is an independent, offline-first word processor for Hebrew and bilingual Torah writing adapted with explicit permission from Yair Daniel's `otzaria-word-plugin` (v1.3.6). All Otzaria SDK dependencies have been completely removed.

## Core Modules
- **Host & Storage Adapter (`src/services/hostAdapter.ts`)**: Single async contract routing automatically between:
  - **Windows Electron (`electron/main.cjs` + `electron/preload.cjs`)**: Hardened IPC (`contextIsolation: true`, `nodeIntegration: false`, `sandbox: true`, strict offline CSP), atomic `tmp → rename` local disk persistence in `%APPDATA%/Ktav/ktav-data/`, rolling backup snapshots (up to 40), crash-recovery journal (`recovery.json`), native Windows Open/Save/Print dialogs, multi-window support, and `.docx`/`.ktav` file associations.
  - **Browser Standalone Mode**: Offline **IndexedDB** database (`ktav_word_processor_db`) supporting large manuscripts with embedded images, rolling backups, crash-recovery snapshots, and drag-and-drop / file picker import & export.
- **DOCX Pipeline (`src/services/docxService.ts`)**: Offline OpenXML `.docx` serializer (JSZip deflate compression) and Mammoth.js importer with explicit `<w:bidi/>`, `<w:rtl/>`, `<w:rtlGutter/>`, mixed Hebrew/English run splitting, numbering definitions, RTL tables (`w:bidiVisual`), embedded images (`word/media/*`), page borders, and page breaks.
- **Torah Spell-Check (`src/services/spellService.ts`)**: Loads the bundled 1.5 MB `public/vendor/dictionary.js` (`window._torahDict`) with upstream single-letter prefix normalization (`ד/ו/ב/כ/ל/מ/ה/ש`), niqqud stripping, geresh/gershayim normalization, custom user dictionary persistence, and fast edit-distance-1 Hebrew suggestions.
- **UI Layer (`src/App.tsx`, `src/components/TopBar.tsx`, `src/components/SideDrawer.tsx`, `src/components/Dialogs.tsx`)**: Minimal distraction-free English interface with 6 full dropdown menus, compact formatting strip, collapsible extended toolbar, multi-document tabs, single active side drawer, light/dark themes (plus Classic White Paper vs Dark Paper toggle), and clean print CSS.

## In-app Windows updates

The installed Windows build checks GitHub Releases for updates, offers a manual
check under Tools → Check for Updates, verifies the installer against
`SHA256SUMS`, and saves the live workspace before restarting. Portable and
browser builds remain manually updated. See [UPDATING.md](UPDATING.md) for the
release-tag workflow, verification steps, and current code-signing limitation.

## Building the Windows Installer (.exe)

### Option A — Automated GitHub Actions (Recommended)
Push a version tag (e.g., `git tag v2.0.0 && git push origin v2.0.0`) or trigger `.github/workflows/build-windows.yml` manually on GitHub. It runs on `windows-latest`, executes the automated test suite, builds the Vite bundle, and outputs both the NSIS installer (`Ktav-Setup-2.0.0-x64.exe`) and a portable executable.

### Option B — Local Windows Machine
1. Install Node.js 22+ on Windows.
2. Run `npm install`.
3. Install Electron packaging tools:
   ```bash
   npm install --no-save electron electron-builder
   ```
4. Run `npm run test && npm run electron:build:win`.
5. The installer and portable executable are written to `release/`.
