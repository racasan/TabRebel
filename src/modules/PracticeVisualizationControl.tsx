import { SegmentedControl } from './ViewPlayControlModule';

export type PracticeVisualization = 'both' | 'neck' | 'tab';

export const DEFAULT_DESKTOP_PRACTICE_VISUALIZATION: PracticeVisualization = 'both';

export function PracticeVisualizationControl({
  value,
  allowBoth = false,
  compact = false,
  label = 'Practice display',
  onChange,
}: {
  value: PracticeVisualization;
  allowBoth?: boolean;
  compact?: boolean;
  label?: string;
  onChange: (value: PracticeVisualization) => void;
}) {
  return (
    <section
      className={`practice-visualization-control${compact ? ' toolbar-compact' : ''}`}
      aria-label={`${label} selection`}
    >
      {!compact ? (
        <div>
          <strong>{label}</strong>
          <p>{allowBoth ? 'Show both or reduce playback work to one visualization.' : 'Show one playback visualization at a time.'}</p>
        </div>
      ) : null}
      <SegmentedControl
        compact
        label={label}
        value={value}
        options={[
          ...(allowBoth ? [{
            value: 'both',
            label: compact ? 'B' : 'Both',
            accessibleLabel: 'Both',
            title: 'Both',
          }] : []),
          {
            value: 'neck',
            label: compact ? 'G' : 'Guitar Neck',
            accessibleLabel: 'Guitar Neck',
            title: 'Guitar Neck',
          },
          {
            value: 'tab',
            label: compact ? 'T' : 'Tab',
            accessibleLabel: 'Tab',
            title: 'Tab',
          },
        ]}
        onChange={(nextValue) => onChange(nextValue as PracticeVisualization)}
      />
    </section>
  );
}
