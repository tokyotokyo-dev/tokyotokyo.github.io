# Bordeaux

Dark boutique theme for the existing React store. Operate mode: visitors browse real products, choose a size, review their cart, and reach support or their profile through the existing four destinations.

## Direction

The supplied Bordeaux direction is fixed: oxblood grounds, warm champagne actions, pale rose secondary emphasis, small corners, and a refined local Cinzel wordmark. No random direction draw or visual concept selection was needed for this narrowly assigned theme. The brief substitutes for an interview; no other agents were spawned.

The defining treatment is a complete product card with an inset, nearly square-cornered media area and a quieter information area beneath it. This changes the silhouette and spacing of the catalog as well as its palette. Cards have no resting shadow. Functional glass is retained in categories, the floating dock, and gallery controls.

## Palette and type

| Role | Value | Use |
| --- | --- | --- |
| Ground | `#180b10` | Continuous dark burgundy canvas |
| Surface | `#28131c` | Cards, sheets, fields, profile and support panels |
| Raised | `#3b202b` | Media placeholders and local emphasis |
| Ink | `#f7ece5` | Product names, headings, and primary content |
| Muted | `#cbb3bc` | Supporting copy |
| Faint | `#b396a1` | Metadata and search placeholder |
| Accent | `#f1d6bd` | Primary actions, focus, selected sizes |
| Secondary | `#e3aebf` | Secondary links and existing `--purple` consumers |
| Danger | `#ffb8b1` | Errors and destructive actions |
| Action ink | `#30151c` | Text on champagne and rose fills |

Manrope Variable remains the interface face. Cinzel Variable, already imported by `base/src/styles.css`, is limited to the existing centered store-name element. Its weight is 500; the desktop size is 29px and the mobile size is fluid from 19px to 25px. Brand letters use a solid ink fill. UI headings use Manrope at 24–26px and weight 500. Prices keep tabular figures. No font files or external requests are added.

The root defines every required palette token plus `--action-ink`, `--control-radius`, `--card-radius`, `--dock-radius`, `--brand-font`, and `--brand-weight`. The legacy token name `--purple` deliberately resolves to rose. All selectors, including media-query, fallback, and pseudo-element rules, begin with `:root[data-style="bordeaux"]`.

## Geometry

The main frame is centered and capped at 1080px, including in Telegram Desktop fullscreen. At its maximum width the catalog closes as `3 × 344px + 2 × 24px = 1080px`. Above 820px it uses three columns; at 820px and below it uses two. Desktop photos use a 5:6 ratio, phone photos 4:5. The complete card has a 6px radius and 8px padding on desktop, 6px padding on phones; its inset media radius is 2px.

At 768px, the 32px outer margins leave 704px for two columns with an 18px gap. At 390px, 18px margins leave 354px: `2 × 171px + 12px`. At 320px, 14px margins leave 292px: `2 × 141px + 10px`. Below 370px the price/action row may wrap to protect long prices and retain a 44px action.

Controls use a 4px radius. The bottom dock has a 10px radius, four equal tabs, and a 76px height with the existing moving selection lens. It is capped at 456px and respects device and Telegram safe-area offsets. The application reserves bottom space for the dock and toast. Header columns retain equal outer tracks, with delivery at the left, the actual store-name element at the center, and support at the right. On phones up to 480px delivery becomes its existing named icon control. Categories remain centered above search and scroll within their own strip when needed.

## Screen coverage and states

Catalog, favorites, cart, product details, filters, delivery and support sheets, checkout, profile, referrals, discount codes, order history, and administrative controls share the same small corner language. The cart becomes one column at 820px; profile panels also stack there to avoid narrow tablet columns. The FAQ is capped at 800px for readable lines. Existing disclosures, sheet scrolling, gallery navigation, focus management, and application behavior remain intact.

Hover rules are restricted to devices with hover and a fine pointer. Icon controls in product cards, quantity buttons, header controls, and category buttons have 44px targets. Search is 16px on phones; coarse pointers keep all relevant form inputs at 16px. Focus uses the champagne token. Invalid fields retain the danger edge. Disabled primary actions remain legible against a raised surface. Reduced-transparency, increased-contrast, and missing-backdrop-filter modes receive opaque burgundy materials; existing reduced-motion behavior is preserved.

No photos, banners, slogans, new product copy, or brand SVG are introduced. The inherited backdrop and snake element are hidden within this theme so the text-only boutique identity also works against the unmodified base component tree. Products, categories, counts, pricing, and states continue to come from the existing app; this stylesheet does not introduce demo data.

## Integration and validation

Load `theme.css` after the base and shared CSS, then set `data-style="bordeaux"` on the document root. The main session owns entrypoints, shared color resets, production builds, and browser verification. This theme supplies layout, materials, geometry, and the requested tokens; it does not modify `base/` or shared files.

Source-level validation covers CSS parsing, selector scope, required token presence, and contrast for the principal text tiers. Final browser review must cover 320/390/768/1440px with empty and populated catalog/cart, open product/filter/support sheets, checkout, and profile. No browser or physical Telegram WebView validation is claimed by this subtask. Safe areas, software keyboard behavior, and touch feel still require a physical device.
