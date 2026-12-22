# Туман / Fog Maze

The playable scene leads this page. One viewport contains the shared title/preferences header, a compact run toolbar, the fog maze, and its attached movement/marker dock. There are no lower presentation sections. Mode: Operate. ENERGY 2 / RHYTHM 1 / MOTION 1 for the interface; lantern flicker, dust, and movement belong to gameplay.

The user explicitly requested a substantial replacement of the narrow page and pale green wrapper. This direction was applied directly within the subagent's app-only boundary. The scene remains the visual identity: stone corridors, warm lantern light blocked by walls, luminous marks, and a complete-map reveal after winning. The latest owner request adds a more ominous tone: cold mineral darkness, sparse suspended dust and a restrained ember flame, while the lantern mask remains the only source of discoverable maze geometry.

## Composition

- The app uses the full viewport, with 20 px side margins on desktop, 16 px at tablet widths, and 8 px on phones. At 320 × 740 the field is 304 × 464 and the phone dock is 148 px high. At 1440 × 1000 the current browser capture measures a 1112 × 864 game field and a 288 px control dock. A 390 × 568 short-phone check retains a 292 px field and keeps the 148 px dock inside the viewport.
- The toolbar shows the actual state, map dimensions, time, steps, settings, and seed sharing. Text labels accompany the two disclosure controls above 800 px; below that they retain named icons and 44 px targets.
- Settings and seed sharing open over the scene rather than extending the page. Native named details are exclusive; opening one pauses the game. Escape closes it and returns focus to its trigger. A second Escape can resume the paused game.
- Movement sits above markers in the desktop dock. The 132 px joystick retains four 44 px buttons and captured-pointer dragging. Desktop headings name both groups; a short note explains wall occlusion and marker visibility. On phones, the joystick stays left while marker type, placement/removal, and count stack to its right; explanatory dock copy stays hidden to protect usable space.
- Sound and active-game Pause remain inside the scene. Start/Resume sits at its lower center. Action feedback appears within the scene. Win results replace the dock without a long page below.

## Visual choices and purpose

- Neutral stone shell: dark `#191a18`, surface `#252622`, text `#efeee5`; light `#dedbd1`, surface `#d0ccc0`, text `#302f28`. It removes the old green page treatment and lets the illuminated scene carry the color.
- Warm selection/action colors relate to the lantern: dark selection `#e4bd7b` with `#281d0c` text, light selection `#57462d` with `#fff6e6` text. Selected controls also have an inset underline so state has a shape cue.
- The scene remains nearly black in both themes because unknown passages must stay hidden. Cold charcoal haze, blurred mineral traces, and sparse stone-colored specks are drawn in four bands outside the map rectangle; they carry no navigational information and cannot alter hidden-cell pixels. Warm ember light stays inside the occlusion mask. Wide-screen cells can grow to 112 px so the actual scene scales with its larger viewport; phone scale and LOS rules remain the same.
- A dim watcher silhouette can appear on an open, line-of-sight-visible corridor cell beyond the player. It is decorative only; the candidate is selected from visible floor cells, and the wall-occlusion mask remains unchanged.
- Manrope stays for readable bilingual controls and continuity with the portfolio. The title is 20–21 px, controls 13–14 px, secondary information 12–13 px. Numbers are tabular.
- Buttons use 4 px corners; only the movable joystick center is round. The single panel shadow explains its position above the game. No decorative panels, artwork, badges, or ornamental copy were added.
- Hover is limited to a precise pointer. Selected hover retains its foreground/background pair. Focus is visible; the canvas outline sits 3 px inside the clipped scene. Reduced motion stops inactive/optional visual motion.

## Behavior and verification

Generation, wall occlusion, arrow/cross marks, deterministic share codes, route reveal, audio guidance, persistence, keyboard input, touch input, and theme/locale preservation remain functional. One discrete input produces one cell; holding a key no longer invokes a timed repeat. Touch direction taps remain discrete, while joystick dragging steps only when entering a new direction. The added dock headings and help are locally bilingual and do not require shared translation changes.

Run `node .qa/check.mjs --isolated` for app-scoped TypeScript, production build, engine and browser scenarios. Run `node .qa/theme-locale.mjs --dev` for the live route, or omit `--dev` to test `.qa/dist`. The matrix checks ready/settings/sharing views, exclusive panels, viewport-fitting dock, hover, focus, active preference changes, translated error states, wins, dock-copy visibility at desktop/mobile widths, and a short phone viewport. The isolated check also samples the watcher cell and wall-occluded floors. Latest results and captures are in `.qa/`; details and limits are in `ANTI-SLOP.md`.
