# Forest

Dark evergreen shop theme for the shared React mini-app. Visitor mode: **Operate**. The current signature is an open product row with a wide 3:2 media field, followed by its name, details, price, and action. No outer product panel.

The use scene is a shopper browsing on a phone in subdued light. Quiet green surfaces and pale text keep the catalog readable without neon, glow, camouflage, outdoors illustrations, or additional imagery.

## Palette and type

| Role | Value | Use |
| --- | --- | --- |
| Ground | `#091b15` | Deep evergreen canvas |
| Surface | `#142b24` | Cards, account panels, sheets |
| Raised | `#203a30` | Summary, secondary actions, selected wells |
| Ink | `#eff3e6` | Lime-white primary text |
| Muted | `#b8c8ba` | Descriptions, inactive navigation |
| Faint | `#9bab9f` | Secondary metadata and search placeholder |
| Accent | `#dce9b7` | Primary actions, focus, selection |
| Legacy `purple` bridge | `#bfd0b9` | Mineral sage secondary emphasis |
| Danger | `#edb7a6` | Existing error and removal states |
| Action ink | `#16271b` | Text on pale actions |

Manrope Variable is the only theme typeface, including the centered Placeholder. Body text and controls inherit Manrope; form inputs remain 16 px. Catalog names are 15 px. Prices use 17/15 px, and existing tabular numerals remain in place. Titles use 28/25 px. The brand bridge uses weight 650, solid ink, and no SVG.

All required color and geometry tokens are declared under `:root[data-style="forest"]`. The legacy `purple` name is a compatibility alias for sage. The shared common layer owns the general remapping of hardcoded base colors; this file supplies Forest's tokens and component geometry.

## Composition and shapes

- Keep delivery at the left, the shared name exactly centered, and support at the right in the existing three-column header. Below 560 px delivery becomes its existing icon control with a 44 px target.
- Center the content-width category group above search. It scrolls inside its own boundary when category labels exceed the available width.
- Use a 1160 px canvas, two catalog columns on desktop/tablet and one on phones. Desktop arithmetic: two 566 px cards plus a 28 px gap.
- Product cards have no outer fill or border. Media uses a rounded 3:2 field; information sits directly on the page below it. This distinguishes Forest from Frost's inset square media and enclosed cards.
- Keep the existing no-photo icon and message centered. Use two quiet evergreen field tones. Existing product tags move to the lower left so they avoid the upper-right favorite control. Small-screen size previews are omitted from the field; full size selection remains in the product sheet.
- Use rounded rectangles for 44 px favorites/add controls and color swatches, 48 px size choices with 14 px corners, 18 px main controls, and 32 px desktop sheets. No decorative leaf shapes or image assets are added.
- Preserve the four equal floating navigation tabs. The 76/74 px dock has 26 px outer corners, a sage glass lens, and a subdued offset shadow. Its center, active-tab math, and safe areas remain unchanged.

## Secondary screens

The cart uses rounded filled rows, 44 px quantity controls, an independent remove target, and a dense raised summary. It collapses into one column at 900 px, covering the 768 px tablet case. Below 370 px the thumbnail and title spacing leave room for quantity and removal actions.

Sheets preserve native dialog behavior, backdrop, internal scrolling, sticky close controls, safe-area calculations, and focus management. Below 700 px they remain bottom sheets with 30 px top corners. The product detail stacks into one column, with a 4:3 field, wrapped legends, and 48 px size choices. Checkout fields and code/referral controls use solid evergreen fills with legible outlines.

Profile panels use the same card family. Overview and body columns stack below 900 px; the additional profile actions form one rounded surface. Support presents contacts and FAQ in two columns on desktop and sequential sections below 700 px, without extra panels around empty messages. Long contacts, product names, errors, and referral/code values retain the existing wrapping behavior.

## Material and accessibility

Glass is confined to existing functional navigation and floating controls: deep green fill, low-saturation blur, one quiet highlight, and a mineral edge. Product cards and account panels use solid surfaces without decorative shadows. Reduced transparency, increased contrast, and missing-backdrop-filter fallbacks use solid evergreen fills. No gradients or glows are introduced.

Keyboard focus uses a 2 px pale-lime outline. Photo-button focus stays inset through the existing component rule. Search uses a visible focus-within ring; selected sizes and favorites also change fill, outline, and icon state. All added hover rules require a fine pointer with hover capability. The theme supplies 44 px compact targets, 48 px main controls, 16 px inputs, and preserves control press feedback and selectable content.

The existing sheet entrance is 240 ms and the dock lens moves in 240 ms; no new entrance sequence or looping animation is added. Reduced motion disables those transitions. Safe-area and dynamic viewport handling is inherited and preserved.

## Scope and verification handoff

Only `theme.css` and this `DESIGN.md` belong to this theme. Every CSS selector is scoped to `:root[data-style="forest"]`. No components, product data, visible copy, photographs, banner, brand SVG, API flow, or checkout semantics are changed.

Direction and implementation were reviewed against the shared source and the required design skills. The pinned theme brief supplied the direction and replaced a separate direction interview; no other agents were spawned. CSS syntax, selector scoping, token presence, and palette contrast are checked locally. The main session owns launch, integration, build, automated tests, and browser verification at 320/390/768/1440 px, including catalog, cart, product/filter/delivery/support sheets, checkout, profile, and FAQ. Physical Telegram/WebView, software keyboard, and device safe-area behavior require hardware verification; this document does not claim those checks passed.
