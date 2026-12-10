# SPORT

SPORT is a dark, dense footwear catalogue built from compact rectangular product blocks. Pitch black supports a restrained acid-lime action colour. Manrope carries the entire interface, with bold product names and tabular prices. The existing React components, API content, native dialogs, and four destinations remain the source of behavior.

The supplied direction determines the visual system; no alternate concepts, images, or sample content were generated. This is an Operate surface: finding footwear, selecting a size, and reviewing the cart should stay immediate. The existing base product documentation supplies product context; this task authors only the theme and this document.

## Tokens

| Role | Value |
| --- | --- |
| Ground / surface / raised | `#050505` / `#111211` / `#1d1f1b` |
| Ink / muted / faint | `#f4f5ef` / `#b6b9af` / `#94988f` |
| Structural line / control edge | `#30332d` / `#4c5145` |
| Accent / action ink | `#d0f45a` / `#11150a` |
| Danger | `#f2a59a` |
| Compatibility purple | `#b6b9af`; maps the base's secondary accent to a neutral |
| Control / card / dock radius | `2px` / `0px` / `12px` |
| Brand font / weight | Manrope Variable / `800` |

All required shared colour and glass tokens are declared on `:root[data-style="sport"]`. Glass uses neutral dark fills, restrained edges, and no lens shadow. The shared layer can remap base hardcoded colours through these tokens. Additional SPORT variables define the stronger control edge, action hover fill, and 8 px sheet corner.

## Geometry and hierarchy

The header retains equal outer tracks, with the existing brand placeholder precisely centered, delivery on the left, and support on the right. The brand is flat ink in Manrope 800. The previous brand image and cobra are hidden by scoped CSS. No replacement mark, slogan, banner, or decorative text is added.

Categories form a centered segmented group above search. The search, filter, and sort controls are rectangular, and active categories use a neutral filled segment. A narrow category group stays centered; long API category lists scroll within the group.

Each product is one joined block: square media above a padded information compartment, contained by a quiet edge. A bold name, compact subtitle, and price lead to a 44 × 44 px lime add control. Cards fill their grid row and align the price/action row at their lower edge. The mobile price group stacks its previous price so the action retains its target size. Real product media remains untouched; absent media uses the existing centered icon and message.

The grid has five columns from 1280 px, four in the intermediate desktop band, three from 701–1050 px, and two on mobile. At a 1200 px canvas, `5 × 230.4 + 4 × 12 = 1200`. With 12 px phone gutters, a 390 px viewport has 366 px of content: `2 × 178 + 10 = 366`; at 320 px, `2 × 143 + 10 = 296`. Card dimensions include their borders.

The floating dock retains four equal tabs and the existing moving selected segment. Its dark neutral glass has a 12 px outer corner and tighter 6 px segments. Lime identifies the active destination. The full support label can wrap at 320 px, preserving its wording and its accessible name.

## Other screens and states

Cart entries become compact filled rows with straight corners. Quantity controls have 44 px targets; the summary is a separate flat rectangular block with one strong lime checkout action. At phone widths the summary follows the items. At 320 px cart thumbnails shrink while quantity and remove targets retain their size.

Product sheets retain the gallery, favorite control, size guide, color choices, accordions, validation, and add-to-cart behavior. Square-corner media, rectangular color and size choices, bold headings, and a 52 px primary action carry the catalogue geometry into the dialog. Gallery arrows remain 44 px. Dialog scrolling, sticky header, safe areas, and mobile bottom-sheet placement remain inherited.

Checkout inputs, delivery options, contact segments, discount controls, and order history use the same small corner. Selected options use neutral ink/filled states; lime remains reserved for commitment and meaningful status. Existing error colours and invalid-field borders remain distinct.

Profile overview panels and order panels use flat black/charcoal compartments. Two loyalty figures share a divided strip; existing loyalty progress remains factual. Account buttons use neutral ink fills, and support links, FAQ rows, referral fields, and distributor-code forms follow the same rectangular control language.

Keyboard focus uses the existing lime outline. Hover changes are gated by pointer capability. The theme adds no animation or entrance sequence, removes image hover zoom, and tightens the inherited dock transition to 200 ms. Existing reduced-motion rules remain effective. Reduced-transparency and high-contrast modes make glass solid; high contrast strengthens structural edges. Safe-area offsets remain in the shell, dock, and inherited dialog.

## Integration and verification

Import this stylesheet after the shared layer and set `document.documentElement.dataset.style = 'sport'`. Every selector in this file is scoped to `:root[data-style="sport"]`, including selectors inside responsive and preference queries. The stylesheet does not change content, handlers, storage, routes, data, or checkout semantics.

Implementation review covers the existing components and CSS for catalogue, cart, product gallery, checkout, profile, support, referrals, and discount controls. PostCSS parsing passes, all selectors are scoped, and all 22 required tokens are present. Token contrast checks pass: ink on surface 17.13:1, muted on raised 8.34:1, faint on raised 5.65:1, action ink on lime 14.77:1, and danger on raised 8.40:1. These checks describe token pairs, not a rendered accessibility audit. The main session owns entrypoint integration, production build, browser rendering, and behavior checks at 320 / 390 / 768 / 1440 px. Browser screenshots and physical Telegram WebView behavior are not claimed by this theme-only task.
