# Glitch Studio

Replacement design, 2026-12-08. Mode: **Operate**. Dials: **ENERGY 1 / RHYTHM 2 / MOTION 1**. The owner's brief pins a real photo workspace with a compact inspector, neutral chrome and an image that remains visible during mobile editing. The previous scrolling page is the rejected reference.

## Composition

The editor fills the available viewport. A small application header contains its name, gallery link, file action and shared preferences. The working area joins a photo scene to a 336 px inspector. There are no rounded workspace cards, ornamental graphics or marketing sections.

The photo is contained at its true aspect ratio, with quiet filename and dimensions above it. Comparison and attribution sit at the edge of the scene. Filename content and title opt out of localization. Loading, decode failures, reduction notices and prepared downloads use the same scene's status area.

The inspector has two ordinary pressed buttons, **Effects** and **Presets**. Effects use a permanent row of four compact tool buttons above the chosen parameters, with visible numerical values. Presets show six actual thumbnails of the current image, computed locally from its pixels. Their overlay positions scale with the full image; their simplified sampling keeps thumbnail work small. Switching inspector modes preserves all settings. PNG/JPEG selection and the download action remain attached to the inspector's bottom edge.

At 900 px and below, the inspector moves underneath the scene. Only its body scrolls. At 600 px and below, the photo stage occupies 29dvh, leaving room for controls and export. Tablet uses 38dvh. The upload header uses two rows on phones. A short-height rule reduces the photo to 24dvh. All four tools remain visible in a sticky selector row, and selecting a control never scrolls the photo out of the document.

## Visual decisions

| Choice | Reason |
| --- | --- |
| Light ground `#d0d0d0`, scene `#bcbcbc`, inspector `#f8f8f8` | Separate the photograph's viewing surface from the controls without cards or decoration |
| Dark ground `#191919`, scene `#151515`, inspector `#292929` | Support low ambient light and keep the actual image as the source of color |
| Ink `#202020` / `#ededed`, secondary text `#545454` / `#b2b2b2` | Keep small file information readable in both themes |
| Local Manrope, 17–20 px app name, 12–13 px controls, 10–11 px metadata | Preserve the working typeface and reserve visual weight for the photograph |
| Tabular figures and aligned slider values | Make settings easy to compare while editing |
| Mostly square components and 3 px action radii | Express ordinary controls, with no equal panels or pills |
| Contained full photo; cropped preset thumbnails only | Main preview and export preserve the complete image; thumbnails provide compact choices |
| Underlines and weight for selections | Show the selected inspector, preset and format without adding color |
| No transitions or autonomous motion | Photo processing and original hold provide the necessary feedback |

## Behavior and access

Native buttons, file input, ranges, checkbox and date field keep keyboard and touch behavior. Controls use 44 px minimum targets, visible focus, precise-pointer hover and explicit pressed/disabled states. Original comparison supports pointer capture, Space, Enter, Escape, blur, cancellation and document hiding. The full-image Original label appears only while comparison is held.

The existing Worker and Canvas fallback continue to produce the export pixels. Upload/decode limits, EXIF handling, error recovery, reset, deterministic effects and real PNG/JPEG downloads are unchanged. Theme and RU/EN choices use the shared persisted preferences without resetting the file, settings or inspector. No new translation keys were added.

## Retained photo provenance

`assets/chicago.jpg` is Chicago / Lake Michigan by **Pedro Lastra**, Unsplash photo **Nyvq2juw4_o**, downloaded on 2026-12-08 at **1600 × 984 px**. It is the existing bundled editor sample, not a newly created asset.

- Photo: https://unsplash.com/photos/Nyvq2juw4_o
- Creator: https://unsplash.com/@peterlaster
- Source delivery: https://images.unsplash.com/photo-1477959858617-67f85cf4f1df?auto=format&fit=max&w=1600&q=88&fm=jpg
- License: https://unsplash.com/license

Credit remains visible for the sample and disappears for a local file. The original acquisition recorded the standard Unsplash license and noted an automated access challenge on the human-facing source/license pages.

## Verification

Run the app-only functional suite with `node mini-apps/14-glitch/.qa/check.mjs`. Run the theme, locale, viewport and touch suite with `node mini-apps/14-glitch/.qa/appearance.mjs`. Both use Playwright from `base/package.json`; the default browser target is `http://127.0.0.1:5180/mini-apps/14-glitch/`.

Current evidence and limitations are in `ANTI-SLOP.md`. Latest redesign captures are under `.qa/redesign/`; functional exports and pixel checks are under `.qa/artifacts/`. Parent integration owns the global build/check. Physical Telegram WebView and device save destinations remain untested.
