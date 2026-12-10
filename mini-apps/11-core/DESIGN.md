# Core Breaker / Взломщик ядра

## Finding 4 direction · 2026-12-09

Retain the playable reactor and its three breakable armor rings. Give the existing stages distinct construction: broad perimeter plates, six-lobed reactor coils, and hexagonal citadel armor. Segment loss continues to follow actual layer HP; the heart is the fourth target. A single current-layer readout and a compact four-layer index sit directly below the mechanism, replacing the duplicated desktop HP table. This gives the reactor room without hiding its state.

The attack tool lives in the field: the laser gains physical emitter elements at purchased levels, and each tap traces to the currently exposed armor boundary. Drones remain one visible craft per purchased drone and their shots end on that same live layer. Critical impacts use the existing critical result, and shattered layers show the existing bit reward. No new combat rules, prices, save fields or assets. The neutral upgrade rail remains readable and shows the same real purchase effects. Keep Segoe UI, charcoal #1b1b1e, field #080c0f, steel #54616b, active cyan #79efff and critical amber #ffbf80; the authored difference is geometry and action, not a new palette. Preserve existing pause/reduced-motion behavior, native controls and 44px targets.

Mode: Operate. Direction: one playable reactor field with an attached upgrade rail. The detailed Core Breaker artboard on OpenPencil page `891430442:5` is the layout reference. ENERGY 2 / RHYTHM 2 / MOTION 2.

The workspace starts with the three-core route and run controls. At wide widths, the segmented reactor and single current-layer readout share one dark play field; the upgrade rail attaches at its right edge. At 901–1100px, the rail stays beside the scene for a 960×720 playable overview, while the stage and armor readout share the field. At 681–900px, the field gets the full row and the purchase rail moves below. At 580px and below, the reactor scales to 360px, followed by current-layer health and a four-column abbreviated layer index; upgrades become compact purchase rows. Short layer labels remain visually complete, and each item keeps its full accessible name. The phone view prioritizes the hit target and current-layer status over a repeated HP table.

| Decision | Reason |
| --- | --- |
| Charcoal page and upgrade rail, near-black play field, open armor readout | Separate play from purchases while grouping layer health with its reactor without another nested panel. |
| Cyan only on the active mechanism and live damage | The accent marks the interactive and changing part of the game. |
| Segoe UI with Arial fallback and tabular numerals | Keep compact controls and changing values legible without a code-terminal costume. |
| Mechanism first, with layer readout below on wide and phone layouts and beside it on tablet | Give the mechanism space and preserve a readable tap target without duplicating HP. |
| Purchase rows with cost and effect together | Let players compare an upgrade and its action without opening a separate screen. |
| Native buttons, details, and reset dialog | Preserve keyboard activation, discoverable help, and confirmation before losing progress. |
| Existing procedural SVG mechanism | Armor segments, turbines, damage and drones respond to actual game state; the redesign adds no illustrative asset. |
| Perimeter plates, reactor coils and citadel facets | The three existing core stages have distinct silhouettes and retain their existing armor-layer damage states. |
| Layer readout below the hit target; purchase rail beside the game | Current HP is shown once; the compact layer index and actual weapon levels stay connected to the scene. |
| Laser emitter, shot and drone beam | Upgrade level and each actual hit are shown on the active layer; no combat behavior or save field is added. |
| Ambient mechanism motion only during an active run | Motion communicates an active system; pause and reduced-motion preferences stop it. |

Game rules, prices, limits, and `portfolio:core-v1` save schema are unchanged. Three cores each have three armor layers and a heart. Damage earns bits; broken layers pay bonuses. Drones, laser, and critical chance retain their existing mechanics. Unfinished saved runs restore paused. Corrupt saves show the recovery notice. Locale and appearance switches rerender text without resetting the run.

Verification: isolated TypeScript and Vite build pass. `node .qa/check.mjs --built` covers the isolated production build's 10 engine/gameplay groups. `node .qa/core-redesign.mjs` and `.qa/finding4.mjs` cover live 5180 rendering, both locales and themes, 320/390/768/900/960×720/1024/1080/1440 layouts, stage silhouettes, keyboard attacks, three real upgrades, drone damage, pause/restore, preference persistence, late game and victory. Current reports and screenshots: `.qa/redesign/report.json` and `.qa/redesign/final-*.png`; `.qa/finding4/report.json` and `.qa/finding4/*.png`.

Current evidence: `.qa/redesign/report.json` and `.qa/redesign/final-*.png`; production behavior report and captures: `.qa/results.json` and `.qa/screenshots/`.

Limits: browser emulation does not verify a physical Telegram WebView, hardware safe areas, audio output, or haptics. Shared site shell and the portfolio-wide build are outside this app's scope.
