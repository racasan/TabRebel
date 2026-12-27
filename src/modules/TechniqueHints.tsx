import type { TabNoteEvent } from '../types/tab';
import { getTechniqueHints } from '../utils/tabTechniques';

export function TechniqueHints({ activeNotes }: { activeNotes: TabNoteEvent[] }) {
  const hints = getTechniqueHints(activeNotes);
  const visibleHints = hints.length > 0 ? hints : ['No technique'];
  return (
    <section className="technique-hints" aria-label="Current playing techniques">
      {visibleHints.map((hint) => <span className={hints.length === 0 ? 'placeholder' : ''} key={hint}>{hint}</span>)}
    </section>
  );
}
