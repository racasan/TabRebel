import { getTuningDisplayLabels } from '../audio/guitarTuning';
import { formatPracticeDuration } from '../storage/libraryModel';
import type { ImportedTab, PracticeStats } from '../types/tab';

export interface ImportedTabInfoModuleProps {
  tab: ImportedTab;
  capo?: number;
  transpose?: number;
  practiceStats?: PracticeStats;
}

export function ImportedTabInfoModule({
  tab,
  capo = 0,
  transpose = 0,
  practiceStats,
}: ImportedTabInfoModuleProps) {
  const tuningLabels = getTuningDisplayLabels(tab.tracks[0]?.tuning);
  const tuningSummary = tuningLabels.slice().reverse().join(' ');

  return (
    <section className="current-tab-summary" aria-label="Current tab" data-module-id="imported-tab-info">
      <div className="current-tab-summary-main">
        <div>
          <p className="eyebrow">Now practicing</p>
          <h2>{tab.title}</h2>
        </div>
        <div className="current-tab-meta-badges">
          <span className="tab-meta-badge" title="String tuning (low to high)">
            Tuning: {tuningSummary}
          </span>
          {capo > 0 ? (
            <span className="tab-meta-badge accent">Capo {capo}</span>
          ) : null}
          {transpose !== 0 ? (
            <span className="tab-meta-badge accent">
              {transpose > 0 ? `+${transpose}` : transpose} st
            </span>
          ) : null}
          {practiceStats && practiceStats.sessionsCount > 0 ? (
            <span className="tab-meta-badge practice-stats-badge">
              Best {practiceStats.bestBpm} BPM · {formatPracticeDuration(practiceStats.totalPracticeMs)}
            </span>
          ) : null}
        </div>
      </div>
    </section>
  );
}
