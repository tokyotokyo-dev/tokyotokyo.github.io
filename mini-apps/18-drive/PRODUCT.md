# Night Drive

<!-- impeccable:product-schema 1 -->

## Platform

web

## Stack

React, strict TypeScript, Canvas 2D, existing Vite and React dependencies from `base`. Standalone portfolio app, not a store.

## Product Purpose

Playable top-down driving arcade for the approved mini-app portfolio: three parking challenges and two drift courses.

## Users

Portfolio visitors using a phone, Telegram WebView or a desktop browser. Russian interface with the app's own title, Night Drive. These facts come from the implementation brief; no separate user interview was conducted in this scoped subagent assignment.

## Capabilities and Constraints

- Parking: full vehicle inside an oriented bay, correct heading, stopped for 0.85 seconds. Two tasks require reverse entry.
- Drift: score only while moving along the marked course with controlled slip. Collisions reset the combo. Finish after a circuit through all gates or 45 seconds.
- Pointer wheel on the left; independent gas and brake holds on the right. Gear switch for parking and handbrake for drift. WASD/arrows and Space as keyboard alternatives.
- Pause on hidden document/window blur, clear held inputs, restart and select any level.
- Versioned, validated local records. Browser storage only.
- Changes and QA artifacts belong exclusively to `mini-apps/18-drive/`. No publication or global/peer app builds.

## Brand Commitments

Own title `Night Drive`. Nighttime wet asphalt, top-down car in white/teal, orange cones, warm headlights, physical tire marks and bounded smoke. Large actual playfield and substantial touch controls. No store naming hooks, dashboard cards, nested outlined panels, kickers or long introductory copy.

## Evidence on Hand

Actual browser captures in `.qa/screenshots/`; pure physics tests in `.qa/physics.mjs`; Playwright flows in `.qa/check.mjs`. Physical Telegram WebView and real-device touch feel remain unverified.
