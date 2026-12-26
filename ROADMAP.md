# TabRebel Roadmap & Future Ideas

This document tracks planned features and experimental ideas for future versions of **TabRebel**.

---

## Next Up: Tablet-First Web App (PWA) & GitHub Pages

Goal: Make **TabRebel** instantly usable in any browser and installable offline as a full-screen Progressive Web App (PWA) on Android tablets, iPads, and desktops — using the same single codebase without maintaining a separate Capacitor app.

### Phase 1 — Installable Offline PWA on GitHub Pages
- [ ] Configure Vite base path (`./` or `/TabRebel/` for GitHub Pages) in `vite.config.ts` for the web build only. Electron's `vite.renderer.config.ts` re-exports that file, so the desktop build must keep its own base path.
- [ ] Generate PNG app icons (`192×192`, `512×512`, maskable, Apple touch icon) from `assets/icon.svg` into `public/icons/`.
- [ ] Add `public/manifest.webmanifest` (`display: "standalone"`) and PWA meta tags in `index.html`.
- [ ] Add an offline Service Worker caching the app shell and lazily caching the 10 MB FreePats SoundFont on first use.
- [ ] Add `.github/workflows/deploy-pages.yml` to automatically build and publish `dist/` to GitHub Pages (`https://racasan.github.io/TabRebel/`), and link it from `README.md`.

### Phase 2 — Tablet & Music-Stand UX Polish
- [ ] **Screen Wake Lock (`navigator.wakeLock`):** Keep the tablet display awake automatically while playback is running.
- [ ] **Collapsible Sidebar & "Music Stand" Fullscreen Mode:** Tuck the sidebar into a slide-over drawer on tablet widths (`≤ 1100px`) and add a one-tap fullscreen toggle so the Guitar Neck and flipped Tab Display get 100% width.
- [ ] **Touch-Friendly Controls & Tap-to-Loop:** Enable the `B / G / T` view switcher on web/tablet, enlarge touch targets (`44–48px`) for coarse pointers, and add tap buttons for **Set Loop Start (`[`)** and **Set Loop End (`]`)** in Tiny Loops.
- [ ] **Phone Safety Net (`< 700px`):** Default narrow screens to single-pane Tab view with a gentle landscape tip for the fretboard.

---

## Planned Hardware & Practice Integrations

### 1. USB / MIDI Foot Pedal Support (Web MIDI API)
- Connect standard USB / MIDI foot controllers (e.g. PageFlip, AirTurn, Boss, generic 2–4 button MIDI pedals) directly through Chromium's Web MIDI API — zero native drivers required.
- Bind pedal switches to hands-free practice actions:
  - Play / Pause
  - Restart current loop
  - Tap tempo / slow down by 5%
  - Toggle metronome
  - Jump between saved loops for the current song
- *Status:* Planned once physical pedal hardware is available for end-to-end testing.

---

## Experimental & "Boil-the-Ocean" Ideas

### 2. Live Microphone "Wait Mode" (Real-Time Pitch Detection)
- Listen to an acoustic or electric guitar through the microphone or an audio interface using a low-latency `AudioWorklet` pitch detector (YIN / autocorrelation).
- Pause the playback cursor on each note until you play the right pitch on your guitar, then automatically advance to the next step.
- Highlight intonation accuracy (flat / sharp / spot-on) right on the fretboard.

### 3. Adaptive "Flow State" Speed Ramp
- Combine **Wait Mode** / audio onset accuracy with **Tiny Loops Speed Ramp**:
  - Automatically bump tempo by +2–5% only after you nail a loop cleanly multiple times in a row.
  - Gently step tempo down by -5% when missed notes or timing slips cluster in a tricky bar.

### 4. 3D First-Person "Chin-POV" Guitar Neck
- Optional WebGL / Three.js 3D guitar neck rendered from the exact perspective of looking down over the fretboard from your own shoulder/chin.
- Physically accurate string perspective, depth cues, glowing fret markers, and animated string vibration on active notes.

### 5. Algorithmic Fingering Optimizer ("Tab Doctor")
- Analyze imported ASCII and Guitar Pro tabs (many of which contain awkward or physically impossible fret stretches) using a dynamic-programming hand-position solver.
- Offer a one-click **"Optimize Fingerings"** toggle that re-maps notes to equivalent pitches on adjacent strings to minimize hand travel and uncomfortable stretches, while preserving original pitch and timing.

### 6. Audio Backing-Track Sync with Pitch-Preserving Time-Stretch
- Drop an `.mp3` / `.wav` backing track alongside a tab and pin beat markers to sync playback.
- Slow down the tab and the real audio backing track together (e.g., to 65% speed) without shifting pitch, using a WebAssembly / Web Audio phase-vocoder or SoundTouch time-stretcher.

### 7. Webcam "Fretting-Hand Mirror"
- Optional corner picture-in-picture webcam feed (mirrored horizontally) right beside the Guitar Neck module so you can check wrist angle, thumb placement, and finger economy without looking away from the tab.
