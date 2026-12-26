import { useEffect, useRef, useState } from 'react';
import { ClipboardPaste, X } from 'lucide-react';
import type { GuitarProTrackChoice } from '../importers/guitarPro/guitarProImporter';

interface SupplementalTextDialogProps {
  title: string;
  text: string;
  onClose: () => void;
}

export function SupplementalTextDialog({ title, text, onClose }: SupplementalTextDialogProps) {
  const closeButtonRef = useRef<HTMLButtonElement>(null);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  useEffect(() => {
    closeButtonRef.current?.focus();

    function closeOnEscape(event: KeyboardEvent): void {
      if (event.key !== 'Escape') return;
      event.preventDefault();
      event.stopPropagation();
      onCloseRef.current();
    }

    window.addEventListener('keydown', closeOnEscape);
    return () => window.removeEventListener('keydown', closeOnEscape);
  }, []);

  return (
    <div className="dialog-backdrop" role="presentation">
      <section className="file-notes-dialog" role="dialog" aria-modal="true" aria-labelledby="file-notes-title">
        <header>
          <div>
            <p className="eyebrow">Original file text</p>
            <h2 id="file-notes-title">{title}</h2>
          </div>
          <button
            className="icon-button"
            ref={closeButtonRef}
            type="button"
            aria-label="Close file notes"
            onClick={onClose}
          >
            <X size={18} />
          </button>
        </header>
        <pre>{text.trim() || 'No additional text was found in this file.'}</pre>
      </section>
    </div>
  );
}

interface PasteTabDialogProps {
  initialText?: string;
  errorMessage?: string | null;
  onCancel: () => void;
  onSubmit: (rawText: string, customTitle: string) => void;
}

const PASTE_TAB_PLACEHOLDER = [
  'e|---------0-----------0-----|',
  'B|-------1---1-------1---1---|',
  'G|-----2-------2---2-------2-|',
  'D|---2-----------2-----------|',
  'A|-0-------------------------|',
  'E|---------------------------|',
].join('\n');

export function PasteTabDialog({
  initialText = '',
  errorMessage = null,
  onCancel,
  onSubmit,
}: PasteTabDialogProps) {
  const [title, setTitle] = useState('');
  const [rawText, setRawText] = useState(initialText);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const onCancelRef = useRef(onCancel);
  onCancelRef.current = onCancel;

  useEffect(() => {
    textareaRef.current?.focus();

    function closeOnEscape(event: KeyboardEvent): void {
      if (event.key !== 'Escape') return;
      event.preventDefault();
      event.stopPropagation();
      onCancelRef.current();
    }

    window.addEventListener('keydown', closeOnEscape);
    return () => window.removeEventListener('keydown', closeOnEscape);
  }, []);

  return (
    <div className="dialog-backdrop" role="presentation">
      <section
        className="paste-tab-dialog"
        role="dialog"
        aria-modal="true"
        aria-labelledby="paste-tab-title"
      >
        <header>
          <div>
            <p className="eyebrow">Quick import</p>
            <h2 id="paste-tab-title">Paste ASCII Tab</h2>
          </div>
          <button
            className="icon-button"
            type="button"
            aria-label="Close paste tab dialog"
            onClick={onCancel}
          >
            <X size={18} />
          </button>
        </header>
        <form
          className="paste-tab-form"
          onSubmit={(event) => {
            event.preventDefault();
            onSubmit(rawText, title);
          }}
        >
          <label className="paste-tab-field">
            <span>Title (optional)</span>
            <input
              maxLength={120}
              placeholder="e.g. Blues Riff in E"
              type="text"
              value={title}
              onChange={(event) => setTitle(event.currentTarget.value)}
            />
          </label>
          <label className="paste-tab-field">
            <span>Six-string ASCII tab</span>
            <textarea
              placeholder={PASTE_TAB_PLACEHOLDER}
              ref={textareaRef}
              rows={10}
              spellCheck={false}
              value={rawText}
              onChange={(event) => setRawText(event.currentTarget.value)}
            />
          </label>
          {errorMessage ? (
            <p className="paste-tab-error" role="alert">{errorMessage}</p>
          ) : null}
          <footer>
            <button className="secondary-action" type="button" onClick={onCancel}>
              Cancel
            </button>
            <button
              className="primary-action"
              disabled={rawText.trim().length === 0}
              type="submit"
            >
              <ClipboardPaste size={16} />
              Load tab
            </button>
          </footer>
        </form>
      </section>
    </div>
  );
}

interface KeyboardShortcutDialogProps {
  onClose: () => void;
}

const KEYBOARD_SHORTCUTS = [
  { keys: ['Space'], description: 'Play or pause' },
  { keys: ['←'], description: 'Step backward' },
  { keys: ['→'], description: 'Step forward' },
  { keys: ['R'], description: 'Restart playback' },
  { keys: ['M'], description: 'Toggle the metronome' },
  { keys: ['['], description: 'Set the Tiny Loop start' },
  { keys: [']'], description: 'Set the Tiny Loop end' },
  { keys: ['Ctrl', 'V'], description: 'Paste an ASCII tab directly on Practice' },
];

export function KeyboardShortcutDialog({ onClose }: KeyboardShortcutDialogProps) {
  const closeButtonRef = useRef<HTMLButtonElement>(null);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  useEffect(() => {
    closeButtonRef.current?.focus();

    function closeOnEscape(event: KeyboardEvent): void {
      if (event.key !== 'Escape') return;
      event.preventDefault();
      event.stopPropagation();
      onCloseRef.current();
    }

    window.addEventListener('keydown', closeOnEscape);
    return () => window.removeEventListener('keydown', closeOnEscape);
  }, []);

  return (
    <div className="dialog-backdrop" role="presentation">
      <section
        aria-describedby="keyboard-shortcuts-description"
        aria-labelledby="keyboard-shortcuts-title"
        aria-modal="true"
        className="keyboard-shortcuts-dialog"
        role="dialog"
      >
        <header>
          <div>
            <p className="eyebrow">Quick reference</p>
            <h2 id="keyboard-shortcuts-title">Keyboard shortcuts</h2>
          </div>
          <button
            aria-label="Close keyboard shortcuts"
            className="icon-button"
            ref={closeButtonRef}
            type="button"
            onClick={onClose}
          >
            <X aria-hidden="true" size={18} />
          </button>
        </header>
        <p id="keyboard-shortcuts-description">
          Playback shortcuts work when practice content is available and focus is not in an editable control.
        </p>
        <dl className="keyboard-shortcut-list">
          {KEYBOARD_SHORTCUTS.map((shortcut) => (
            <div className="keyboard-shortcut-row" key={shortcut.description}>
              <dt>
                {shortcut.keys.map((key) => <kbd key={key}>{key}</kbd>)}
              </dt>
              <dd>{shortcut.description}</dd>
            </div>
          ))}
        </dl>
      </section>
    </div>
  );
}

interface GuitarProTrackDialogProps {
  choices: GuitarProTrackChoice[];
  fileName: string;
  onCancel: () => void;
  onSelect: (choice: GuitarProTrackChoice) => void;
}

export function GuitarProTrackDialog({
  choices,
  fileName,
  onCancel,
  onSelect,
}: GuitarProTrackDialogProps) {
  const firstChoiceRef = useRef<HTMLButtonElement>(null);
  const onCancelRef = useRef(onCancel);
  onCancelRef.current = onCancel;

  useEffect(() => {
    firstChoiceRef.current?.focus();
    function closeOnEscape(event: KeyboardEvent): void {
      if (event.key !== 'Escape') return;
      event.preventDefault();
      event.stopPropagation();
      onCancelRef.current();
    }
    window.addEventListener('keydown', closeOnEscape);
    return () => window.removeEventListener('keydown', closeOnEscape);
  }, []);

  return (
    <div className="dialog-backdrop" role="presentation">
      <section
        className="guitar-pro-track-dialog"
        role="dialog"
        aria-modal="true"
        aria-labelledby="guitar-pro-track-title"
        aria-describedby="guitar-pro-track-description"
      >
        <header>
          <div>
            <p className="eyebrow">Guitar Pro import</p>
            <h2 id="guitar-pro-track-title">Choose a guitar track</h2>
          </div>
          <button className="icon-button" type="button" aria-label="Close track selection" onClick={onCancel}>
            <X size={18} />
          </button>
        </header>
        <p id="guitar-pro-track-description">
          {fileName} contains multiple compatible guitar parts. Choose the part to practice.
        </p>
        <div className="guitar-pro-track-list">
          {choices.map((choice, index) => (
            <button
              className="guitar-pro-track-choice"
              key={choice.id}
              onClick={() => onSelect(choice)}
              ref={index === 0 ? firstChoiceRef : undefined}
              type="button"
            >
              <strong>Track {choice.sourceTrackNumber}: {choice.name}</strong>
              <span>Tuning: {choice.tuning.join(' ')} · {choice.noteCount} notes</span>
            </button>
          ))}
        </div>
        <footer>
          <button type="button" onClick={onCancel}>Cancel</button>
        </footer>
      </section>
    </div>
  );
}
