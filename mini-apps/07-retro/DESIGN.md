# Retro

Dark 1970s record-store typography translated into a working Telegram clothing shop. Espresso fields, warm offwhite lettering, amber prices, and rounded outlines carry the identity. Mode: Operate. The supplied direction is fixed; no random direction draw or additional concept round was needed for this delegated theme.

## Palette and type

| Role | Value | Use |
| --- | --- | --- |
| Ground | `#191310` | Entire page and inset form fields |
| Surface | `#251c17` | Catalogue cards, cart summary, account panels, sheets |
| Raised | `#362920` | Empty media and selected neutral controls |
| Ink | `#f4e9d6` | Headings, product names, main content |
| Muted / faint | `#cbb9a0` / `#b5a28b` | Descriptions, counts, helper text |
| Amber | `#e6a65e` | Prices, primary actions, focus and current selection |
| Brass | `#d8bc88` | Secondary emphasis through the compatibility `--purple` token |
| Danger | `#f0a093` | Existing errors and destructive states |

Manrope Variable remains the body and interface face. The already available Cinzel Variable is used only for the centered store name, with a strong 760 weight and tight tracking. Main page headings use Manrope 800; catalogue prices use tabular figures, amber, and weight 800. The store name and all functional copy remain supplied by the application.

## Composition and material

The delivery control stays on the left, the store name at the exact header center, and support on the right. Narrow headers use a 44px delivery icon to reserve the central name area. Categories form a centered, intrinsically sized group of individually outlined capsules above search; long category sets scroll within that group.

Catalogue cards are open, with one rounded brown media field and no outer border or panel. The name, description, amber price, and 44px add control sit below it; flexible information areas align card bottoms when copy varies. Existing tags sit at the lower left of media, clear of the top-right favorite control. This removes redundant nested outlines.

The four navigation destinations appear as four separate floating capsules. Each has a smoked espresso glass fill, a brass edge, and a restrained shadow belonging to its floating position. The active capsule uses a warmer brown, amber edge, and amber icon. The shared moving lens is hidden because each existing button carries its own selected state. No tab is added or reordered.

Sheets have 32px rounded corners on desktop and 28px upper corners on phones. Cart, checkout, profile, referral, support, and order history use the same brown material and outlined controls. Inputs use 16px text, error borders remain visible, and existing disclosures and recovery actions remain intact. Primary actions use amber with dark espresso text.

## Responsive contract

| Viewport | Catalogue | Gutters | Navigation |
| --- | --- | --- | --- |
| 320px | Two columns, 12px gap; compact text and wrapping price row | 14px | Four separate capsules, 4px gap |
| 390px | Two columns, 12px gap; 1:1.2 media | 18px | Four capsules, 6px gap |
| 768px | Three columns, 16px gap | 28px | Centered 496px group, 8px gap |
| 1440px | Four columns, 22px gap in a 1160px frame | Equal centered margins | Centered 496px group, 8px gap |

Page, dock, and sheets retain the existing Telegram/device safe-area variables. Page padding reserves room for the floating navigation. The cart keeps a summary column at wide sizes and stacks at the existing mobile breakpoint. At 320px cart rows reserve a separate reachable remove control. Long field values keep the base wrapping behavior.

## Integration and verification

Every rule is scoped to `:root[data-style="retro"]`. The sheet defines all requested color/material tokens and the six bridges: `--action-ink`, `--control-radius`, `--card-radius`, `--dock-radius`, `--brand-font`, and `--brand-weight`. Load it after the base and shared theme layer. Shared hardcoded-color normalization remains the main session's responsibility.

Reduced transparency, increased contrast, and missing backdrop-filter support use solid brown navigation. Keyboard focus is amber; hover refinements are limited to fine pointers. The theme adds no motion and preserves the base reduced-motion behavior.

Only `theme.css` and this `DESIGN.md` belong to this change. No components, data, images, branding SVGs, banners, slogans, or additional copy are introduced. Existing decorative background and cobra are suppressed for this theme. Base product truth and interaction behavior remain inherited.

Static validation confirms valid PostCSS syntax, complete selector scoping, and all 22 required tokens/bridges. The six text colors over each of the three solid page surfaces reach at least 5.69:1 contrast; action text over amber reaches 8.27:1. These are token calculations, not measurements of composited browser pixels. The main session owns HTML wiring, build, integrated tests, and rendered checks at 320/390/768/1440. Physical Telegram WebView, touch feel, keyboard, and safe-area behavior require device validation; they are not certified by this theme-only work.
