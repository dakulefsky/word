# Ktav Bridge for Otzaria

This is a companion Otzaria plugin for the standalone Ktav desktop word processor.

## What it does

- Adds **שלח לכתב** to the Otzaria reader's text-selection context menu.
- Sends selected text and its book/reference details to the open Ktav document.
- Lets you search Otzaria's library and open a book from the plugin tab.
- Uses the official Otzaria Plugin SDK 1.1 and a loopback-only Ktav bridge. It does not use internet access.

## Pairing

1. Start Ktav and open **File → Otzaria Connection**.
2. Keep the pairing window open and copy the six-digit code.
3. Install this folder as an Otzaria plugin (package the folder as `.otzplugin` if installing from a file).
4. Open the Ktav Bridge tool in Otzaria and enter the code once.
5. Select text in an Otzaria book and choose **שלח לכתב** from the right-click menu.

The pairing code is one-time. Otzaria stores the resulting token in its private plugin storage; Ktav stores the matching token locally. The Ktav endpoint binds only to `127.0.0.1`, accepts a narrow selection-import payload, and does not expose document contents or a general file API.

## SDK and permissions

The plugin uses only the official host APIs: `reader.addContextMenuItem`, `library.findBooks`, `reader.openBook`, `network.fetchStream`, and `storage.get/set/remove`. It requests `network.localhost` (not internet access), `reader.context_menu`, `reader.open`, and `library.books.read`.

The plugin requires Otzaria 0.9.98.1 or later for the separate localhost permission.

## Offline behavior

All communication between Otzaria and Ktav is local to the same computer. No cloud service, external API, telemetry, or network dependency is involved.
