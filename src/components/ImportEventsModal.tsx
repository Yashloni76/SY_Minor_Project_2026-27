import React, { useEffect, useRef, useState } from 'react';
import { FileJson, Upload, X } from 'lucide-react';
import { useDefects } from '../hooks/useAppHooks';
import { useAppContext } from '../providers/AppDataProvider';
import type { ImportSummary } from '../types/roadsense';

export const ImportEventsModal: React.FC = () => {
  const { importModalOpen, setImportModalOpen, permissions, addToast } = useAppContext();
  const { importEvents, isImporting } = useDefects();
  const [summary, setSummary] = useState<ImportSummary | null>(null);
  const [errorMsg, setErrorMsg] = useState('');
  const dialogRef = useRef<HTMLDivElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (!importModalOpen) return;
    setSummary(null);
    setErrorMsg('');
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setImportModalOpen(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [importModalOpen, setImportModalOpen]);

  if (!importModalOpen) return null;

  const processText = async (rawText: string, format: 'json' | 'csv') => {
    setErrorMsg('');
    try {
      const res = await importEvents({ rawText, format });
      setSummary(res.summary);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to parse file.');
    }
  };

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const ext = file.name.toLowerCase().endsWith('.csv') ? 'csv' : 'json';
    const text = await file.text();
    await processText(text, ext);
    if (fileInputRef.current) fileInputRef.current.value = '';
  };

  const handleLoadSample = async () => {
    setErrorMsg('');
    try {
      const res = await fetch('/sample-events.json');
      if (!res.ok) throw new Error('Could not load /sample-events.json');
      const text = await res.text();
      await processText(text, 'json');
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Failed to fetch sample events.';
      setErrorMsg(msg);
      addToast('error', msg);
    }
  };

  return (
    <div
      className="fixed inset-0 z-[900] bg-slate-900/55 flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="import-events-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) setImportModalOpen(false);
      }}
    >
      <div
        ref={dialogRef}
        className="w-full max-w-lg bg-light-surface-bright dark:bg-dark-surface-bright border border-light-outline-variant dark:border-dark-outline-variant rounded-md shadow-xl p-6 space-y-4"
      >
        <div className="flex items-center justify-between">
          <div>
            <h2 id="import-events-title" className="font-title text-[16px] font-semibold">
              Import road defect events
            </h2>
            <p className="text-[12px] text-light-on-surface-variant dark:text-dark-on-surface-variant">
              Upload JSON or CSV matching the RoadSense v2 DefectRecord schema
            </p>
          </div>
          <button
            type="button"
            onClick={() => setImportModalOpen(false)}
            aria-label="Close import dialog"
            className="p-1.5 rounded text-light-outline hover:text-light-on-surface"
          >
            <X className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>

        {!permissions.canImportData ? (
          <p className="text-[13px] p-3 rounded bg-light-error-container dark:bg-dark-error-container text-light-on-error-container dark:text-dark-on-error-container">
            Engineer or Admin permissions are required to import detection batches.
          </p>
        ) : (
          <>
            <div className="border-2 border-dashed border-light-outline-variant dark:border-dark-outline-variant rounded-md p-5 text-center space-y-3 bg-light-surface-container-low/50 dark:bg-dark-surface-container-low/50">
              <Upload className="w-6 h-6 mx-auto text-light-primary dark:text-dark-primary" aria-hidden="true" />
              <div className="space-y-1">
                <label
                  htmlFor="import-file-input"
                  className="inline-block px-3.5 py-1.5 rounded bg-light-primary dark:bg-dark-primary text-light-on-primary dark:text-dark-on-primary font-label text-[12px] font-medium cursor-pointer hover:opacity-95"
                >
                  {isImporting ? 'Validating...' : 'Choose JSON or CSV file'}
                </label>
                <input
                  ref={fileInputRef}
                  id="import-file-input"
                  type="file"
                  accept=".json,.csv,application/json,text/csv"
                  onChange={handleFileChange}
                  disabled={isImporting}
                  className="sr-only"
                />
                <p className="text-[12px] text-light-on-surface-variant dark:text-dark-on-surface-variant">
                  Duplicates by ID or within your configured merge radius &amp; 24h window are merged automatically.
                </p>
              </div>
              <div className="pt-1">
                <button
                  type="button"
                  onClick={handleLoadSample}
                  disabled={isImporting}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-bright dark:bg-dark-surface-bright font-label text-[12px] font-medium hover:bg-light-surface-container-low dark:hover:bg-dark-surface-container-low"
                >
                  <FileJson className="w-3.5 h-3.5 text-accent-teal" aria-hidden="true" />
                  Import bundled /sample-events.json (30 records)
                </button>
              </div>
            </div>

            {errorMsg && (
              <p
                role="alert"
                className="text-[12px] px-3 py-2 rounded bg-light-error-container dark:bg-dark-error-container text-light-on-error-container dark:text-dark-on-error-container"
              >
                {errorMsg}
              </p>
            )}

            {summary && (
              <div className="rounded-md border border-light-outline-variant dark:border-dark-outline-variant p-3.5 space-y-2 text-[13px]">
                <p className="font-title font-semibold text-[14px]">Import validation report</p>
                <div className="grid grid-cols-3 gap-2 text-center">
                  <div className="p-2 rounded bg-light-status-repaired-container dark:bg-dark-status-repaired-container text-light-on-status-repaired-container dark:text-dark-on-status-repaired-container">
                    <div className="font-mono text-[16px] font-semibold tabular-nums">
                      {summary.importedCount}
                    </div>
                    <div className="text-[11px] font-label">Imported</div>
                  </div>
                  <div className="p-2 rounded bg-light-status-confirmed-container dark:bg-dark-status-confirmed-container text-light-on-status-confirmed-container dark:text-dark-on-status-confirmed-container">
                    <div className="font-mono text-[16px] font-semibold tabular-nums">
                      {summary.duplicateCount}
                    </div>
                    <div className="text-[11px] font-label">Duplicates skipped</div>
                  </div>
                  <div className="p-2 rounded bg-light-error-container dark:bg-dark-error-container text-light-on-error-container dark:text-dark-on-error-container">
                    <div className="font-mono text-[16px] font-semibold tabular-nums">
                      {summary.invalidRows.length}
                    </div>
                    <div className="text-[11px] font-label">Invalid rows</div>
                  </div>
                </div>
                {summary.invalidRows.length > 0 && (
                  <div className="max-h-32 overflow-y-auto border-t border-light-outline-variant dark:border-dark-outline-variant pt-2 space-y-1 text-[12px] font-mono">
                    {summary.invalidRows.slice(0, 8).map((row, idx) => (
                      <p key={idx} className="text-light-error dark:text-dark-error">
                        Row {row.rowNumber}
                        {row.id ? ` (${row.id})` : ''}: {row.reason}
                      </p>
                    ))}
                  </div>
                )}
              </div>
            )}
          </>
        )}

        <div className="flex justify-end">
          <button
            type="button"
            onClick={() => setImportModalOpen(false)}
            className="px-3.5 py-1.5 rounded border border-light-outline-variant dark:border-dark-outline-variant font-label text-[12px] font-medium"
          >
            Done
          </button>
        </div>
      </div>
    </div>
  );
};
