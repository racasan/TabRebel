# TabRebel

**TabRebel** is a six-string guitar tab practice workbench for Windows desktop (Electron) and the web. Import ASCII and Guitar Pro tabs, flip tab orientation to match how you look down at your guitar, follow notes on an interactive fretboard, loop tricky passages with automatic speed ramping, practice scales, and browse chord diagrams.

![TabRebel Demo](docs/demo-playback.gif)

*([Watch HD MP4 version](docs/demo-playback.mp4))*

## Download (Windows — No Node.js Required)

Grab the latest pre-built Windows release from the **[GitHub Releases page](https://github.com/racasan/TabRebel/releases/latest)**:

- **`TabRebel-Setup.exe`** — Standard Windows installer.
- **`TabRebel-v0.1.15-win32-x64-portable.zip`** — Portable build (unzip and run `TabRebel.exe`, no installation needed).

> **Updating?** Import your Guitar Pro files again and press **Save to library** to get their repeats, bends, slides, hammer-ons, vibrato, and harmonics. Coming from v0.1.0, export a library backup first and read the [v0.1.1 notes](CHANGELOG.md#011---2026-12-26): v0.1.0 cannot correctly read a library that a newer version has saved.

> **Windows SmartScreen note:** Pre-built Windows releases of TabRebel are currently unsigned. On first launch, Windows Defender SmartScreen may display *"Windows protected your PC"*. Click **More info → Run anyway** to start the app, or build directly from source below.

## Screenshots

### Practice Mode — Drop D Tuning, Flipped TabRebel View & Capo Bar
![TabRebel Practice View (Light Mode)](docs/screenshot-practice-light.png)

### Dark Theme — Arpeggio Practice & Onion-Skin Lookahead
![TabRebel Practice View (Dark Mode)](docs/screenshot-practice-dark.png)

### Tiny Loops — Focused Looping, Speed Ramp & Named Saved Loops
![TabRebel Tiny Loops View](docs/screenshot-tiny-loops.png)

## Features

- **Tab Import & Quick Start**
  - Built-in **original starter riffs** (*12-Bar Blues Groove*, *Arpeggio Etude in Am*, and *Drop D Riff Study*) so you can start practicing right away.
  - **Paste ASCII tab** directly via the *Paste ASCII tab* button or `Ctrl+V` on the Practice page.
  - Supports six-string ASCII tabs (`.txt`, `.tab`, `.text`) including alternate and open tunings. Palm mute marks such as `P.M.----|` or a single `M` above or below the strings are played.
  - Supports Guitar Pro files (`.gp3`, `.gp4`, `.gp5`, `.gpx`, `.gp`) with multi-track selection when a file contains multiple compatible six-string guitar parts.
  - Reads Guitar Pro rests, ties, muted notes, tempo and time-signature changes, and capo.
  - Reads Guitar Pro bends (with releases), slides, hammer-ons, pull-offs, vibrato, harmonics, tapping, trills, palm muting, and grace notes, and writes them in the tab, as in `5h7`, `7/9`, `7b9r7`, `7b9r7b9` for a bend that is released and bent again, `7~` (`7~~` for wide vibrato), `T12`, and `5tr7`. Natural harmonics are written `<12>`, and artificial, pinch, tap, semi, and feedback harmonics `[5]`. Palm-muted notes are marked above the strings, as in `P.M.----|`, and so are tremolo bar moves in semitones, as in `bar -12` for an octave dive and `bar -2 0` for a dip. Other techniques are not imported yet.
  - Practice playback follows Guitar Pro repeats, first and second endings, and jumps such as D.C. al Fine. In ASCII tabs it follows repeat signs such as `|:` and `:|`, counts such as `x4`, endings such as `|1.` and `|2.`, and the same jumps. Endings, counts, and jumps are shown above the tab and included in exports.
  - Supports Windows **"Open With"** and opening tab files directly from Explorer or the command line.
  - Rejects invalid files safely without replacing your currently loaded tab.
- **Tab Display, Orientation & Export**
  - Switch between **Normal** and flipped **TabRebel** string order (low E on top).
  - Export your current Normal or flipped TabRebel view as a clean `.txt` file, or **Print / Save as PDF** with print-optimized formatting.
  - Choose between traditional dashed strings or continuous solid lines.
  - Stationary paged auto-scroll with optional onion-skin lookahead (1–4 upcoming steps).
  - Left-click any playable fret number in Tab Display or marker on Guitar Neck to preview the note.
- **Interactive Guitar Neck & Alternate Tunings**
  - True **alternate tuning** support for both fretboard display and audio playback (Drop D, Eb, Open G, Guitar Pro track tunings, etc.).
  - **Capo (Frets 0–12)** and **Transpose (-6 to +6 semitones)** with a live capo bar on the fretboard and real-time pitch shifting.
  - **Left-handed neck mode** (mirrors the fretboard horizontally across Practice, Tiny Loops, and Scales).
  - Fixed-size six-string neck with **Player** and **Audience** views and automatic `0–12` / `13–24` fret paging.
  - Names the techniques of the notes that are playing, such as **Palm mute** or **Hammer-on**, next to the neck and in Tab Display.
  - Compact **B / G / T** (Both / Guitar Neck / Tab) view switcher in Play Control on desktop.
- **Technique-Aware Playback, Audio & Metronome**
  - Low-latency polyphonic **Synthetic Pluck** AudioWorklet with expressive synthesis for **bends**, **slides**, **hammer-ons / pull-offs**, **vibrato**, **natural harmonics**, and **ghost notes** written in ASCII tabs, and for bends, slides, hammer-ons, pull-offs, vibrato, and all harmonics from Guitar Pro files.
  - Optional bundled CC0 **FreePats Clean Electric** guitar SoundFont. It follows bends, slides, vibrato, and harmonics, and plays hammer-ons, pull-offs, and taps without the sound of the pick.
  - Independent Web Audio metronome with count-in bars and phase-preserving mute/unmute. It follows Guitar Pro time signatures and tempo changes.
  - Tempo adjustment (`-1`, `+1`, `1/2`, `1/4`, reset) with live playback scaling.
- **Tiny Loops, Named Loops & Speed Ramp**
  - Loop by **1 Bar**, **2 Bars**, **Phrase**, **Section**, keyboard markers (`[` / `]`), or mouse-dragged **Custom** marquee selection.
  - **Named Saved Loops** per song — save, recall, and delete custom loop regions inside your library.
  - Presentation-only timeline pan/zoom navigator.
  - Optional **Speed Ramp** to automatically increase tempo after a chosen number of loop repetitions up to a target ceiling.
- **Library, Practice Journal, Scales & Chords**
  - Local saved-tab library with search, **All / Recent / Favorites** views, tuning info, optional source file path notes, and saved playback position restoration.
  - Automatic **Practice Journal & Tempo History** per saved song (tracks total practice time, best BPM, and session count).
  - **Export Backup (.json)**, **Import Backup**, and two-step **Clear Library** controls.
  - **Scales** generator (Run, Thirds, Sequence) with playback and fretboard visualization.
  - **Chords** reference browser organized by key families and chord variants.
  - Light and dark themes with full preference persistence and one-click **Reset defaults**.

## Keyboard Shortcuts

Press `?` in the app header at any time to view the shortcut reference:

| Key | Action |
| --- | --- |
| `Space` | Play or pause |
| `←` / `→` | Step backward / forward |
| `R` | Restart playback |
| `M` | Toggle metronome |
| `[` / `]` | Set Tiny Loops start / end boundary |
| `Ctrl+V` | Paste an ASCII tab directly on Practice |

## Roadmap

See [CHANGELOG.md](CHANGELOG.md) for what has changed, and [ROADMAP.md](ROADMAP.md) for planned features (including USB / MIDI foot pedal support) and experimental future ideas.

## Development

### Prerequisites

- Node.js 22.13 or newer and npm

### Install Dependencies

```bash
npm install
```

### Run Web App Locally

```bash
npm run dev
```

### Run Windows Desktop App (Electron)

```bash
npm run desktop:dev
```

### Run Tests & Checks

```bash
npm test
npm run desktop:check
npm run build
```

### Build Windows Desktop Executables

Package the unpacked Windows x64 application (`out/TabRebel-win32-x64/TabRebel.exe`):

```bash
npm run desktop:package
```

Build the Windows Squirrel installer (`out/make/squirrel.windows/x64/TabRebel-Setup.exe`):

```bash
npm run desktop:make
```

## License & Third-Party Credits

- **TabRebel** is released under the [0BSD License](LICENSE).
- The optional bundled Clean Electric guitar SoundFont is derived from the CC0 1.0 Public Domain [FreePats FSBS Electric Guitar Clean #1](https://freepats.zenvoid.org/ElectricGuitar/clean-electric-guitar.html) SoundFont. See `src/assets/soundfonts/freepats-clean/` for full provenance and patch notes.
