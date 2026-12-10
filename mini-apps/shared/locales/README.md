# EN/RU copy and preferences

The portfolio keeps Russian source copy and translates standard interface strings at render time. Locale changes use `useSyncExternalStore`; they do not change React keys, reload the page, or remount an app. `portfolio:locale` and `portfolio:appearance` persist the selection. Same-origin storage events update other tabs and the store iframe. Russian is the initial locale when no preference is saved.

`translations.ts` combines the experience dictionaries, shared fragments, and four store interface dictionaries plus API error copy. The store coverage includes catalog and filters, cart, checkout and its recovery states, orders, profile and referrals, product editing and photo validation, access management, distributor codes, categories, FAQ editing, support settings, loyalty levels, and browser storage errors. Server error strings are translated only when rendered in the portfolio; the original server files and responses stay unchanged.

The localized JSX runtime translates direct string children, including arrays and Fragment text, and these string attributes: `aria-label`, `aria-valuetext`, `title`, `placeholder`, and `alt`. It never changes `value`, event handlers, URLs, IDs, keys, or custom component props. Each app subscribes through `useLocale` to rerender source copy when the selection changes. The portfolio Vite transform supplies the runtime to `base/src/*.tsx`; the base application's own build is independent.

## User data boundaries

Add `data-localize={false}` or `translate="no"` to the specific DOM element that receives a user string. The marker preserves both its direct children and its attributes. It is local to that JSX element: descendants already created by their own JSX calls need their own boundary. Arbitrary store names, product text, category names, colors, sizes, measurements, FAQ answers, policy text, contact details, customer names, and uploaded file names must retain their original content even if they happen to equal a dictionary key.

Dynamic templates preserve their captured user strings. For example, `Товар «Настройки» сохранён.` becomes `Product “Настройки” saved.`. Templates mark only known interface captures for translation, such as an action label, a built-in scene, or a drum track. Spaces inside captured names are preserved. Unknown text and untouched Russian text retain their original whitespace.

Store categories and count forms are editable data. The stock `item`, `pair`, and `jacket` forms have English display rules, including `1 pair · 2 pairs · 5 pairs`; arbitrary custom units are preserved. The currency remains rubles. App and section titles have explicit Russian labels. Context distinguishes `Повторить` as Retry in the store and Redo in the pixel editor, and `Малый` as Snare in the drum machine and Small in the maze.

## Appearance

The store always keeps its own dark designs. `applyAppearance` checks the store URL, `data-style`, and `data-appearance-lock="dark"`. These markers also cover a dedicated store build served at `/`. Gallery and experience pages apply the saved appearance or the system preference, without modifying game/editor state.

The preferences layer also localizes the store document title suffix. A title observer handles the base App's later title assignment and the preview-name hook, changing only the system suffix between `: store` and the Russian equivalent. This does not alter the store name or modify the original App effect.

## Verification

Run `node scripts/translation-inventory.mjs --check` for the focused regression checks. On 2026-12-08 it passed 43 dynamic template cases and 25 runtime assertions. These cover the previous core upgrade matcher collision, store count previews, accessible actions, nested errors, preserved names and whitespace, protected element props, Fragment text, storage locale updates, store title suffixes, and store theme locking. `node base/node_modules/typescript/bin/tsc -p tsconfig.json --noEmit` passed after the changes.

A separate Chrome browser check against dev5180 confirmed `Your name: store`, renamed `Brand name: store`, Russian `Brand name — магазин`, and English again. The page retained its `performance.timeOrigin`, reported zero page errors, and stayed dark with a saved light preference. Final production screenshots remain part of the parent integration pass.

The same inventory tool recursively reads every experience source plus all `base/src` files, the local store transport/showcase, and the gallery. `--group store --missing` filters to residual Russian source records; `--json` includes file/line references and distinguishes literals, JSX text, complete templates, and template fragments. Residual source templates contain unevaluated `${expressions}` and are not runtime failures. Historical demo catalog names/descriptions and unused legacy settings are data, not interface omissions. Check actual rendered states with the parent's `verify-preferences.mjs` and `verify-store-language.mjs` after the final build.

The Russian preferences layer also translates built-in English music labels (drum tracks, sample pads, Swing, Pitch and Cue), including step and volume accessible names. Built-in audio titles, chord notation, file extensions and user filenames remain unchanged. The browser matrix checks these Russian labels as well as missing Cyrillic copy in English.

The parent owns browser screenshots, final full build/check, and protection markers in store components. This scoped pass did not edit CSS, backend files, app components, or the original base locale. Browser emulation does not verify a physical Telegram WebView.

Remaining boundary cases for integration: a generated fallback such as the blank category name `Новая категория` and the empty-photo name `новый товар` is indistinguishable from an actual user name in a flattened string. Localize the fallback where it is selected, while keeping real names protected. The shared templates deliberately preserve those captured names.

Scoped copy gate: factual source actions and recovery messages retain their meaning; English output in the dictionaries contains no Russian UI text; no assets, layout, colors, navigation, product promises, or fabricated claims were added. Visual layout and interaction verification belongs to the parent integration pass.
