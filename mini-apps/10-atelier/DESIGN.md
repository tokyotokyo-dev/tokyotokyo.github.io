# ATELIER

Dark luxury theme for the existing React shop. Visitor mode: **Operate**. The user supplied the direction; no alternate concept, content, or assets were introduced. This theme uses the existing component structure and the shared layer that remaps base colors.

The catalogue is a quiet pair of large product cards. Charcoal surfaces, ivory text, muted champagne actions, and restrained corners supply the identity. The existing API-driven brand name uses **Cinzel Variable**, weight 500; all shopping, account, and support text uses **Manrope Variable**. The supplied brand SVG and background image are hidden in this variant. Product placeholders remain centered and retain the existing missing-photo text and icon.

| Role | Value |
| --- | --- |
| Ground | `#0d0d0c` |
| Surface | `#171715` |
| Raised | `#272621` |
| Ink | `#f2eee5` |
| Muted | `#bbb5aa` |
| Faint | `#a19a8e` |
| Action / focus | Champagne `#cfb991` |
| Secondary accent (`--purple` compatibility token) | Ivory `#ded5c5` |
| Error / destructive action | `#e6afa5` |
| Action ink | `#201b13` |
| Controls / cards / floating dock | `6px` / `8px` / `26px` |

The stylesheet defines all requested surface, text, glass, accent, and bridge tokens. Every selector begins with `:root[data-style="atelier"]`, including responsive and accessibility overrides. Base, root, and shared files are outside this theme's ownership.

The shell is capped at 1040 px, including Telegram desktop fullscreen. Delivery stays on the left, the brand name stays exactly on the header's center axis, and support stays on the right. At narrow widths delivery becomes a 44 px icon control. Categories use their intrinsic width and center above search; a longer API-provided category list scrolls within its own track. Search uses 16 px text, while filters and sorting retain their existing behavior.

The catalogue always has **two columns**. At 1440 px, two 506 px cards plus a 28 px gutter fill 1040 px. The large desktop media frame is 5:4 so the first pair can show useful product information without an oversized empty image field. Tablet media becomes 4:5; mobile becomes 3:4. At 390 px, two 172 px cards plus a 14 px gutter fill 358 px. At 320 px, two 140 px cards plus a 12 px gutter fill 292 px. Names and descriptions may wrap; prices use tabular figures. Favorite and add controls are 44 px. There is no fixed-height card copy or artificial catalogue spacer.

The four existing tabs float in a 76 px glass dock, 74 px on mobile. Champagne appears in the active lens, the cart count, and committed actions. Glass has low saturation and a fine warm edge; panels used for reading remain opaque. Reduced transparency, increased contrast, and missing backdrop-filter support receive solid charcoal surfaces. Existing reduced-motion handling remains applicable; the theme adds no entrance animations.

Cart rows use 44 px quantity controls; the summary stacks below the items at 900 px and below. Product sheets retain the two-column desktop layout and become bottom sheets on mobile. Size choices keep 46 px targets, long content wraps, and measurement tables retain their internal scroll area. Profile sections stack at 820 px so tablet columns remain readable. Referral and code forms use their full available width. Support contacts and FAQ retain the existing honest empty and unavailable states.

No photos, banner, slogans, new product copy, SVG assets, or invented data were added. The theme does not rename the store or replace API content. This deliverable contains only `theme.css` and this document. HTML integration, production build, automated tests, and rendered review at **320 / 390 / 768 / 1440 px** belong to the main session. No browser or physical Telegram WebView validation is claimed here.
