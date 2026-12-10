# Pixel Stickers

Operate, ENERGY 1 / RHYTHM 1 / MOTION 1. The owner's brief pins a practical pixel editor: centered artwork, a concise tool rail, palette and layers nearby, file commands above the work. The existing page composition was explicitly rejected. This replaces that composition and its CSS.

The user edits a transparent 32 × 32 sticker, using mouse, keyboard or touch, and downloads a flattened 512 × 512 PNG or WebP. Existing artwork, drawing engine, storage schema and dependencies are retained.

## Composition

- At 768 px and above: file/document commands across the top; four drawing tools in a left rail; centered canvas in the middle; palette, symmetry, layers and two background previews together on the right. The 100% artboard is capped at 512 px to match the reference drawing scale. The tablet stage is square so a narrow canvas does not sit between tall empty bands.
- Below 768 px: document commands, canvas, zoom/grid, four quick tools, then a single compact dock. Palette is initially visible; Layers and Preview replace its contents through native buttons. No functions are removed. The file menu remains at the top.
- File is a native disclosure containing PNG/WebP, output dimensions and Download. Escape or an outside pointer closes it. Export progress stays on the button; encoder errors and success appear beside it.
- Canvas transparency is the only patterned surface. Its checkerboard, pixel grid, cursor and symmetry axes do not enter exported files.

## Visual decisions

| Decision | Reason |
| --- | --- |
| Light chrome `#e9e9e9`, surface `#f7f7f7`, stage `#d3d3d3`, text `#242424` | Neutral surroundings let drawing colors be judged without a colored page tint |
| Dark chrome `#252525`, surface `#303030`, stage `#191919`, text `#eeeeee` | The alternate theme reduces surrounding brightness while retaining the same artwork colors |
| Inverted neutral active tool, selected layer fill and underlined mobile panel | Selection remains visible without relying on a hue |
| Existing Manrope, ordinary 11–14 px controls, tabular zoom/coordinates | Retains the installed Cyrillic-capable font and compact editing density |
| 44 × 44 px minimum visible control targets | Keeps palette, tools, layer operations and file commands usable by touch |
| Plain adjacent controls and contiguous layer rows | Groups actions by purpose without repeated enclosing cards |
| 512 px desktop artboard at 100% | Matches the reference scale while leaving zoom available for pixel work |
| Shadows only on file disclosure, template dialog and touch magnifier | These elements actually overlap the workspace |
| Immediate state changes, no entrance animation | Drawing and repeated editing commands should respond directly |

## Data and interaction

The existing tools, interpolated strokes, fill, eyedropper, symmetry, eight-layer limit, operation-level history, pinch/pan, magnifier, keyboard cursor and shortcuts remain. One drawing persists under `portfolio:pixels:v1`; history remains per tab. Explicitly automatic names localize, custom and legacy names remain literal. Language/theme/panel changes retain drawing data; theme/language also retain zoom.

The shared header markup and preferences are retained. No shared dictionary changes are required: the redesign reuses existing text. No external images, generated artwork or branding assets were added.

## Evidence

`node .qa/check.mjs --isolated` builds a fresh production preview, runs strict TypeScript and browser workflows, checks downloaded file alpha/dimensions and recovery, measures responsive edges and text contrast, and exercises hover/focus, reduced motion and Chromium touch events. The current result is **PASS**; artboard measurements are 512 px at 1440, 256 px at 320 and 320 px at 390. Captures were opened for visual inspection. Detailed evidence and browser limitations are in `ANTI-SLOP.md` and `.qa/artifacts/report.json`. Whole-portfolio build/check belongs to the parent session.
