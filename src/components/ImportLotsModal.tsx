import {ClipboardPaste, History, ListChecks, Trash2, X} from 'lucide-react';
import React, {useEffect, useMemo, useState} from 'react';
import {generateSafeId} from '../services/tenderService';
import {BLUEPRINT_LIMITS, ProjectItem, TenderRecord} from '../types';
import {formatMontant} from '../utils/bidCalculations';
import {formatShortDateFR} from '../utils/dateAndReminders';
import {
  ParsedLotEntry,
  formatParsedLotName,
  parseLotListText,
} from '../utils/lotListParser';
import {findPreviousMatchesForLot} from '../utils/projectHistory';

interface ImportLotsModalProps {
  isOpen: boolean;
  existingLots: ProjectItem[];
  allTenders?: TenderRecord[];
  currentTenderId?: string | null;
  onClose: () => void;
  onImportLots: (lots: ProjectItem[], mode: 'replace' | 'append') => Promise<void> | void;
}

export const ImportLotsModal: React.FC<ImportLotsModalProps> = ({
  isOpen,
  existingLots,
  allTenders = [],
  currentTenderId = null,
  onClose,
  onImportLots,
}) => {
  const [rawText, setRawText] = useState('');
  const [includeAffaire, setIncludeAffaire] = useState(false);
  const [mode, setMode] = useState<'replace' | 'append'>('replace');
  const [editableLots, setEditableLots] = useState<ParsedLotEntry[]>([]);
  const [duplicatesSkipped, setDuplicatesSkipped] = useState(0);
  const [truncatedCount, setTruncatedCount] = useState(0);
  const [clipboardError, setClipboardError] = useState('');
  const [saving, setSaving] = useState(false);

  const hasNonEmptyExisting = useMemo(
    () =>
      existingLots.length > 1 ||
      (existingLots.length === 1 && existingLots[0].name.trim().length > 0),
    [existingLots]
  );

  const historyByIdx = useMemo(() => {
    if (allTenders.length === 0 || editableLots.length === 0) return [];
    return editableLots.map((lot) =>
      findPreviousMatchesForLot(
        formatParsedLotName(lot, includeAffaire),
        currentTenderId,
        allTenders
      )
    );
  }, [allTenders, editableLots, includeAffaire, currentTenderId]);

  const repeatedCount = useMemo(
    () => historyByIdx.filter((m) => m.length > 0).length,
    [historyByIdx]
  );

  useEffect(() => {
    if (!isOpen) return;
    setRawText('');
    setEditableLots([]);
    setDuplicatesSkipped(0);
    setTruncatedCount(0);
    setClipboardError('');
    setSaving(false);
    setMode(hasNonEmptyExisting ? 'append' : 'replace');
  }, [isOpen, hasNonEmptyExisting]);

  const handleTextChange = (nextText: string) => {
    setRawText(nextText);
    setClipboardError('');
    const parsed = parseLotListText(nextText);
    setEditableLots(parsed.lots);
    setDuplicatesSkipped(parsed.duplicatesSkipped);
    setTruncatedCount(parsed.truncatedCount);
  };

  const handlePasteFromClipboard = async () => {
    setClipboardError('');
    try {
      const clip = await navigator.clipboard.readText();
      if (!clip.trim()) {
        setClipboardError('Le presse-papiers est vide.');
        return;
      }
      handleTextChange(clip);
    } catch {
      setClipboardError('Collez directement le texte dans la zone ci-dessous (appui long → Coller).');
    }
  };

  const handleUpdateLotIntitule = (idx: number, val: string) => {
    setEditableLots((prev) =>
      prev.map((item, i) => (i === idx ? {...item, intitule: val} : item))
    );
  };

  const handleRemoveParsedLot = (idx: number) => {
    setEditableLots((prev) => prev.filter((_, i) => i !== idx));
  };

  const handleConfirm = async () => {
    if (editableLots.length === 0) return;
    setSaving(true);
    try {
      const startNum =
        mode === 'append' && existingLots.length > 0
          ? Math.max(...existingLots.map((l) => l.number))
          : 0;

      const nextProjects: ProjectItem[] = editableLots
        .slice(0, BLUEPRINT_LIMITS.MAX_PROJECTS)
        .map((entry, idx) => ({
          id: generateSafeId('p'),
          number:
            mode === 'replace'
              ? Math.max(1, Math.min(999, entry.number || idx + 1))
              : Math.max(1, Math.min(999, startNum + idx + 1)),
          name: formatParsedLotName(entry, includeAffaire),
        }));

      await onImportLots(nextProjects, mode);
      onClose();
    } finally {
      setSaving(false);
    }
  };

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/60 backdrop-blur-sm sm:p-4">
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="import-lots-title"
        className="w-full max-w-2xl rounded-t-3xl sm:rounded-2xl bg-white border border-[#E2E5E0] max-h-[92vh] flex flex-col overflow-hidden"
      >
        <div className="sm:hidden w-10 h-1.5 bg-[#D4D9D4] rounded-full mx-auto mt-3" />

        <div className="flex items-center justify-between px-5 py-3.5 border-b border-[#ECEFEA]">
          <div>
            <h2 id="import-lots-title" className="text-base sm:text-lg font-bold text-[#181C1A]">
              Coller une liste de lots
            </h2>
            <p className="text-xs text-[#5C6660]">
              Collez le tableau du portail : chaque numéro de lot et son nom sont extraits automatiquement.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl text-[#5C6660] hover:bg-[#F6F7F5]"
            aria-label="Fermer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-4 sm:p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <button
              type="button"
              onClick={handlePasteFromClipboard}
              className="min-h-[42px] px-4 rounded-xl bg-[#0F4C3A] text-white text-xs sm:text-sm font-semibold hover:bg-[#0B3A2C] inline-flex items-center gap-2 transition-colors"
            >
              <ClipboardPaste className="w-4 h-4" />
              <span>Coller depuis le presse-papiers</span>
            </button>

            {rawText && (
              <button
                type="button"
                onClick={() => handleTextChange('')}
                className="min-h-[42px] px-3.5 rounded-xl border border-[#D4D9D4] text-xs font-semibold text-[#5C6660] hover:text-[#181C1A]"
              >
                Effacer le texte
              </button>
            )}
          </div>

          {clipboardError && (
            <p className="text-xs font-medium text-[#92400E] bg-[#FFFBEB] border border-[#F59E0B]/40 rounded-xl px-3.5 py-2">
              {clipboardError}
            </p>
          )}

          <textarea
            rows={5}
            value={rawText}
            onChange={(e) => handleTextChange(e.target.value)}
            placeholder={
              'Collez ici le tableau copié (ex :\nNum Lot\tC. Max...\n1\tB\n13202600715\tA.E.G Maison...\n2\tB\n...)'
            }
            className="w-full rounded-xl border border-[#D4D9D4] bg-[#FAFBF9] focus:bg-white focus:border-[#0F4C3A] p-3 text-xs sm:text-sm text-[#181C1A] font-mono-num focus:outline-none"
          />

          {editableLots.length > 0 && (
            <div className="space-y-3">
              <div className="rounded-xl bg-[#ECFDF5] border border-[#16A34A]/30 px-4 py-3 flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-xs sm:text-sm font-bold text-[#14532D]">
                  <ListChecks className="w-4 h-4 shrink-0" />
                  <span>
                    {editableLots.length} lot(s) détecté(s)
                    {duplicatesSkipped > 0 ? ` · ${duplicatesSkipped} doublon(s) ignoré(s)` : ''}
                    {truncatedCount > 0 ? ` · Limité à ${BLUEPRINT_LIMITS.MAX_PROJECTS} lots` : ''}
                  </span>
                </div>

                <label className="inline-flex items-center gap-2 text-xs font-semibold text-[#14532D] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={includeAffaire}
                    onChange={(e) => setIncludeAffaire(e.target.checked)}
                    className="w-4 h-4 accent-[#0F4C3A] rounded"
                  />
                  <span>Inclure N° Affaire</span>
                </label>
              </div>

              {hasNonEmptyExisting && (
                <div className="flex items-center gap-2 text-xs">
                  <button
                    type="button"
                    onClick={() => setMode('replace')}
                    className={`flex-1 min-h-[40px] px-3 rounded-xl font-semibold border transition-colors ${
                      mode === 'replace'
                        ? 'bg-[#0F4C3A] text-white border-[#0F4C3A]'
                        : 'bg-white text-[#181C1A] border-[#D4D9D4]'
                    }`}
                  >
                    Remplacer les lots ({existingLots.length})
                  </button>
                  <button
                    type="button"
                    onClick={() => setMode('append')}
                    className={`flex-1 min-h-[40px] px-3 rounded-xl font-semibold border transition-colors ${
                      mode === 'append'
                        ? 'bg-[#0F4C3A] text-white border-[#0F4C3A]'
                        : 'bg-white text-[#181C1A] border-[#D4D9D4]'
                    }`}
                  >
                    Ajouter à la suite
                  </button>
                </div>
              )}

              <div className="rounded-2xl border border-[#E2E5E0] divide-y divide-[#ECEFEA] max-h-64 overflow-y-auto">
                {editableLots.map((lot, idx) => {
                  const prevMatches = historyByIdx[idx] ?? [];
                  const bestPrev = prevMatches.find((m) => m.minAmount !== null) ?? prevMatches[0];
                  return (
                    <div key={`${lot.number}-${idx}`} className="p-2.5 bg-white space-y-1.5">
                      <div className="flex items-center gap-2">
                        <span className="text-xs font-extrabold text-[#0F4C3A] w-14 shrink-0 tabular-nums">
                          Lot {String(lot.number).padStart(2, '0')}
                        </span>
                        <input
                          type="text"
                          value={formatParsedLotName(lot, includeAffaire)}
                          maxLength={BLUEPRINT_LIMITS.MAX_PROJECT_NAME_LEN}
                          onChange={(e) => handleUpdateLotIntitule(idx, e.target.value)}
                          className="flex-1 min-w-0 min-h-[38px] rounded-lg border border-[#D4D9D4] px-2.5 text-xs sm:text-sm font-semibold text-[#181C1A] focus:outline-none focus:border-[#0F4C3A]"
                        />
                        <button
                          type="button"
                          onClick={() => handleRemoveParsedLot(idx)}
                          aria-label={`Retirer Lot ${lot.number}`}
                          className="min-h-[38px] min-w-[36px] flex items-center justify-center rounded-lg text-[#7A847E] hover:text-red-600 shrink-0"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                      {bestPrev && (
                        <div className="ml-16 rounded-lg bg-[#FFFBEB] border border-[#F59E0B]/40 px-2.5 py-1.5 text-[11px] font-semibold text-[#92400E] flex flex-wrap items-center gap-1.5">
                          <History className="w-3.5 h-3.5 text-[#B45309] shrink-0" />
                          <span>
                            Déjà vu (N° {bestPrev.tenderNumber} · le {formatShortDateFR(bestPrev.tenderDate)}) :
                          </span>
                          {bestPrev.minAmount !== null ? (
                            <span className="font-bold text-[#15803D] font-mono-num">
                              {bestPrev.winningContractorNames.join(' / ')} — {formatMontant(bestPrev.minAmount)}
                            </span>
                          ) : (
                            <span>aucun prix saisi auparavant</span>
                          )}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>

              {repeatedCount > 0 && (
                <div className="rounded-xl bg-[#FFFBEB] border border-[#F59E0B] px-3.5 py-2.5 text-xs font-bold text-[#92400E] flex items-center gap-2">
                  <History className="w-4 h-4 text-[#B45309] shrink-0" />
                  <span>
                    Attention : {repeatedCount} projet(s) de cette liste déjà consulté(s) auparavant.
                  </span>
                </div>
              )}
            </div>
          )}
        </div>

        <div className="p-4 border-t border-[#ECEFEA] bg-white flex items-center gap-3 pb-safe">
          <button
            type="button"
            disabled={saving || editableLots.length === 0}
            onClick={handleConfirm}
            className="flex-1 min-h-[48px] rounded-xl bg-[#0F4C3A] text-white font-semibold text-sm hover:bg-[#0B3A2C] disabled:opacity-50 transition-colors"
          >
            {saving
              ? 'Importation...'
              : editableLots.length > 0
                ? `Importer ${editableLots.length} lot(s)`
                : 'Collez une liste ci-dessus'}
          </button>
          <button
            type="button"
            onClick={onClose}
            className="min-h-[48px] px-5 rounded-xl border border-[#D4D9D4] text-[#181C1A] font-semibold text-sm"
          >
            Annuler
          </button>
        </div>
      </div>
    </div>
  );
};
