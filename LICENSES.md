# Third-Party Licenses & Distribution Audit — Ktav (כתב)

Ktav is an offline-first Windows word processor. Its distribution now includes selected **GNU AGPLv3 components**—Klei Kodesh's Kitvei Hakodesh library and Hspell 1.4—alongside Ktav's own code. Their license texts and corresponding source archives are included in the installer and published with releases. Any redistribution must preserve those notices and comply with the applicable licenses.

---

## 1. Upstream Attribution

- **Project**: `YairDaniel11/otzaria-word-plugin` (v1.3.6)
- **Author**: Yair Daniel
- **Status**: Adapted and separated into the standalone **Ktav (כתב)** application with explicit permission from the original author. All Otzaria SDK hooks and plugin manifests have been removed.

---

## 2. Klei Kodesh Integration — AGPLv3 + Additional Attribution Term

The owner explicitly authorized incorporating Klei Kodesh components into this personal Ktav project. The upstream license is preserved in [licenses/KleiKodesh-LICENSE.txt](licenses/KleiKodesh-LICENSE.txt).

- Upstream project: [Klei Kodesh](https://kleikodesh.github.io/)
- Copyright: KleiKodesh, 2025
- License: GNU AGPL version 3, with an additional Section 7(b) attribution term.
- Required visible attribution: **"Based on Klei Kodesh — https://kleikodesh.github.io/"**. This is present in Ktav's About dialog.
- Ktav packages the upstream Kitvei Hakodesh Vue frontend and native .NET service as separate resources; the Ktav-native paragraph/spacing/column commands are implemented against Ktav's own editor model rather than embedding the Word/VSTO task pane.
- The complete pinned Klei Kodesh source tree, including checked-out submodules and Ktav's integration patches (`scripts/patch-klei-kodesh.mjs`, including the selection-search bridge and the removal of a release gate that requires private HebrewBooks mirror credentials), is archived as `KleiKodesh-Source.zip` and included in the installer under `resources/licenses` and alongside Windows release assets.
- Preserve all copyright/license notices and satisfy AGPL source-code and legal-notice obligations whenever a covered version is conveyed. The installer includes the license and corresponding source archive; release downloads publish them separately as well.

The exact required attribution is visible in Ktav's About dialog.

---

## 3. Copyleft / Restricted Resources (License Audit)

| Resource | License | Decision | Rationale |
| --- | --- | --- | --- |
| **Hspell 1.4** (`hspell`, generated Hunspell `he.aff` / `he.dic`) | **GNU AGPLv3** | **Authorized; bundled in installer** | The owner explicitly authorized AGPL incorporation. Both the engine and generated dictionary/affix files are AGPL-covered. Ktav bundles Hspell as a separate optional niqqud-less modern-Hebrew layer; it does not replace Ktav's Torah dictionary or Aramaic lexicon. The generated dictionary and matching source archive are included in the installer and release assets. Upstream source is pinned to [deepin-community/hspell@7da8a5867fb1c7e9f06a76986981d110eb5dcf70](https://github.com/deepin-community/hspell/tree/7da8a5867fb1c7e9f06a76986981d110eb5dcf70); build output is produced by the upstream `make hunspell` target. The corresponding source archive is published alongside Windows release assets. Preserve `licenses/Hspell-LICENSE.txt` and `licenses/Hspell-COPYING.txt`. |
| **Comprehensive Aramaic Lexicon (CAL)** | Academic / restricted redistribution | **Excluded** | CAL lexical databases prohibit unrestricted redistribution inside commercial or standalone desktop bundles without separate institutional licensing. |
| **Microsoft Proprietary Fonts** (`David`, `Narkisim`, `Miriam`, `Guttman Vilna`, `Georgia`, `Times New Roman`, `Arial`) | Windows EULA (non-redistributable) | **Referenced as system fonts only** | Never bundled or redistributed in `public/fonts/`. Referenced purely by CSS family name with bundled SIL OFL 1.1 offline fallback equivalents (`David Libre`, `Miriam Libre`, `Tinos`, `Frank Ruhl Libre`, `EB Garamond`, `Heebo`). |

---

## 4. Bundled Offline Spell-Checking Components

| Component | Version / Size | License | Role |
| --- | --- | --- | --- |
| **`nspell`** | `^2.1.5` | **MIT** | Offline Hunspell-compatible spell-checking and suggestion engine for English. |
| **`dictionary-en`** (SCOWL) | `^4.0.0` (`index.aff` + `index.dic`, ~542 KB) | **MIT AND BSD** | Bundled locally under `public/vendor/en/` for offline English spell-checking. |
| **English Judaica Vocabulary** | ~195 scholarly terms | Original (Ktav) | Common transliterated Torah/halachic terms (e.g., *Halacha*, *Rambam*, *Sugya*, *Rishonim*, *Shulchan Aruch*). |
| **Bundled Hebrew Torah Dictionary** (`public/vendor/dictionary.js`) | 102,465 entries (~1.5 MB) | Adapted with permission from `otzaria-word-plugin` | Core Hebrew/Torah lexicon combined with Ktav's offline compound prefix, suffix, final-letter, acronym/gematria, niqqud, and plene/defective morphological analyzer. |
| **Hspell 1.4 Hebrew Dictionary** (`public/vendor/he/he.aff`, `he.dic`) | Generated Hunspell dictionary; upstream Hspell 1.4 | **GNU AGPLv3** | Optional supplementary modern-Hebrew spell layer, loaded after first paint through Ktav’s prefix lookup. It only adds accepted Hebrew forms and suggestions; it does not replace the Torah dictionary or Aramaic lexicon. Built reproducibly from the pinned upstream source in GitHub Actions. |
| **Rabbinic Aramaic Layer** (`src/services/aramaicLexicon.ts`) | Dedicated Talmudic lexicon + proclitic/suffix analyzer | Original (Ktav) + public-domain Talmudic stems | Lexical and inflectional recognizer for Babylonian & Palestinian Talmudic Aramaic with conservative variant spelling normalization (`-א`↔`-ה`, `יי`↔`י`, `וו`↔`ו`, internal plene/defective `ו`/`י`). *Scope note: this is a lexical/inflectional recognizer intended to prevent false positives and flag clear typos, not a full syntactic/morphological academic parser.* |

---

## 5. Bundled Offline Fonts (17 Families)

All 17 bundled fonts are loaded locally via `@fontsource/*` packages or `public/fonts/` with zero external CDN requests.

### Traditional Hebrew
- **Frank Ruhl Libre** (`@fontsource/frank-ruhl-libre`) — SIL OFL 1.1
- **David Libre** (`@fontsource/david-libre`) — SIL OFL 1.1
- **Noto Serif Hebrew** (`@fontsource/noto-serif-hebrew`) — SIL OFL 1.1
- **Noto Rashi Hebrew** (`@fontsource/noto-rashi-hebrew`) — SIL OFL 1.1
- **Tinos** (`@fontsource/tinos`) — Apache-2.0 / SIL OFL 1.1 (metric-compatible with Times New Roman, full Hebrew + Latin coverage)

### Modern Hebrew
- **Heebo** (`@fontsource/heebo`) — SIL OFL 1.1
- **Assistant** (`@fontsource/assistant`) — SIL OFL 1.1
- **IBM Plex Sans Hebrew** (`@fontsource/ibm-plex-sans-hebrew`) — SIL OFL 1.1
- **Miriam Libre** (`@fontsource/miriam-libre`) — SIL OFL 1.1
- **Rubik** (`@fontsource/rubik`) — SIL OFL 1.1
- **Alef** (`@fontsource/alef`) — SIL OFL 1.1
- **Selawik** (`public/fonts/selawk.woff2`, `selawkb.woff2`) — MIT

### English Serif
- **EB Garamond** (`@fontsource/eb-garamond`) — SIL OFL 1.1
- **Source Serif 4** (`@fontsource/source-serif-4`) — SIL OFL 1.1
- **Lora** (`@fontsource/lora`) — SIL OFL 1.1

### English Sans-Serif
- **Plus Jakarta Sans** (`@fontsource/plus-jakarta-sans`) — SIL OFL 1.1
- **DM Sans** (`@fontsource/dm-sans`) — SIL OFL 1.1

---

## 6. Core Runtime Libraries

| Library | License | Role |
| --- | --- | --- |
| **React / React DOM** | MIT | UI rendering layer |
| **Lucide React** | ISC | Minimalist iconography |
| **JSZip** (`v3.10.1`) | Dual **MIT** / GPLv3 (used under **MIT**) | Offline OpenXML `.docx` ZIP packaging |
| **pdf-lib** (1.17.1) | **MIT** | Reads page locations of source references in locally generated PDFs. [Bundled notices](licenses/PdfLib-NOTICES.txt) |
| **Mammoth.js** | **BSD-2-Clause** | Offline `.docx` import |
| **Tailwind CSS** | MIT | Utility styling |
| **Electron** (Windows desktop build) | MIT | Standalone Windows shell |
