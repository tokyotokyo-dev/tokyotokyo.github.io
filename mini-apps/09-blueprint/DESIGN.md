# Blueprint

Blueprint is a dark, precise store theme for selecting a product and its size. Its visual structure comes from compact product records: inset media, a clearly aligned metadata column and a separate price/action row. Cool near-black surfaces, muted steel blue and thin functional borders provide the hierarchy. Manrope remains the only interface and brand typeface. The direction is pinned by the supplied brief; no random direction draw or additional design-choice flow was used.

The CSS is an override layer for the shared React store. Every selector starts with `:root[data-style="blueprint"]`. The root defines all requested palette, glass and bridge tokens. Shared common CSS remains responsible for the general hardcoded-color remaps; this file adds Blueprint's component geometry and states. It requires the shared base styles and loaded Manrope font. It adds no assets, content, catalog records or application behavior.

## Palette and material

| Role | Value | Use |
| --- | --- | --- |
| Ground | `#0b0d10` | Cool neutral almost-black canvas |
| Surface | `#12161b` | Product records, profile panels, dialogs |
| Raised | `#1d242c` | Inset media placeholders and secondary controls |
| Ink | `#e8edf3` | Product identity and primary information |
| Muted | `#b0bac6` | Supporting text |
| Faint | `#909daa` | Counts, placeholders and secondary metadata |
| Accent | `#8eadd4` | Primary action, selection and keyboard focus |
| Secondary | `#afc2d8` | Links and restrained hover emphasis; bridges the `--purple` role |
| Danger | `#e5a6a0` | Errors and destructive actions |

Glass is reserved for the floating dock, navigation, overlays and existing glass controls. Its low-saturation steel fill, precise edge and small inset highlight retain the shared Liquid Glass behavior. Resting product and profile surfaces use a solid fill and one border. Reduced transparency and missing backdrop-filter support receive opaque fills; increased contrast strengthens the functional edges.

## Composition

The existing brand or name placeholder stays centered between equal outer header columns. Delivery stays on the left and support on the right. The header has a quiet bottom rule; categories remain centered above search. Search, filters and sort share 44 px controls. Existing delivery and fitting conditions sit immediately before the catalog, separated by a functional rule.

At 1440 px, the catalog is 1248 px wide: `3 × 408 + 2 × 12 = 1248`. Each enclosed record divides into inset media on the left and metadata on the right. The price and 44 px selection control align at the bottom of its metadata column. At tablet sizes the grid has two columns. Below 700 px, each record places square media above its metadata in a two-column catalog. At 390 px, `2 × 173 + 12 = 358` within equal 16 px gutters. At 320 px, equal 14 px gutters and a 10 px grid gap leave two 141 px records; price and former price stack so the size-selection control keeps its touch target.

The four bottom destinations remain in a floating 72 px navigation bar. Its 6 px outer corners, 2 px selection corners, equal cells and fine dividers distinguish it from a pill dock. The existing selected lens uses the steel fill. Labels remain visible, including the existing two-line support label. All positioning retains device and Telegram safe-area values.

## Other screens and states

- Product dialogs use the same restrained corners, a ruled sticky header, an inset media frame and clearly outlined 44 px size choices. Size selection uses blue with dark ink. Existing real color swatches retain their data colors.
- Cart lines use compact media, a 44 px quantity control and a clearly framed order summary. The summary moves below the list at 800 px to keep tablet content readable; 320 px uses smaller media without shrinking its controls.
- Profile panels share the border, surface and padding system. Their two-column layout becomes one column at 800 px. Disclosure content, referral fields, distributor codes and order history retain their existing text and actions.
- Support contacts, FAQs, delivery and checkout use the same control corners and steel selections. Error text stays distinct; disabled actions retain legible text. Missing values and empty states remain truthful.
- Keyboard focus uses the accent. Hover is gated by pointer capability. Touch inputs use at least 16 px text. Existing reduced-motion behavior remains inherited; the dock's existing travel is shortened to 180 ms without introducing new animation.

No graph-paper background, ornamental grid, decorative coordinates, monospace styling, photography, SVG brand or marketing copy is introduced. The supplied brand backdrop and cobra are hidden within this theme.

## Handoff and validation

Only `mini-apps/09-blueprint/theme.css` and this document are authored here. PostCSS parsed all 222 rules; selector checks found no unscoped rules and all 22 required palette/bridge tokens are present. Static palette contrast checks pass: ink on surface 15.43:1, muted on raised 7.97:1, faint on raised 5.66:1, action ink on accent 7.66:1, and danger on surface 8.90:1. These ratios cover the declared solid palette, not composited browser pixels.

Entry wiring, production build and browser verification belong to the main session as requested. This theme has not been independently certified by screenshots or physical-device testing. The main session should inspect catalog, product dialog, populated cart, profile and support at 320/390/768/1440 px, including focus and reduced-transparency states. Physical Telegram WebView safe areas, software keyboard and touch feel require a real device.
