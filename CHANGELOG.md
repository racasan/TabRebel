# Changelog

## 0.1.15 - 2026-12-27

To get the new bend marks for Guitar Pro files already in your library, import the file again and press **Save to library**. Do the same for ASCII tabs with quarter-tone bends that are released.

### Added

- Bends from Guitar Pro files show every release and new bend in the tab, such as `7b9r7b9` for a bend that is released and bent again.

### Fixed

- Quarter-tone bends with a release in ASCII tabs, such as `7b8½r7`, no longer play the release as a new note, and bend by the written amount.

## 0.1.14 - 2026-12-27

For Guitar Pro files already in your library that have bends or tremolo bar moves with a return in the middle, import the file again and press **Save to library**.

### Fixed

- Clean Electric no longer skips small parts of a note, heard as tearing, when the note before it ends at an unlucky moment.
- Tremolo bar moves from GPX files that return to rest in the middle and move away again show and play that return.
- Bends from GP5, GPX, and GP files that are released and bent again play the release in the middle.

## 0.1.13 - 2026-12-27

### Added

- The Guitar Neck names the techniques of the notes that are playing, such as `Palm mute`, like the Tab Display does.

## 0.1.12 - 2026-12-27

For Guitar Pro files already in your library that have trills, grace notes, wide vibrato, or tremolo bar moves, import the file again and press **Save to library**. Do the same for ASCII tabs with single `M` marks.

### Added

- A single `M` above or below the strings of an ASCII tab is a palm mute, also as `M M M` or `M----`. Letters for the picking hand, such as `P I M A`, are left alone.
- Wide vibrato from Guitar Pro files moves the pitch further than slight vibrato, and is written `7~~` in the tab.
- Tremolo bar marks show every turn of the bar, as in `bar -2 +1 -12`, instead of only the furthest point and the end.

### Fixed

- Trills from Guitar Pro 6 and newer files (`.gpx` and `.gp`) play at their written speed instead of always as 16th notes.
- Grace notes from Guitar Pro 6 and newer files last as long as the file says. Several in a row share that time equally.
- Long trills keep sounding on Synthetic Pluck instead of fading after the first few notes. Each note after the first is struck softly, like a hammer-on.
- Tremolo bar dives from GP5, GPX, and GP files that stop on the way down also stop when played.

## 0.1.11 - 2026-12-26

For ASCII tabs already in your library that have `D.S.S.` or `Double Coda` marks, import or paste the tab again and press **Save to library**.

### Added

- Practice playback follows `D.S.S.` and `Double Coda` jumps in ASCII tabs, such as `D.S.S. al Fine` and `D.C. al Double Coda`. They need a `Double Segno` or a `To Double Coda` and `Double Coda` in the tab. TabRebel also reads `Coda 2`, `2nd Coda`, `Segno Segno`, and the doubled signs `§§` and `⊕⊕`.
- Clean Electric plays hammer-ons, pull-offs, tapped notes, and notes reached by a grace note bend a little softer and without the sound of the pick. Tabs already in your library do not need to be imported again for this.

### Fixed

- A line with only `%` signs above an ASCII tab is no longer used as its title.
- Clean Electric no longer plays some notes on the lower strings up to 40 ms late. The recordings had silence before the pick.

## 0.1.10 - 2026-12-26

For ASCII tabs already in your library, import or paste the tab again and press **Save to library** to get their jumps. Do the same with Guitar Pro files to see their jump marks.

### Added

- Practice playback follows jumps in ASCII tabs: `D.C.`, `D.S.`, `al Fine`, `al Coda`, `To Coda`, `Coda`, and `Segno`, and the signs `§` and `⊕`. The marks can be above, below, or behind a line of tab, or on a line of their own. After a jump, each repeat plays once with its last ending, as in Guitar Pro files.
- Jump marks are shown above the tab and included in `.txt` exports, for ASCII and Guitar Pro tabs.
- A warning when a jump has nowhere to go, such as `D.C. al Fine` without a `Fine`. The tab then plays as written.

### Fixed

- In ASCII tabs, a repeat with a third ending no longer gets mixed up with an earlier repeat that has only two. In v0.1.9, such tabs played bars in the wrong order.

### Known gaps

- `D.S.S.` and `Double Coda` jumps play in Guitar Pro files, but not in ASCII tabs.

## 0.1.9 - 2026-12-26

For ASCII tabs already in your library, import or paste the tab again and press **Save to library** to get their repeats. Do the same with Guitar Pro files to see their endings and repeat counts.

### Added

- Practice playback follows repeats in ASCII tabs:
  - Repeat signs such as `|:` and `:|`, or `*`, `o`, or `.` beside the barline on the two middle strings. Without an opening sign, the repeat starts at the beginning of its line of tab, or after the previous repeat in that line.
  - Counts such as `x4`, `3x`, or `play 3 times`, behind, above, or below a line of tab. The count is how often the part is played in total.
  - Counts in section headings, such as `Verse (x2)`, which repeat everything up to the next heading.
  - Endings above the strings, such as `|1.` and `|2.`, `1.____`, or `1st ending`.
- Endings and repeat counts are shown above the tab and included in `.txt` exports, for ASCII and Guitar Pro tabs. An exported tab with repeats and endings plays the same when you import it again.
- A warning when a count could mean more than one thing. That part then plays as written.

### Fixed

- A line of tab followed by words, such as `| repeat 3 times`, no longer makes TabRebel skip that whole section.
- The first character after the string names, such as an opening repeat sign, is no longer mostly hidden.

### Known gaps

- Jumps such as D.C. and D.S. are not followed in ASCII tabs. They play in Guitar Pro files, but are not shown with the tab or included in exports.

## 0.1.8 - 2026-12-26

For ASCII tabs already in your library, import or paste the tab again and press **Save to library** to get their palm muting.

### Added

- Palm mute marks in ASCII tabs play on both guitar sounds. TabRebel reads `P.M.` or `PM`, alone or followed by dashes or dots, as in `P.M.----|`, on a line directly above or below the strings. A mark without dashes mutes only the notes right under it. When a mark touches the tab lines on both sides, it belongs to the ones below it.

### Fixed

- Above notes that stand close together, a single palm mute mark is written `PM`, so it no longer reaches over the next note.
- An ASCII tab that starts with a palm mute mark no longer gets that mark as its title.

## 0.1.7 - 2026-12-26

For Guitar Pro songs already in your library, import the file again and press **Save to library** to get these grace note bends.

### Added

- Grace notes in GP3, GP4, and GP5 files that bend into their main note play the bend on both guitar sounds. The tab shows them as `5b7`: fret 5 is bent up until it sounds like fret 7. A grace note marked to bend into the same or a lower fret plays without the bend.

### Fixed

- A bend written on a grace note in a GPX or GP file plays again. In 0.1.6 the note stayed at its starting pitch, or jumped straight to the bent one when it was held into the main note.

## 0.1.6 - 2026-12-26

For Guitar Pro songs already in your library, import the file again and press **Save to library** to get their grace notes with the right timing.

### Added

- Grace notes in GP3 and GP4 files are imported and play just before their main note. In the tab they stand close to it, as in `5h7` or `5-7`. Grace notes in newer Guitar Pro files are drawn the same way.
- Grace notes in GP3, GP4, and GP5 files play at the length stored in the file: a 32nd, 24th, or 16th note.

### Fixed

- A grace note on the first beat of a newer Guitar Pro file plays before its main note, instead of at the same moment.
- A grace note after a very short note in a newer Guitar Pro file no longer hides one of the two in the tab.
- Grace notes on a chord in GP5 files play together, instead of one after another.
- On Clean Electric, the first note played after opening the app is no longer cut short. A grace note there could go missing.

### Known gaps

- A single grace note in a GPX or GP file always lasts a 32nd note, and each one is shorter when there are several in a row. Grace notes that bend into the main note play without the bend.

## 0.1.5 - 2026-12-26

For Guitar Pro songs already in your library, import the file again and press **Save to library** to get their palm muting, tapping, trills, and tremolo bar moves.

### Added

- Guitar Pro palm muting, tapping, and trills are imported and play on both guitar sounds. The tab shows tapping as `T12` and trills as `5tr7`, and marks palm-muted notes above the strings, as in `P.M.----|`. Exported `.txt` files and printed tabs include the marks.
- Guitar Pro tremolo bar dives, dips, and pull-ups are imported and play on both guitar sounds. They are marked above the strings in semitones: `bar -12` is a dive of an octave, and `bar -2 0` goes down two and back.
- Trills written as `5tr7` in ASCII tabs play as trills. Before, the second number played as a note of its own.

### Fixed

- Printed tabs are black on white. Before, solid string lines and notes selected for a loop were almost invisible on paper, and the tab lines turned dark when backgrounds were printed. Bar numbers also line up with their bars.

### Known gaps

- Trills in Guitar Pro 6 and newer files always play as 16th notes. GP4 and GP5 trills play at their written speed.
- `P.M.` marks in ASCII tabs are not read, so those notes ring normally.
- Clean Electric plays tapped notes, hammer-ons, and pull-offs as picked notes.
- Tremolo bar marks show how far the bar goes and where it ends. Moves with more turns play in full.
- Slight and wide vibrato sound the same.
- Grace notes in GP3 and GP4 files are left out.
- Repeats in ASCII tabs play once.

## 0.1.4 - 2026-12-26

For Guitar Pro songs already in your library, import the file again and press **Save to library** to get their vibrato and harmonics.

### Added

- Guitar Pro vibrato and harmonics are imported and play at their real pitch. The tab shows vibrato as `7~`, natural harmonics as `<12>`, and artificial, pinch, tap, semi, and feedback harmonics as `[5]`.
- The Clean Electric sound plays vibrato, from both ASCII tabs and Guitar Pro files.

### Fixed

- Clean Electric no longer goes silent on notes beyond its recorded range, such as frets 23 and 24 on the high E string, high harmonics, and strings tuned below B.
- The first note after opening a song on Synthetic Pluck plays with its bend, slide, or vibrato, instead of as a plain note.

### Known gaps

- Slight and wide vibrato sound the same, and vibrato on a tied note covers the whole note.
- GP3 files do not say where an artificial harmonic is touched. It plays an octave above its fret.
- Clean Electric plays hammer-ons and pull-offs as picked notes.
- Guitar Pro palm muting, tapping, trills, and tremolo bar dives are not imported.
- Grace notes in GP3 and GP4 files are left out.
- Repeats in ASCII tabs play once.

## 0.1.3 - 2026-12-26

### Added

- The Clean Electric sound plays bends and slides, from both ASCII tabs and Guitar Pro files, with the same timing as Synthetic Pluck. Songs saved with v0.1.2 do not need to be imported again.

### Known gaps

- Clean Electric does not play vibrato, and it plays hammer-ons and pull-offs as picked notes.
- The Guitar Pro and ASCII gaps listed under 0.1.2 still apply.

## 0.1.2 - 2026-12-26

For Guitar Pro songs already in your library, import the file again and press **Save to library** to get the additions below.

### Added

- Guitar Pro bends, slides, hammer-ons, and pull-offs are imported. The tab shows them the usual way, as in `5h7`, `7/9`, and `7b9r7`, and Synthetic Pluck plays them. Bends follow the timing in the file, including releases, bends held from the start, and quarter tones.
- Practice playback follows Guitar Pro repeats, alternate endings, and jumps such as D.C., D.S., and Coda. Repeated sections are marked with `*` in the tab. Tiny Loops still loops the bars you choose as printed.

### Fixed

- A loop that holds a single note no longer goes silent after one pass.

### Known gaps

- Guitar Pro vibrato, harmonics, palm muting, tapping, trills, and tremolo bar are not imported. Those notes play as plain notes.
- Grace notes in GP3 and GP4 files are left out.
- The Clean Electric sound does not play bends or slides.
- Repeats in ASCII tabs play once.

## 0.1.1 - 2026-12-26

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

### Known gaps

- Repeats are not followed. A repeated section plays once, in both Guitar Pro and ASCII tabs.
- Guitar Pro bends, slides, hammer-ons, vibrato, and other playing techniques are not imported. Those notes play as plain notes.

## 0.1.0 - 2026-12-26

First public release.
