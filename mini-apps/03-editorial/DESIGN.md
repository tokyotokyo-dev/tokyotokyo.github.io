# Editorial

Dark editorial theme for the existing Telegram footwear store. Activation is `data-style="editorial"` on the document root; every theme selector is scoped to that attribute. This directory owns only `theme.css` and these notes. Load the theme after the base and common styles.

The visual brief is fixed by the parent task. This implementation uses that brief directly, with an in-thread design review; it does not create additional direction artifacts or delegate work. Mode: Operate. The catalogue, item choices, cart, support, profile, and checkout keep the existing React content and behavior.

## Direction

Ink black and warm white give the catalogue the rhythm of a fashion publication while keeping ordinary store controls. Cinzel Variable belongs only to the centered Placeholder wordmark. Manrope Variable carries headings, prices, product names, controls, and body copy. Both families are already imported locally by the base stylesheet.

The signature is square product media with open typography and a rule beneath each product. Categories use a bottom rule to identify the active choice. Search uses a baseline, secondary controls use square outlines, and primary actions invert to warm white. The four-tab floating dock is a rectangular glass surface with a short ruled active area. The theme introduces no imagery, copy, slogans, banners, labels, demonstration data, or SVG branding.

## Tokens

| Role | Value |
| --- | --- |
| Ground / surface / raised | `#0b0b0a` / `#151513` / `#242421` |
| Ink / muted / faint | `#f3eee5` / `#b9b4ab` / `#96928b` |
| Structural rule | Warm ink at 18% |
| Glass fill / edge | Warm ink at 3.5% / 24% |
| Navigation fill / edge | `rgba(21,21,19,.93)` / warm ink at 30% |
| Selected lens | Warm ink at 8%, with a 2px inset top rule |
| Accent / secondary accent | `#eee8dc` / `#c6bca9` |
| Danger | `#f0a598` |
| Action ink | `#121210` |
| Control / card / dock radii | `0px` / `0px` / `0px` |
| Brand family / weight | `'Cinzel Variable', Georgia, serif` / `500` |

`--purple` is the compatibility name for the warm secondary accent; it is intentionally neutral. The theme also defines the requested action, radius, and brand bridge tokens for the common stylesheet. Product swatches retain the actual API color values.

## Composition and responsive behavior

At 1440px the catalogue is a centered 1168px plane: three 368px columns separated by two 32px gutters. At widths of 1000px and below it becomes two columns. At 768px the outer gutter is 32px, leaving two 340px columns with a 24px gap. At 390px it has two 171px columns with a 12px gap and 18px outer gutters; at 320px it has two 140px columns with a 12px gap and 14px outer gutters. Product and detail media remain square at every width. Telegram desktop fullscreen retains this deliberate composition.

The header uses equal flexible side columns around the brand, with delivery anchored left and support anchored right. At 520px and below delivery uses two compact rows, preserving its icon, label, and chevron. Categories remain centered above search and scroll within their own row when needed. On narrow phones search occupies one row; labeled filters and sorting share the next. The 44px favorite, add, gallery, quantity, and support actions remain usable at 320px. Existing safe area variables are preserved for the shell, dock, dialogs, and checkout.

The cart pairs a ruled item list with a 320px summary above 900px and stacks below that. Profile panels become open sections with consistent rules, generous vertical spacing, and tabular figures. Support uses contacts on the left and FAQ on the right above 700px, then stacks in reading order. Sheets, gallery thumbnails, selectors, checkout fields, order records, code forms, and admin controls inherit the same square geometry.

## States and integration

Existing API loading, empty, error, retry, disabled, and success states remain intact. Keyboard focus uses a visible warm-white outline. Hover is limited to fine pointers. Text inputs use 16px on touch screens. Reduced motion keeps the dock and media static; reduced transparency, increased contrast, and missing backdrop-filter use solid neutral surfaces. Glass is reserved for the floating dock and gallery navigation.

The parent integration owns the HTML entry, Placeholder brand content, removal of the base decorative cobra/backdrop, common hardcoded-color mapping, launch, and runtime tests. The theme does not hide those elements or any store content to obtain its appearance. No shared or base files are modified.

Validation: PostCSS parsed all 266 rules; every selector is scoped and all 22 required tokens are present. The theme contains no content-hiding declarations or font sizes below 11px. Measured token contrast is 17.04:1 for ink on ground, 8.86:1 for muted on surface, 5.03:1 for faint on raised, and 15.37:1 for action text. Responsive composition received source-level review. The parent session must verify the integrated catalogue, cart, support, profile, and sheets at 320/390/768/1440px. Physical Telegram WebView, keyboard, and device safe areas require hardware verification.
