# Sefer Suite Home

A lightweight, offline-first Windows launcher for the three independent desktop applications:

- **ShiurPlayer** — audio library and shiur playback.
- **Ktav (כתב)** — Hebrew-first word processor.
- **Otzar Seforim (אוצר הספרים)** — PDF sefer reader and offline OCR.

Suite Home is an installable review candidate. It is a separate application and does not embed or rewrite the three existing apps.

## Current scope

- Home screen with three application cards.
- Application management screen.
- Detection through the Suite installation record, Windows uninstall registry and standard per-user / per-machine locations.
- Manual **Locate** flow for existing installations.
- Launch an application as a separate process.
- Open a supported Ktav document or PDF directly from Suite Home, passing the selected file safely to the existing app.
- Save application paths, appearance, and interface language locally.
- Light and dark appearance.
- English and Hebrew interface with right-to-left layout.
- Offline purchase/request/response activation for Suite-owned functionality; review builds explicitly remain unactivated with enforcement disabled. Existing component rights and app update channels are retained.
- Node built-in tests for app registration, Windows path validation, settings recovery, concurrent activation imports and protocol startup.
- A Windows packaged-app smoke test that verifies the real Electron window, preload bridge, three app cards, all five navigation views, and the registered sefer-suite://home protocol.

## Deliberate boundaries

- Windows x64 is the target for the first packaged release.
- App paths are stored in the Suite's own Electron user-data folder in suite-config.json.
- The Suite does not scan personal folders, import app databases, copy documents, or move user data.
- Each app keeps its existing runtime, user-data directory, and update mechanism.
- Device binding is collected only with activation consent; no mandatory account or cloud service is used. See [activation design](../licensing/DESIGN.md).
- Packaged Suite Home registers the sefer-suite protocol; all three development branches provide Home and sibling-application switching.
- The separate [combined installer](../installer/) packages pinned component builds, selectable installation and corresponding component source archives. Removing Home leaves the independent applications and their data intact.

## Develop

Requires Node.js 22 or later and npm.

```powershell
cd suite/home
npm install
npm test
npm start
```

For Windows x64 installer packaging:

```powershell
npm run dist:win
```

The installer is written to suite/home/release/. Test on a clean Windows account before distributing.

## First launch

1. Open **Applications**.
2. If an app is already detected, it will show as Connected.
3. Otherwise choose **Locate** and select the installed app's .exe file, not its setup program.
4. Use **Open** to launch it. The app runs independently of Suite Home.

Known standard locations are checked automatically:

- %LOCALAPPDATA%\Programs\ShiurPlayer\Shiur Player.exe
- %LOCALAPPDATA%\Programs\Ktav\Ktav.exe
- %LOCALAPPDATA%\Programs\Otzar Seforim\Otzar Seforim.exe

Installations in custom locations can be connected with **Locate**.

## App shortcuts

The installed launcher registers the Windows `sefer-suite` protocol. All three app branches provide visible Home and sibling-app shortcuts. A switch launches an app or brings its existing window forward; minimized windows restore, and maximized windows keep their state. Ktav focuses the last active editor. Direct switches keep Home hidden.

Integration work is tracked in [Ktav/Suite PR #5](https://github.com/dakulefsky/word/pull/5), [PDF PR #21](https://github.com/dakulefsky/PDF/pull/21) and [ShiurPlayer PR #4](https://github.com/dakulefsky/ShiurPlayer/pull/4). These branches have not been merged or released.

## Verification and remaining release work

The [Windows review run](https://github.com/dakulefsky/word/actions/runs/49253893762) passed 52 Home/installer/licensing tests, actual checkbox Back/Next navigation, component selection, installation, repair, running-window switching, independent startup after Home removal, and profile/source-file preservation. Packaged Home checks English/Hebrew, RTL geometry and theme switching. Separate component jobs test the existing app engines. Network-path validation includes dotted server names; no live NAS connection is required by the launcher.

The release still needs production signing, approved activation issuer/public keys and key custody, and physical-PC/manual installer acceptance. Review candidates remain explicitly unactivated with enforcement disabled. Coordinated update availability beyond the existing app-specific updaters is future work.
