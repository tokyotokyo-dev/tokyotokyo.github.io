# Industrial store theme

The theme is scoped to `:root[data-style="industrial"]` and loads after the base styles and common color bridges. It changes presentation through CSS; application markup, content, data and interaction logic belong to the shared app.

The visual direction is industrial black with concrete surfaces, restrained signal amber, square controls and clear product typography. Manrope Variable remains the body and brand family. The centered Placeholder name uses weight 800 with solid light ink. Delivery remains left, support right, categories centered above search, and four tabs remain in the floating bottom dock. Existing brand artwork and the supplied background are hidden within this theme.

The catalogue is a horizontal product list in two columns above 860px and one column below. At the standard 1120px shell, two 552px cards and a 16px gap fill the width. Every card contains a fixed thumbnail beside flexible product information. The thumbnail becomes 112px at 390px and 104px at 320px. Product names wrap naturally, subtitles remain visible, and prices use tabular figures. Catalogue skeletons follow the same row geometry.

ProductCard was inspected before styling: photo, tag, favorite and available sizes are siblings inside `.product-photo`; name, subtitle, price and size-selection action are inside `.product-info`. The favorite stays at the thumbnail’s upper right, the tag at its lower left, and the size overlay uses the space between them. The name, image and plus button retain their original actions. Favorite and plus controls are 44 × 44px; product-name buttons have a minimum height of 44px.

| Role | Token/value | Use |
| --- | --- | --- |
| Ground | `--ground: #0e0e0d` | App background |
| Surface | `--surface: #1b1b19` | Product rows, sheets, account panels |
| Raised | `--raised: #2e2e2b` | Thumbnails and selected surfaces |
| Ink | `--ink: #f0efe9` | Product names and primary text |
| Secondary text | `--muted: #babbb3`, `--faint: #a1a398` | Descriptions and metadata |
| Structure | `--line: #484940` | Product edges and section boundaries |
| Controls | `--industrial-control-edge: #83877b` | Interactive outlines |
| Action | `--accent: #cba76b`, `--action-ink: #19160e` | Primary buttons, cart count, selected favorites |
| Secondary accent bridge | `--purple: #c7c1ae` | Neutral warm supporting emphasis |
| Error | `--danger: #e9a794` | Errors and destructive actions |
| Shape | Control/card radius `0px`, dock radius `4px` | Consistent square geometry |

All required glass tokens are defined. Navigation uses dense translucent neutral glass with a flat selected lens and a visible inset edge. Cards use solid surfaces with purposeful borders. Shadows are limited to floating menus and the existing modal behavior; there is no glow, background pattern, new illustration or image asset.

Cart quantities use 44px buttons. Small-screen cart rows reserve separate space for image, content and removal; the summary stacks below 860px. Sheets, product galleries, checkout, support, referral/code inputs and profile panels inherit the same square geometry and neutral materials. Search uses 16px text, focus uses amber, hover styling is restricted to capable pointers, and the base reduced-motion and safe-area behavior remains active. Reduced-transparency, increased-contrast and missing-blur fallbacks use solid neutral surfaces.

Static validation passed: PostCSS parsed 144 rules, every selector is scoped to the industrial root, and all 22 required tokens and bridges are present. Calculated text contrast against the raised surface is 11.82:1 for ink, 7.03:1 for muted and 5.32:1 for faint; action ink on amber is 7.98:1.

Implementation review covers the existing component structure and responsive rules for 320, 390, 768 and 1440px. Main session owns HTML integration, production build and browser verification. Rendered behavior, keyboard interactions, long content and physical Telegram WebView behavior have not been verified by this theme-only subtask. No application data or copy was changed. The explicit subagent brief supplied the direction; no separate concept interview or delegation was performed.
