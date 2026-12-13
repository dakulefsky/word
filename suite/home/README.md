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
- Node built-in tests for app registration and path validation.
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

The packaged launcher registers the Windows sefer-suite://home protocol on first launch. Open Suite Home once after installation; Ktav, Otzar Seforim, and ShiurPlayer menu/header shortcuts can then open it. The PDF and ShiurPlayer shortcuts are in separate draft pull requests; the Ktav shortcut is in the Suite foundation branch.

## Next stages

1. Add a signed Suite manifest written by the combined installer.
2. Add validated file handoff and app-switcher commands.
3. Add coordinated bug-fix update status while delegating to existing app updaters.
4. Design and test the dealer / end-user machine-bound activation flow.
5. Build a combined installer with component selection, repair, and data-preserving uninstall.
