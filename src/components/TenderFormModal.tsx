import {Bell, ClipboardPaste, History, ListChecks, X} from 'lucide-react';
import React, {useEffect, useMemo, useState} from 'react';
import {ALGERIA_WILAYAS, getWilayaByCode} from '../data/wilayas';
import {generateSafeId} from '../services/tenderService';
import {BLUEPRINT_LIMITS, ProjectItem, TenderRecord} from '../types';
import {getLocalTomorrowISO} from '../utils/dateAndReminders';
import {formatParsedLotName, parseLotListText} from '../utils/lotListParser';
import {findPreviousMatchesForLot} from '../utils/projectHistory';

interface TenderFormModalProps {
  isOpen: boolean;
  initialTender?: TenderRecord | null;
  allTenders?: TenderRecord[];
  ownerId: string;
  onClose: () => void;
  onSave: (tender: TenderRecord) => Promise<void> | void;
}

export const TenderFormModal: React.FC<TenderFormModalProps> = ({
  isOpen,
  initialTender,
  allTenders = [],
  ownerId,
  onClose,
  onSave,
}) => {
  const [tenderNumber, setTenderNumber] = useState('');
  const [tenderDate, setTenderDate] = useState(getLocalTomorrowISO());
  const [tenderTime, setTenderTime] = useState('10:00');
  const [wilayaCode, setWilayaCode] = useState('36');
  const [reminderEnabled, setReminderEnabled] = useState(true);
  const [pastedLotsText, setPastedLotsText] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!isOpen) return;
    setError('');
    setPastedLotsText('');
    if (initialTender) {
      setTenderNumber(initialTender.tenderNumber);
      setTenderDate(initialTender.tenderDate);
      setTenderTime(initialTender.tenderTime || '09:00');
      setWilayaCode(initialTender.wilayaCode || '36');
      setReminderEnabled(initialTender.reminderEnabled);
    } else {
      setTenderNumber('');
      setTenderDate(getLocalTomorrowISO());
      setTenderTime('10:00');
      setWilayaCode('36');
      setReminderEnabled(true);
    }
  }, [isOpen, initialTender]);

  const parsedPreview = useMemo(() => {
    if (initialTender || !pastedLotsText.trim()) return null;
    return parseLotListText(pastedLotsText);
  }, [initialTender, pastedLotsText]);

  const repeatedInPreviewCount = useMemo(() => {
    if (!parsedPreview || allTenders.length === 0) return 0;
    return parsedPreview.lots.filter(
      (l) => findPreviousMatchesForLot(l.intitule, null, allTenders).length > 0
    ).length;
  }, [parsedPreview, allTenders]);

  if (!isOpen) return null;

  const handlePasteClipboard = async () => {
    try {
      const text = await navigator.clipboard.readText();
      if (text.trim()) setPastedLotsText(text);
    } catch {
      // User can paste directly into textarea
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmedNumber = tenderNumber.trim();
    if (!trimmedNumber) {
      setError('Veuillez saisir le N° de la consultation');
      return;
    }
    if (!BLUEPRINT_LIMITS.DATE_PATTERN.test(tenderDate)) {
      setError('Veuillez choisir une date valide');
      return;
    }

    const wilaya = getWilayaByCode(wilayaCode);
    setSubmitting(true);
    setError('');

    try {
      const now = Date.now();
      const importedProjects: ProjectItem[] =
        !initialTender && parsedPreview && parsedPreview.lots.length > 0
          ? parsedPreview.lots.map((entry, idx) => ({
              id: generateSafeId('p'),
              number: Math.max(1, Math.min(999, entry.number || idx + 1)),
              name: formatParsedLotName(entry, false),
            }))
          : [{id: generateSafeId('p'), number: 1, name: ''}];

      const tender: TenderRecord = initialTender
        ? {
            ...initialTender,
            tenderNumber: trimmedNumber.slice(0, BLUEPRINT_LIMITS.MAX_TENDER_NUMBER_LEN),
            tenderDate,
            tenderTime: BLUEPRINT_LIMITS.TIME_PATTERN.test(tenderTime) ? tenderTime : '',
            wilayaCode: wilaya.code,
            wilayaName: wilaya.name,
            title: '',
            reminderEnabled,
            updatedAtMs: now,
          }
        : {
            id: generateSafeId('tender'),
            ownerId,
            tenderNumber: trimmedNumber.slice(0, BLUEPRINT_LIMITS.MAX_TENDER_NUMBER_LEN),
            tenderDate,
            tenderTime: BLUEPRINT_LIMITS.TIME_PATTERN.test(tenderTime) ? tenderTime : '',
            wilayaCode: wilaya.code,
            wilayaName: wilaya.name,
            title: '',
            reminderEnabled,
            projects: importedProjects,
            contractors: [
              {id: generateSafeId('c'), name: 'Entrepreneur 1'},
              {id: generateSafeId('c'), name: 'Entrepreneur 2'},
              {id: generateSafeId('c'), name: 'Entrepreneur 3'},
            ],
            bids: {},
            createdAtMs: now,
            updatedAtMs: now,
          };

      await onSave(tender);
      onClose();
    } catch {
      setError("Impossible d'enregistrer, veuillez réessayer.");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/50 backdrop-blur-sm sm:p-4">
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="tender-modal-title"
        className="w-full max-w-lg rounded-t-3xl sm:rounded-2xl bg-white border border-[#E2E5E0] max-h-[92vh] flex flex-col overflow-hidden"
      >
        <div className="sm:hidden w-10 h-1.5 bg-[#D4D9D4] rounded-full mx-auto mt-3" />

        <div className="flex items-center justify-between px-5 py-4 border-b border-[#ECEFEA]">
          <h2 id="tender-modal-title" className="text-lg font-bold text-[#181C1A]">
            {initialTender ? 'Modifier la consultation' : 'Nouvelle consultation'}
          </h2>
          <button
            type="button"
            onClick={onClose}
            className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl text-[#5C6660] hover:bg-[#F6F7F5]"
            aria-label="Fermer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-5 space-y-4 overflow-y-auto">
          {error && (
            <div className="rounded-xl bg-red-50 border border-red-200 px-3.5 py-2.5 text-sm text-red-700 font-medium">
              {error}
            </div>
          )}

          <div>
            <label htmlFor="tender-number" className="block text-sm font-semibold text-[#181C1A] mb-1.5">
              N° Consultation
            </label>
            <input
              id="tender-number"
              type="text"
              required
              maxLength={BLUEPRINT_LIMITS.MAX_TENDER_NUMBER_LEN}
              placeholder="Ex : 120/2026"
              value={tenderNumber}
              onChange={(e) => setTenderNumber(e.target.value)}
              className="w-full min-h-[44px] rounded-xl border border-[#D4D9D4] bg-[#FAFBF9] px-3.5 text-base text-[#181C1A] focus:outline-none focus:border-[#0F4C3A] focus:bg-white transition-colors"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <div>
              <label htmlFor="tender-date" className="block text-sm font-semibold text-[#181C1A] mb-1.5">
                Date
              </label>
              <input
                id="tender-date"
                type="date"
                required
                value={tenderDate}
                onChange={(e) => setTenderDate(e.target.value)}
                className="w-full min-h-[44px] rounded-xl border border-[#D4D9D4] bg-[#FAFBF9] px-3.5 text-base text-[#181C1A] tabular-nums focus:outline-none focus:border-[#0F4C3A] focus:bg-white"
              />
            </div>

            <div>
              <label htmlFor="tender-time" className="block text-sm font-semibold text-[#181C1A] mb-1.5">
                Heure
              </label>
              <input
                id="tender-time"
                type="time"
                required
                value={tenderTime}
                onChange={(e) => setTenderTime(e.target.value)}
                className="w-full min-h-[44px] rounded-xl border border-[#D4D9D4] bg-[#FAFBF9] px-3.5 text-base text-[#181C1A] tabular-nums focus:outline-none focus:border-[#0F4C3A] focus:bg-white"
              />
            </div>
          </div>

          <div>
            <label htmlFor="tender-wilaya" className="block text-sm font-semibold text-[#181C1A] mb-1.5">
              Wilaya
            </label>
            <select
              id="tender-wilaya"
              value={wilayaCode}
              onChange={(e) => setWilayaCode(e.target.value)}
              className="w-full min-h-[44px] rounded-xl border border-[#D4D9D4] bg-[#FAFBF9] px-3.5 text-base text-[#181C1A] focus:outline-none focus:border-[#0F4C3A] focus:bg-white"
            >
              {ALGERIA_WILAYAS.map((w) => (
                <option key={w.code} value={w.code}>
                  {w.code} - {w.name}
                </option>
              ))}
            </select>
          </div>

          {!initialTender && (
            <div className="space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <label htmlFor="tender-paste-lots" className="block text-sm font-semibold text-[#181C1A]">
                  Coller la liste des lots (optionnel)
                </label>
                <button
                  type="button"
                  onClick={handlePasteClipboard}
                  className="inline-flex items-center gap-1 text-xs font-bold text-[#0F4C3A] hover:underline"
                >
                  <ClipboardPaste className="w-3.5 h-3.5" />
                  <span>Coller</span>
                </button>
              </div>
              <textarea
                id="tender-paste-lots"
                rows={3}
                value={pastedLotsText}
                onChange={(e) => setPastedLotsText(e.target.value)}
                placeholder="Collez directement le tableau des lots (Num Lot, Intitulé...) pour les créer automatiquement"
                className="w-full rounded-xl border border-[#D4D9D4] bg-[#FAFBF9] focus:bg-white focus:border-[#0F4C3A] p-3 text-xs text-[#181C1A] focus:outline-none"
              />
              {parsedPreview && parsedPreview.lots.length > 0 && (
                <div className="space-y-1.5">
                  <p className="inline-flex items-center gap-1.5 text-xs font-bold text-[#15803D] bg-[#ECFDF5] rounded-lg px-2.5 py-1.5">
                    <ListChecks className="w-3.5 h-3.5 shrink-0" />
                    <span>
                      {parsedPreview.lots.length} lot(s) extrait(s) automatiquement
                      {parsedPreview.duplicatesSkipped > 0
                        ? ` (${parsedPreview.duplicatesSkipped} doublon ignoré)`
                        : ''}
                    </span>
                  </p>
                  {repeatedInPreviewCount > 0 && (
                    <p className="flex items-center gap-1.5 text-xs font-bold text-[#92400E] bg-[#FFFBEB] border border-[#F59E0B]/40 rounded-lg px-2.5 py-1.5">
                      <History className="w-3.5 h-3.5 text-[#B45309] shrink-0" />
                      <span>
                        {repeatedInPreviewCount} projet(s) déjà consulté(s) auparavant — anciens prix visibles dès l’ouverture.
                      </span>
                    </p>
                  )}
                </div>
              )}
            </div>
          )}

          <label className="flex items-center justify-between gap-3 rounded-xl border border-[#E2E5E0] bg-[#FAFBF9] px-4 py-3 cursor-pointer min-h-[52px]">
            <div className="flex items-center gap-3">
              <Bell className="w-5 h-5 text-[#D97706] shrink-0" />
              <div>
                <p className="text-sm font-semibold text-[#181C1A]">Rappel sonore 24h avant</p>
                <p className="text-xs text-[#5C6660]">Alerte sonore et notification 24 heures avant l’heure fixée</p>
              </div>
            </div>
            <input
              type="checkbox"
              checked={reminderEnabled}
              onChange={(e) => setReminderEnabled(e.target.checked)}
              className="w-5 h-5 accent-[#0F4C3A] rounded"
            />
          </label>

          <div className="flex items-center gap-3 pt-2">
            <button
              type="submit"
              disabled={submitting}
              className="flex-1 min-h-[48px] rounded-xl bg-[#0F4C3A] text-white font-semibold text-sm hover:bg-[#0B3A2C] disabled:opacity-60 transition-colors"
            >
              {submitting ? 'Enregistrement...' : initialTender ? 'Enregistrer' : 'Créer la consultation'}
            </button>
            <button
              type="button"
              onClick={onClose}
              className="min-h-[48px] px-5 rounded-xl border border-[#D4D9D4] text-[#181C1A] font-semibold text-sm hover:bg-[#F6F7F5] transition-colors"
            >
              Annuler
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
