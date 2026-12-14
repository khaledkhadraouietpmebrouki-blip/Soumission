import {Camera, Check, Image as ImageIcon, Loader2, Plus, Trash2, X} from 'lucide-react';
import React, {useRef, useState} from 'react';
import {ALGERIA_WILAYAS, findWilayaByName, getWilayaByCode} from '../data/wilayas';
import {generateSafeId} from '../services/tenderService';
import {BLUEPRINT_LIMITS, ContractorItem, ProjectItem, TenderRecord, makeBidKey} from '../types';
import {formatMontant, parseFrenchAmount} from '../utils/bidCalculations';
import {getLocalTomorrowISO} from '../utils/dateAndReminders';
import {compressImageForScan} from '../utils/imageCompression';

interface ScannedLotDraft {
  lotName: string;
  entries: Array<{entrepreneur: string; amount: number}>;
}

interface ScanSheetModalProps {
  isOpen: boolean;
  ownerId: string;
  existingTender?: TenderRecord | null;
  onClose: () => void;
  onImportNew: (tender: TenderRecord) => Promise<void> | void;
  onImportIntoExisting?: (lots: ProjectItem[], contractors: ContractorItem[], bids: Record<string, number>) => Promise<void> | void;
}

export const ScanSheetModal: React.FC<ScanSheetModalProps> = ({
  isOpen,
  ownerId,
  existingTender,
  onClose,
  onImportNew,
  onImportIntoExisting,
}) => {
  const cameraInputRef = useRef<HTMLInputElement | null>(null);
  const galleryInputRef = useRef<HTMLInputElement | null>(null);

  const [previewUrl, setPreviewUrl] = useState('');
  const [scanning, setScanning] = useState(false);
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  const [tenderNumber, setTenderNumber] = useState('');
  const [tenderDate, setTenderDate] = useState(getLocalTomorrowISO());
  const [tenderTime, setTenderTime] = useState('10:00');
  const [wilayaCode, setWilayaCode] = useState('36');
  const [lots, setLots] = useState<ScannedLotDraft[]>([]);

  if (!isOpen) return null;

  const resetModal = () => {
    setPreviewUrl('');
    setScanning(false);
    setError('');
    setSaving(false);
    setTenderNumber('');
    setTenderDate(getLocalTomorrowISO());
    setTenderTime('10:00');
    setWilayaCode('36');
    setLots([]);
  };

  const handleClose = () => {
    resetModal();
    onClose();
  };

  const handleFilePicked = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    setError('');
    setScanning(true);
    setLots([]);

    try {
      const compressed = await compressImageForScan(file, 1600);
      setPreviewUrl(compressed.previewUrl);

      const response = await fetch('/api/scan-sheet', {
        method: 'POST',
        headers: {'Content-Type': 'application/json'},
        body: JSON.stringify({
          imageBase64: compressed.base64,
          mimeType: compressed.mimeType,
        }),
      });

      const data = (await response.json()) as {
        error?: string;
        tenderNumber?: string;
        tenderDate?: string;
        tenderTime?: string;
        wilayaName?: string;
        lots?: ScannedLotDraft[];
      };

      if (!response.ok) {
        throw new Error(data.error || "Impossible d'analyser cette photo.");
      }

      setTenderNumber(data.tenderNumber || '');
      if (data.tenderDate && BLUEPRINT_LIMITS.DATE_PATTERN.test(data.tenderDate)) {
        setTenderDate(data.tenderDate);
      } else {
        setTenderDate(getLocalTomorrowISO());
      }
      if (data.tenderTime && BLUEPRINT_LIMITS.TIME_PATTERN.test(data.tenderTime)) {
        setTenderTime(data.tenderTime);
      } else {
        setTenderTime('10:00');
      }
      if (data.wilayaName) {
        setWilayaCode(findWilayaByName(data.wilayaName).code);
      }
      const extractedLots =
        Array.isArray(data.lots) && data.lots.length > 0
          ? data.lots
          : [{lotName: '', entries: []}];
      setLots(extractedLots);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Erreur lors de l'analyse de l'image.");
    } finally {
      setScanning(false);
    }
  };

  const handleEntryChange = (
    lotIdx: number,
    entryIdx: number,
    field: 'entrepreneur' | 'amount',
    value: string
  ) => {
    setLots((prev) =>
      prev.map((lot, li) =>
        li !== lotIdx
          ? lot
          : {
              ...lot,
              entries: lot.entries.map((entry, ei) =>
                ei !== entryIdx
                  ? entry
                  : {
                      ...entry,
                      [field]: field === 'amount' ? parseFrenchAmount(value) : value,
                    }
              ),
            }
      )
    );
  };

  const handleRemoveEntry = (lotIdx: number, entryIdx: number) => {
    setLots((prev) =>
      prev.map((lot, li) =>
        li !== lotIdx
          ? lot
          : {...lot, entries: lot.entries.filter((_, ei) => ei !== entryIdx)}
      )
    );
  };

  const handleAddEntry = (lotIdx: number) => {
    setLots((prev) =>
      prev.map((lot, li) =>
        li !== lotIdx
          ? lot
          : {...lot, entries: [...lot.entries, {entrepreneur: '', amount: 0}]}
      )
    );
  };

  const handleConfirmImport = async () => {
    setSaving(true);
    setError('');
    try {
      const contractorMap = new Map<string, ContractorItem>();
      const newProjects: ProjectItem[] = [];
      const newBids: Record<string, number> = {};

      const startNumber = existingTender ? existingTender.projects.length + 1 : 1;

      if (existingTender) {
        for (const c of existingTender.contractors) {
          contractorMap.set(c.name.trim().toLowerCase(), c);
        }
      }

      lots.slice(0, BLUEPRINT_LIMITS.MAX_PROJECTS).forEach((lotDraft, idx) => {
        const projId = generateSafeId('p');
        newProjects.push({
          id: projId,
          number: startNumber + idx,
          name: lotDraft.lotName.trim().slice(0, BLUEPRINT_LIMITS.MAX_PROJECT_NAME_LEN),
        });

        lotDraft.entries.forEach((entry) => {
          const cleanName = entry.entrepreneur.trim();
          if (!cleanName && entry.amount <= 0) return;
          const displayName = (cleanName || `Entrepreneur ${contractorMap.size + 1}`).slice(
            0,
            BLUEPRINT_LIMITS.MAX_CONTRACTOR_NAME_LEN
          );
          const lookupKey = displayName.toLowerCase();
          let contractor = contractorMap.get(lookupKey);
          if (!contractor) {
            contractor = {
              id: generateSafeId('c'),
              name: displayName,
            };
            contractorMap.set(lookupKey, contractor);
          }
          if (entry.amount > 0) {
            newBids[makeBidKey(projId, contractor.id)] = entry.amount;
          }
        });
      });

      const allContractors = Array.from(contractorMap.values()).slice(
        0,
        BLUEPRINT_LIMITS.MAX_CONTRACTORS
      );

      if (existingTender && onImportIntoExisting) {
        await onImportIntoExisting(newProjects, allContractors, newBids);
      } else {
        const wilaya = getWilayaByCode(wilayaCode);
        const now = Date.now();
        const tender: TenderRecord = {
          id: generateSafeId('tender'),
          ownerId,
          tenderNumber: (tenderNumber.trim() || '01/2026').slice(
            0,
            BLUEPRINT_LIMITS.MAX_TENDER_NUMBER_LEN
          ),
          tenderDate: BLUEPRINT_LIMITS.DATE_PATTERN.test(tenderDate)
            ? tenderDate
            : getLocalTomorrowISO(),
          tenderTime: BLUEPRINT_LIMITS.TIME_PATTERN.test(tenderTime) ? tenderTime : '10:00',
          wilayaCode: wilaya.code,
          wilayaName: wilaya.name,
          title: '',
          reminderEnabled: true,
          projects: newProjects,
          contractors:
            allContractors.length > 0
              ? allContractors
              : [{id: generateSafeId('c'), name: 'Entrepreneur 1'}],
          bids: newBids,
          createdAtMs: now,
          updatedAtMs: now,
        };
        await onImportNew(tender);
      }
      handleClose();
    } catch {
      setError("Impossible d'enregistrer les données extraites.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/60 backdrop-blur-sm sm:p-4">
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="scan-modal-title"
        className="w-full max-w-2xl rounded-t-3xl sm:rounded-2xl bg-white border border-[#E2E5E0] max-h-[92vh] flex flex-col overflow-hidden"
      >
        <div className="sm:hidden w-10 h-1.5 bg-[#D4D9D4] rounded-full mx-auto mt-3" />

        <div className="flex items-center justify-between px-5 py-3.5 border-b border-[#ECEFEA]">
          <div>
            <h2 id="scan-modal-title" className="text-base sm:text-lg font-bold text-[#181C1A]">
              Scanner une feuille manuscrite
            </h2>
            <p className="text-xs text-[#5C6660]">
              Prenez une photo de votre feuille : les entrepreneurs et les prix sont extraits automatiquement.
            </p>
          </div>
          <button
            type="button"
            onClick={handleClose}
            className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl text-[#5C6660] hover:bg-[#F6F7F5]"
            aria-label="Fermer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <input
          ref={cameraInputRef}
          type="file"
          accept="image/*"
          capture="environment"
          onChange={handleFilePicked}
          className="hidden"
        />
        <input
          ref={galleryInputRef}
          type="file"
          accept="image/*"
          onChange={handleFilePicked}
          className="hidden"
        />

        <div className="flex-1 overflow-y-auto p-4 sm:p-5 space-y-4">
          {/* Upload / Camera Triggers */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            <button
              type="button"
              disabled={scanning}
              onClick={() => cameraInputRef.current?.click()}
              className="min-h-[52px] inline-flex items-center justify-center gap-2 rounded-xl bg-[#0F4C3A] text-white text-sm font-semibold hover:bg-[#0B3A2C] disabled:opacity-60 transition-colors"
            >
              <Camera className="w-5 h-5" />
              <span>Prendre une photo</span>
            </button>
            <button
              type="button"
              disabled={scanning}
              onClick={() => galleryInputRef.current?.click()}
              className="min-h-[52px] inline-flex items-center justify-center gap-2 rounded-xl border border-[#D4D9D4] bg-white text-[#181C1A] text-sm font-semibold hover:bg-[#FAFBF9] disabled:opacity-60 transition-colors"
            >
              <ImageIcon className="w-5 h-5 text-[#0F4C3A]" />
              <span>Choisir une image</span>
            </button>
          </div>

          {error && (
            <div className="rounded-xl bg-red-50 border border-red-200 p-3.5 text-sm text-red-700 font-medium">
              {error}
            </div>
          )}

          {scanning && (
            <div className="rounded-2xl bg-[#FAFBF9] border border-[#E2E5E0] p-6 flex flex-col items-center justify-center gap-3 text-center">
              <Loader2 className="w-7 h-7 text-[#0F4C3A] animate-spin" />
              <p className="text-sm font-semibold text-[#181C1A]">
                Lecture de la feuille en cours...
              </p>
              <p className="text-xs text-[#5C6660]">
                Extraction du N°, wilaya, date, lot et montants manuscrits.
              </p>
            </div>
          )}

          {previewUrl && !scanning && (
            <div className="rounded-xl border border-[#E2E5E0] bg-[#FAFBF9] p-2">
              <img
                src={previewUrl}
                alt="Feuille scannée"
                className="max-h-44 w-auto mx-auto rounded-lg object-contain"
              />
            </div>
          )}

          {/* Extracted Editable Preview */}
          {lots.length > 0 && !scanning && (
            <div className="space-y-4">
              {!existingTender && (
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 rounded-2xl bg-[#FAFBF9] border border-[#E2E5E0] p-4">
                  <div>
                    <label className="block text-xs font-bold text-[#5C6660] mb-1">
                      N° Consultation
                    </label>
                    <input
                      type="text"
                      value={tenderNumber}
                      placeholder="Ex : 120/2026"
                      onChange={(e) => setTenderNumber(e.target.value)}
                      className="w-full min-h-[42px] rounded-lg border border-[#D4D9D4] bg-white px-2.5 text-sm font-bold text-[#181C1A]"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-[#5C6660] mb-1">Wilaya</label>
                    <select
                      value={wilayaCode}
                      onChange={(e) => setWilayaCode(e.target.value)}
                      className="w-full min-h-[42px] rounded-lg border border-[#D4D9D4] bg-white px-2.5 text-sm font-bold text-[#181C1A]"
                    >
                      {ALGERIA_WILAYAS.map((w) => (
                        <option key={w.code} value={w.code}>
                          {w.code} - {w.name}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-[#5C6660] mb-1">Date</label>
                    <input
                      type="date"
                      value={tenderDate}
                      onChange={(e) => setTenderDate(e.target.value)}
                      className="w-full min-h-[42px] rounded-lg border border-[#D4D9D4] bg-white px-2.5 text-sm font-bold text-[#181C1A] tabular-nums"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-[#5C6660] mb-1">Heure</label>
                    <input
                      type="time"
                      value={tenderTime}
                      onChange={(e) => setTenderTime(e.target.value)}
                      className="w-full min-h-[42px] rounded-lg border border-[#D4D9D4] bg-white px-2.5 text-sm font-bold text-[#181C1A] tabular-nums"
                    />
                  </div>
                </div>
              )}

              {lots.map((lot, lotIdx) => {
                const validAmounts = lot.entries
                  .map((e) => e.amount)
                  .filter((a) => a > 0);
                const minVal = validAmounts.length > 0 ? Math.min(...validAmounts) : null;

                return (
                  <div
                    key={lotIdx}
                    className="rounded-2xl border border-[#E2E5E0] bg-white overflow-hidden"
                  >
                    <div className="px-4 py-3 bg-[#FAFBF9] border-b border-[#E2E5E0] flex items-center gap-2">
                      <span className="text-xs font-extrabold text-[#0F4C3A] shrink-0">
                        Lot {String((existingTender ? existingTender.projects.length : 0) + lotIdx + 1).padStart(2, '0')}
                      </span>
                      <input
                        type="text"
                        value={lot.lotName}
                        placeholder="Désignation du lot"
                        onChange={(e) =>
                          setLots((prev) =>
                            prev.map((l, i) => (i === lotIdx ? {...l, lotName: e.target.value} : l))
                          )
                        }
                        className="flex-1 min-h-[38px] rounded-lg border border-[#D4D9D4] bg-white px-2.5 text-sm font-bold text-[#181C1A]"
                      />
                    </div>

                    <div className="divide-y divide-[#ECEFEA]">
                      {lot.entries.map((entry, entryIdx) => {
                        const isLowest = minVal !== null && entry.amount === minVal;
                        return (
                          <div
                            key={entryIdx}
                            className="p-2.5 flex items-center gap-2"
                          >
                            <input
                              type="text"
                              value={entry.entrepreneur}
                              placeholder="Entrepreneur"
                              onChange={(e) =>
                                handleEntryChange(lotIdx, entryIdx, 'entrepreneur', e.target.value)
                              }
                              className="flex-1 min-w-0 min-h-[42px] rounded-lg border border-[#D4D9D4] px-2.5 text-sm font-semibold text-[#181C1A]"
                            />
                            <div
                              className={`w-40 sm:w-48 rounded-lg flex items-center gap-1 px-2 min-h-[42px] ${
                                isLowest
                                  ? 'border-2 border-[#16A34A] bg-[#ECFDF5]'
                                  : 'border border-[#D4D9D4] bg-white'
                              }`}
                            >
                              {isLowest && <Check className="w-3.5 h-3.5 text-[#15803D] shrink-0" />}
                              <input
                                type="text"
                                inputMode="decimal"
                                value={entry.amount > 0 ? String(entry.amount).replace('.', ',') : ''}
                                placeholder="Montant"
                                onChange={(e) =>
                                  handleEntryChange(lotIdx, entryIdx, 'amount', e.target.value)
                                }
                                className={`w-full bg-transparent text-right text-sm font-mono-num focus:outline-none ${
                                  isLowest ? 'font-bold text-[#14532D]' : 'font-semibold text-[#181C1A]'
                                }`}
                              />
                            </div>
                            <button
                              type="button"
                              onClick={() => handleRemoveEntry(lotIdx, entryIdx)}
                              aria-label="Supprimer ligne"
                              className="min-h-[42px] min-w-[36px] flex items-center justify-center rounded-lg text-[#7A847E] hover:text-red-600"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          </div>
                        );
                      })}
                    </div>

                    <div className="px-4 py-2.5 bg-[#FAFBF9] border-t border-[#ECEFEA] flex items-center justify-between">
                      <button
                        type="button"
                        onClick={() => handleAddEntry(lotIdx)}
                        className="inline-flex items-center gap-1 text-xs font-bold text-[#0F4C3A] min-h-[36px]"
                      >
                        <Plus className="w-3.5 h-3.5" />
                        <span>Ajouter une ligne</span>
                      </button>
                      {minVal !== null && (
                        <span className="text-xs font-bold text-[#15803D] font-mono-num">
                          Moins-disant : {formatMontant(minVal)}
                        </span>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {lots.length > 0 && !scanning && (
          <div className="p-4 border-t border-[#ECEFEA] bg-white flex items-center gap-3 pb-safe">
            <button
              type="button"
              disabled={saving}
              onClick={handleConfirmImport}
              className="flex-1 min-h-[48px] rounded-xl bg-[#0F4C3A] text-white font-semibold text-sm hover:bg-[#0B3A2C] disabled:opacity-60 transition-colors"
            >
              {saving
                ? 'Enregistrement...'
                : existingTender
                  ? 'Importer dans cette consultation'
                  : 'Enregistrer la consultation'}
            </button>
            <button
              type="button"
              onClick={handleClose}
              className="min-h-[48px] px-5 rounded-xl border border-[#D4D9D4] text-[#181C1A] font-semibold text-sm"
            >
              Annuler
            </button>
          </div>
        )}
      </div>
    </div>
  );
};
