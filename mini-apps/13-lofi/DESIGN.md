# Lo-fi Lab

## Design direction

Mode: Operate. Six tracks share one sixteen-step timeline for building and listening to a short lo-fi loop. The pattern leads; playback sits above it, with one mixer and the sound settings immediately below. Amber notes and the playhead show musical state.

## Visual decisions

- **Color:** white and graphite surfaces keep the editable note pattern legible in both room light and low light. Amber is reserved for active notes and the playhead so it carries one musical meaning. Neutral controls and outlines stay distinct from the active-note state.
- **Type:** the bundled Manrope includes Cyrillic. Track names, step rulers, counters, and mixer readouts use 12 px or larger type. Names stay on one line without ellipsis; their note counts remain separate and readable.
- **Spacing:** 44 px minimum step and control targets preserve touch editing. Small gaps keep each track and its notes in one scanline; larger separators distinguish playback, pattern, mix, and output tasks.
- **Layout:** the desktop grid exposes all sixteen steps. Its 128 px name/count column and the absence of a second mix rail leave more width for the pads. The six-row mixer below is open by default on desktop, alongside harmony and ambience. Below 1100 px, a single keyboard-accessible “Микшер” / “Mixer” disclosure holds those same six sets of volume, M and S controls. There is only one volume readout and one set of M/S buttons per track. Mixer names match the grid and retain the same order. Phones show four steps per bank, tablets eight, and desktops sixteen, preserving 44 px targets. Beat and step rulers use the same columns and gap as the tracks. A bank selection changes only the visible range.
- **Motion:** only user-started playback advances the playhead. The explicit Play/Pause control stops it; `prefers-reduced-motion` is respected.

## Starting pattern and sound

The default is 78 BPM, 24% swing, the `Am7 · Fmaj7 · Dm7 · Em7` harmony, and 26 active notes. Kick starts on 1, 7, 9, and 15; snare on 5 and 13; hi-hat on 1, 3, 5, 7, 9, 11, 13, and 15; percussion on 8 and 16; bass on 1, 4, 7, 9, 12, and 15; keys on 1, 5, 9, and 13. Active-hit counts are computed from the editable pattern.

The mixer directly changes the live instrument GainNodes and the mix used by offline WAV export. Muting preserves a track's saved volume; solo isolates the selected instruments. Harmony, rain and vinyl levels, haptics, reset, share, and stereo WAV export keep their existing behavior. Locale/theme changes preserve the pattern and active playback.

## Finding 5: remove redundant implementation detail

The 9 December audit identified fixed synthesis recipes and duplicate volume/M/S state around the desktop grid. Recipes, their tooltips and the read-only mix rail are removed at every width. They offered no editable sound parameter. The oscillators, noise sources, filters and timing in `audio.ts` stay intact. Grid labels no longer repeat mute/solo state with strike-through; that state is shown on the buttons that change it. The musical grid remains the main work surface.

No artwork, decorative track cards, or help layer was added. The only new UI text is “Микшер” / “Mixer”, rendered locally so the shared translation files remain outside this change.

## Verification

The app-specific `.qa/check.mjs` and `.qa/states.mjs` run against the parent's development server with `PORTFOLIO_TEST_URL=http://127.0.0.1:5180/mini-apps/13-lofi/`. No root build/check belongs to this scoped change. The functional suite retains the existing 96-step, bank/keyboard, storage/share, live audio, and PCM WAV assertions, replacing assertions only for intentionally removed markup. Live volume/mute/solo tests inspect the real six GainNodes during playback. The visual matrix covers RU/EN, light/dark and 320/390/768/1440 px, with separate open-mixer captures and focus/hover states. Results and fresh images are in `.qa/artifacts/`; the current scoped review is `.qa/FINDING-5.md`. Physical speaker output, Telegram WebView, and device vibration remain outside Chromium verification.
