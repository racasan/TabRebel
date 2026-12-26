const TAB_LINE_LABEL_PATTERN = /^\s*([A-Ga-g](?:#|b)?)(\s*)\|/;

export interface StickyStringLabelRow {
  label: string;
  prefixLength: number;
  body: string;
}

export function getStickyStringLabelRows(text: string): StickyStringLabelRow[] {
  return text.split('\n').map((line) => {
    const match = line.match(TAB_LINE_LABEL_PATTERN);

    if (!match) {
      return { label: '', prefixLength: 0, body: line };
    }

    return {
      label: match[1],
      prefixLength: match[0].length,
      body: line.slice(match[0].length),
    };
  });
}
