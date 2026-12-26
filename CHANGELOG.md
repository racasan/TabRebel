# Changelog

## Unreleased

These fixes are in the source code but not in the v0.1.0 download.

### Before you update

- Libraries and backups from v0.1.0 open normally. Once this version has saved your library, v0.1.0 can no longer read it correctly. Export a backup first if you might go back.
- Re-import Guitar Pro files you saved with v0.1.0 to get the corrected timing, tempo changes, capo, and barlines.

### Fixed

- **Library**
  - Different tabs could overwrite each other when saved.
  - One damaged saved tab could stop the library from opening. It is now skipped with a warning, and a copy is kept.
  - Importing a backup keeps the newer copy of a tab and combines its saved loops.
  - Practice time is saved when the window closes.
- **ASCII import**
  - Lines with symbols such as `=`, `^`, `*`, `s`, `r`, and `PM` are no longer dropped.
  - Double barlines and trailing repeat marks such as `x2` no longer throw off the bars.
  - Skipped sections and seven-string tabs are reported.
- **Guitar Pro import**
  - Rests, ties, overlapping voices, and muted notes keep their written timing.
  - Tempo changes, capo, and barlines are read from the file.
- **Playback and metronome**
  - The metronome no longer drifts away from the notes, and it follows tempo changes in Guitar Pro songs.
  - Play starts over after a tab ends, and pressing Play during a count-in works.
  - Leaving Tiny Loops no longer leaves looping switched on.
- **Files**
  - A slow import can no longer replace a newer one.
  - Files that cannot be opened or read show an error.
- **Sound, chords, and scales**
  - High notes on Synthetic Pluck are in tune.
  - Notes play while the Clean Electric sound is still loading.
  - The Bm(add9), G♯dim, and D♯dim shapes are correct.
  - Thirds and Sequence scale practice follow the scale in order.
  - The Guitar Neck shows notes in the right place when a capo is set.

### Changed

- Long tabs display and change loops much faster.
- Saved tabs take about half the storage space.

## 0.1.0 - 2026-12-26

First public release.
