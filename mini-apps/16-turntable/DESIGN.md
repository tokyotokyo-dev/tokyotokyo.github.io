---
name: Turntable
colors:
  dark-ground: "#171717"
  dark-mixer: "#222222"
  dark-ink: "#ededed"
  light-ground: "#f5f5f5"
  light-mixer: "#eaeaea"
  light-ink: "#202020"
  label-a: "#dfb970"
  label-b: "#95bdcf"
typography:
  title:
    fontFamily: "Manrope Variable, system-ui, sans-serif"
    fontSize: "20px"
    fontWeight: 600
    lineHeight: 1.4
    letterSpacing: "-0.025em"
rounded:
  control: "4px"
  waveform: "2px"
spacing:
  control-gap: "6px"
  phone-column-gap: "16px"
  tablet-column-gap: "32px"
  desktop-deck-gap: "22px"
---

# Turntable

## Overview

Operate. ENERGY 2 / RHYTHM 2 / MOTION 1. Two working records define the instrument. On wide screens the shared mixer sits in the channel between the platters; on narrower screens it moves beneath both deck transports. The records stay complete and dominant at every width.

## Decisions

- **Color:** graphite, silver and neutral signal surfaces keep hardware and controls legible in both themes; amber A and blue B identify their source on the labels, deck names and waveform playheads.
- **Type:** local Manrope keeps English and Russian track names readable in compact control spaces; tabular figures keep the live positions, times and rates aligned.
- **Space:** deck controls follow their own signal path, while the mixer occupies the open center gap on desktop and follows both transports on smaller screens.
- **Layout:** two equal decks mirror one another around a narrow shared mixer, making the two sources and their shared mix obvious at a glance.
- **Material:** silver platter rims, strobe ticks, spindle, black record grooves, tonearm, cartridge and stylus make the record surface itself the scratch control without adding an outer hardware frame.
- **Signal:** PCM peak bars sit directly under each record; an independently colored playhead identifies the current position before cue, play and pause controls.
- **Density:** four performance pads form a compact two by two bank in the desktop mixer; they return to one horizontal row when the mixer spans the tablet layout.
- **Responsive order:** at desktop width each deck owns half the canvas and the central mixer sits between them. At tablet and phone widths both decks stay side by side, the mixer follows transport, and pitch/filter and upload stay with their source deck.

## Typography and content

The app uses the existing local Manrope face. Track names are 20px on desktop, 18px on tablet and 14px on phones. Control labels are 12–13px, state values and file guidance are 11–12px. Live time, pitch and playback rate use tabular numerals. User filenames keep their original language and extension; a shortened visible line retains the complete DOM text and title.

## Shapes and states

Records are circular because they are rotary controls. The platter has a brushed metal rim, a black grooved disc, printed source label, spindle and a tonearm assembly. The waveform is a shallow dark well; the pitch and filter controls share the waveform's deck alignment. Controls have 4px corners and the waveform has 2px corners. There is no external chassis, floating card shadow or decorative glow.

The waveform bars come from decoded PCM. The playhead follows the signed audio reader; reverse scratching uses the same live position as forward playback. The transparent native seek range retains its keyboard behavior and visible focus state. Record rotation follows touch or pointer input while scratching and audio position after release. Cue, pitch/filter reset, equal-power crossfader, pads, upload, loop restore, preferences, error recovery and keyboard scratching retain their existing behaviors.

Reduced motion removes cosmetic transitions. Record movement remains transport feedback, and Pause stops it. Loading and disabled states remain visible during file reads. Invalid audio reports an error and preserves the previous loop. Theme and language changes do not recreate the audio engine.

## Reference comparison and current verification

The OpenPencil reference is `tab-2` / `891430442:9` (“Turntable”), frame `Turntable dual deck interface`, 1440×840. Its measured composition is retained: the A/B records are each 390×390 at y=154; the 208×266 shared mixer sits between them; each 442×56 PCM waveform follows its platter; transport and per-deck pitch/filter follow the waveform. In the fresh 1440px browser capture, the records are 390×390 at y=159, waveforms are 442×56 at y=569, and the 208×264 mixer is centered at x=616, y=296.5. The 5px vertical offset is the app’s header/grid spacing; the content order and relationships match. The OpenPencil reference page was inspected and left unchanged because its composition is the intended target.

At 390px, both records stay in one row at 175×175 with 16px between them; each waveform is 175×44 directly below its own record and each transport remains with that deck. The mixer follows both transports. Pitch, filter and upload remain independently available for A and B. The full-page phone capture is 390px wide with document scroll width 390px.

Latest scoped browser verification: `node .qa/check.mjs --local --appearance` passed strict TypeScript, 30 functional/audio/geometry assertions, 16 appearance × locale × viewport combinations, four preference/interaction sets and zero runtime errors. The appearance suite now explicitly checks paused/playing state labels in both languages. In the latest run reverse scratching moved A from 4.46165s to 3.05575s over 49,343 reverse frames, reached −2.8986×, and produced 0.451028 measured reverse-block RMS. WAV upload changed the decoded waveform and played; high-pass changed measured output; invalid upload retained the prior loop. Keyboard scratch, pad shortcuts, range/reset operation, simultaneous two-record touch plus crossfader, and theme/language changes during playback were exercised by the scoped suite.

Fresh reduced-motion captures, opened and visually inspected after the final code change:

- `.qa/final-captures/desktop-1440-dark-en.png`: both complete 390px records, center mixer, separate PCM waveforms and deck controls; the visible paused state reads “Paused”.
- `.qa/final-captures/phone-390-light-ru.png`: no horizontal overflow, both 175px records and all controls visible; the visible state reads “На паузе”.

The same run measured minimum visible text contrast of 5.09:1 across the 16 combinations. The browser appearance suite checks 44px touch targets, no clipping, contrast, focus, keyboard and language/appearance changes. Reduced-motion preference was enabled on both fresh captures; cosmetic transitions are suppressed while functional record transport remains available. These are desktop Chrome/Playwright checks, not physical-device or Telegram WebView validation. Existing limits remain: browser codec support, 40MB/10-minute file ceiling, at most two decoded channels, uploaded files held in memory, pitch changes speed and frequency together, and physical output/latency/headphone behavior unverified.
