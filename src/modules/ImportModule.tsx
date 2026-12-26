import { ClipboardPaste, FolderOpen, Import, Save } from 'lucide-react';

export interface ImportModuleProps {
  hasTab: boolean;
  message: string;
  onFile: (file: File) => void;
  onChooseFile?: () => void;
  onOpenPasteDialog?: () => void;
  onSave: () => void;
}

export function ImportModule({
  hasTab,
  message,
  onFile,
  onChooseFile,
  onOpenPasteDialog,
  onSave,
}: ImportModuleProps) {
  const dropHandlers = {
    onDragOver: (event: React.DragEvent<HTMLElement>) => {
      event.preventDefault();
    },
    onDrop: (event: React.DragEvent<HTMLElement>) => {
      event.preventDefault();
      const file = event.dataTransfer.files[0];
      if (file) void onFile(file);
    },
  };
  const chooserContent = (
    <>
      <FolderOpen size={28} />
      <span>Choose or drop tab file</span>
    </>
  );

  return (
    <section className="panel import-panel" data-module-id="import">
      <div className="panel-title">
        <Import size={18} />
        <h2>Import</h2>
      </div>
      {onChooseFile ? (
        <button className="drop-zone" type="button" onClick={onChooseFile} {...dropHandlers}>
          {chooserContent}
        </button>
      ) : (
        <label className="drop-zone" {...dropHandlers}>
          <input
            type="file"
            accept=".txt,.tab,.text,.gp3,.gp4,.gp5,.gpx,.gp"
            onChange={(event) => {
              const file = event.target.files?.[0];
              if (file) void onFile(file);
              event.currentTarget.value = '';
            }}
          />
          {chooserContent}
        </label>
      )}
      {onOpenPasteDialog ? (
        <button
          className="secondary-action import-paste-button"
          type="button"
          onClick={onOpenPasteDialog}
        >
          <ClipboardPaste size={15} />
          Paste ASCII tab
        </button>
      ) : null}
      <p className="helper-text">{message}</p>
      <button className="primary-action" type="button" onClick={onSave} disabled={!hasTab}>
        <Save size={16} />
        Save to library
      </button>
    </section>
  );
}
