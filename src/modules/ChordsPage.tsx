import { useState } from 'react';
import { Hand } from 'lucide-react';
import {
  CHORD_KEY_OPTIONS,
  getChordKeyOption,
  getChordsForBrowser,
  type ChordBrowserKey,
  type ChordBrowserView,
} from '../chords/chordLibrary';
import { ChordDiagramCard } from './ChordDiagramModule';
import { SegmentedControl } from './ViewPlayControlModule';

export function ChordsPage() {
  const [selectedKey, setSelectedKey] = useState<ChordBrowserKey>('C');
  const [browserView, setBrowserView] = useState<ChordBrowserView>('family');
  const selectedOption = getChordKeyOption(selectedKey);
  const diagrams = getChordsForBrowser(selectedKey, browserView);
  const browserTitle = browserView === 'family'
    ? `Chords in the key of ${selectedOption.label}`
    : `${selectedOption.label} chord variants`;

  return (
    <section className="page-panel chords-page">
      <div className="page-title">
        <div>
          <p className="eyebrow">Chord reference</p>
          <h2>Guitar Chords</h2>
        </div>
        <Hand size={22} />
      </div>

      <section className="chord-browser-controls" aria-label="Chord browser controls">
        <label className="chord-key-control">
          Key or root
          <select
            aria-label="Key or root"
            value={selectedKey}
            onChange={(event) => setSelectedKey(event.currentTarget.value as ChordBrowserKey)}
          >
            {CHORD_KEY_OPTIONS.map((option) => (
              <option value={option.id} key={option.id}>{option.label}</option>
            ))}
          </select>
        </label>
        <SegmentedControl
          label="Browse"
          value={browserView}
          options={[
            { value: 'family', label: 'Chords in key' },
            { value: 'variants', label: 'Chord variants' },
          ]}
          onChange={(value) => setBrowserView(value as ChordBrowserView)}
        />
      </section>

      <section className="chord-browser-results" aria-labelledby="chord-browser-title">
        <div className="chord-browser-heading">
          <div>
            <p className="eyebrow">Standard tuning</p>
            <h3 id="chord-browser-title">{browserTitle}</h3>
          </div>
          <span>{diagrams.length} shapes</span>
        </div>
        <div className="chord-browser-grid" aria-live="polite">
          {diagrams.map((diagram) => <ChordDiagramCard diagram={diagram} key={diagram.id} />)}
        </div>
      </section>

      <aside className="chord-legend" aria-label="How to read chord diagrams">
        <strong>How to read the diagrams</strong>
        <span><b>O</b> Play the string open</span>
        <span><b>×</b> Do not play the string</span>
        <span><b>1–4</b> Left-hand finger</span>
        <span><i aria-hidden="true" /> Barre across the connected strings</span>
      </aside>
    </section>
  );
}
