# Ktav ↔ Otzaria integration

Ktav stays a standalone, offline-first Windows word processor. Otzaria integration is provided by the companion plugin in `otzaria-plugin/`, using the official Otzaria Plugin SDK (SDK 1.1).

## Current integration

- In Otzaria, select a passage and right-click **שלח לכתב**. Ktav inserts the passage and a source citation into the open document.
- The inserted source citation is clickable in Ktav and asks Windows to open the corresponding reference in Otzaria.
- The Ktav Bridge tab inside Otzaria can search the Otzaria library and open a selected book.

## Install and pair

1. Build Ktav from the latest successful **Build Windows Installer (Ktav)** workflow run.
2. Download the `Ktav-Setup-*.exe` (or portable build) and `Ktav-Bridge.otzplugin` artifacts.
3. Install/start Ktav. Choose **File → Otzaria Connection** and leave the dialog open.
4. Install `Ktav-Bridge.otzplugin` in Otzaria and open its **Ktav Bridge** tool tab.
5. Enter the six-digit one-time pairing code shown in Ktav. The plugin stores its paired token in Otzaria's private plugin storage.

Pairing is needed once per Ktav installation, unless the pairing is reset. If you reset it in Ktav, pair the plugin again.

## Security and privacy

- Ktav's bridge binds only to `127.0.0.1:43127`; it does not listen on the LAN.
- Pairing uses a one-time six-digit code to issue a random 256-bit bearer token. Ktav stores the token in its local application data; Otzaria stores its copy in private plugin storage.
- The only authenticated import route accepts a selected passage and limited source metadata. It does not expose document contents, workspace files, arbitrary file access, or a general-purpose command endpoint.
- The plugin requests `network.localhost`, not `network.access`. It does not contact the internet.
- The plugin requires Otzaria 0.9.98.1 or later for the distinct localhost permission.

## Implementation rule

Use the official Otzaria SDK methods and declared permissions. Do not access Otzaria's database files directly or assume private internal APIs. Keep Ktav's document engine and data storage independent so it remains usable when Otzaria is closed or not installed.
