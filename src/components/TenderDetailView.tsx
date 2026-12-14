import {
  ArrowLeft,
  Bell,
  CalendarPlus,
  Camera,
  ChevronDown,
  ChevronUp,
  ClipboardPaste,
  Edit3,
  History,
  Image as ImageIcon,
  List,
  Plus,
  Search,
  Table as TableIcon,
  Trash2,
} from 'lucide-react';
import React, {useEffect, useMemo, useRef, useState} from 'react';
import {generateSafeId} from '../services/tenderService';
import {BLUEPRINT_LIMITS, ContractorItem, ProjectItem, TenderRecord, makeBidKey} from '../types';
import {
  formatMontant,
  getContractorWinCounts,
  getProjectLowestBid,
} from '../utils/bidCalculations';
import {
  downloadTenderCalendarICS,
  formatShortDateFR,
  getTenderUrgency,
} from '../utils/dateAndReminders';
import {PreviousLotMatch, findPreviousMatchesForLot} from '../utils/projectHistory';
import {ImportLotsModal} from './ImportLotsModal';
import {PriceInput} from './PriceInput';

interface TenderDetailViewProps {
  tender: TenderRecord;
  allTenders?: TenderRecord[];
  onBack: () => void;
  onOpenTenderById?: (tenderId: string) => void;
  onUpdate: (updated: TenderRecord) => Promise<void> | void;
  onEditHeader: () => void;
  onOpenImageExport: () => void;
  onOpenScanSheet: () => void;
  onDelete: () => Promise<void> | void;
}

export const TenderDetailView: React.FC<TenderDetailViewProps> = ({
  tender,
  allTenders = [],
  onBack,
  onOpenTenderById,
  onUpdate,
  onEditHeader,
  onOpenImageExport,
  onOpenScanSheet,
  onDelete,
}) => {
  const [draft, setDraft] = useState<TenderRecord>(tender);
  const [saveState, setSaveState] = useState<'saved' | 'saving' | 'dirty'>('saved');
  const [viewMode, setViewMode] = useState<'sheet' | 'matrix'>('sheet');
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [isImportLotsOpen, setIsImportLotsOpen] = useState(false);
  const [lotSearch, setLotSearch] = useState('');
  const [expandedHistoryLots, setExpandedHistoryLots] = useState<Record<string, boolean>>({});
  const [quickNames, setQuickNames] = useState<Record<string, string>>({});
  const [quickAmounts, setQuickAmounts] = useState<Record<string, string>>({});
  const saveTimerRef = useRef<number | null>(null);
  const priceInputRefs = useRef<Record<string, HTMLInputElement | null>>({});
  const quickNameRefs = useRef<Record<string, HTMLInputElement | null>>({});
  const quickAmountRefs = useRef<Record<string, HTMLInputElement | null>>({});

  useEffect(() => {
    setDraft(tender);
    setSaveState('saved');
  }, [tender.id, tender.updatedAtMs]);

  useEffect(() => {
    return () => {
      if (saveTimerRef.current) {
        window.clearTimeout(saveTimerRef.current);
      }
    };
  }, []);

  const persistChanges = (nextTender: TenderRecord, immediate = false) => {
    setDraft(nextTender);
    setSaveState('dirty');
    if (saveTimerRef.current) {
      window.clearTimeout(saveTimerRef.current);
    }
    const runSave = async () => {
      setSaveState('saving');
      try {
        await onUpdate(nextTender);
        setSaveState('saved');
      } catch {
        setSaveState('dirty');
      }
    };
    if (immediate) {
      void runSave();
    } else {
      saveTimerRef.current = window.setTimeout(() => {
        void runSave();
      }, 650);
    }
  };

  const urgency = getTenderUrgency(draft.tenderDate, draft.tenderTime);
  const winCounts = useMemo(
    () => getContractorWinCounts(draft.projects, draft.contractors, draft.bids),
    [draft.projects, draft.contractors, draft.bids]
  );

  const visibleLots = useMemo(() => {
    const q = lotSearch.trim().toLowerCase();
    if (!q) return draft.projects;
    return draft.projects.filter(
      (lot) =>
        String(lot.number).includes(q) ||
        lot.name.toLowerCase().includes(q)
    );
  }, [draft.projects, lotSearch]);

  const previousMatchesByLotId = useMemo<Record<string, PreviousLotMatch[]>>(() => {
    if (allTenders.length === 0) return {};
    const map: Record<string, PreviousLotMatch[]> = {};
    for (const lot of draft.projects) {
      const matches = findPreviousMatchesForLot(lot.name, draft.id, allTenders);
      if (matches.length > 0) {
        map[lot.id] = matches;
      }
    }
    return map;
  }, [draft.projects, draft.id, allTenders]);

  const repeatedLotsCount = Object.keys(previousMatchesByLotId).length;

  const handleAddLot = () => {
    if (draft.projects.length >= BLUEPRINT_LIMITS.MAX_PROJECTS) return;
    const nextNumber =
      draft.projects.length > 0
        ? Math.max(...draft.projects.map((p) => p.number)) + 1
        : 1;
    const newLot: ProjectItem = {
      id: generateSafeId('p'),
      number: nextNumber,
      name: '',
    };
    persistChanges(
      {
        ...draft,
        projects: [...draft.projects, newLot],
        updatedAtMs: Date.now(),
      },
      true
    );
  };

  const handleUpdateLotName = (lotId: string, name: string) => {
    const nextProjects = draft.projects.map((p) =>
      p.id === lotId
        ? {...p, name: name.slice(0, BLUEPRINT_LIMITS.MAX_PROJECT_NAME_LEN)}
        : p
    );
    persistChanges({...draft, projects: nextProjects, updatedAtMs: Date.now()});
  };

  const handleRemoveLot = (lotId: string) => {
    const nextProjects = draft.projects
      .filter((p) => p.id !== lotId)
      .map((p, idx) => ({...p, number: idx + 1}));
    const nextBids: Record<string, number> = {};
    for (const [k, v] of Object.entries(draft.bids)) {
      if (!k.startsWith(`${lotId}__`)) {
        nextBids[k] = v;
      }
    }
    persistChanges(
      {...draft, projects: nextProjects, bids: nextBids, updatedAtMs: Date.now()},
      true
    );
  };

  const handleAddContractor = () => {
    if (draft.contractors.length >= BLUEPRINT_LIMITS.MAX_CONTRACTORS) return;
    const idx = draft.contractors.length + 1;
    const newContractor: ContractorItem = {
      id: generateSafeId('c'),
      name: `Entrepreneur ${idx}`,
    };
    persistChanges(
      {
        ...draft,
        contractors: [...draft.contractors, newContractor],
        updatedAtMs: Date.now(),
      },
      true
    );
  };

  const handleUpdateContractorName = (contractorId: string, name: string) => {
    const nextContractors = draft.contractors.map((c) =>
      c.id === contractorId
        ? {...c, name: name.slice(0, BLUEPRINT_LIMITS.MAX_CONTRACTOR_NAME_LEN)}
        : c
    );
    persistChanges({...draft, contractors: nextContractors, updatedAtMs: Date.now()});
  };

  const handleRemoveContractor = (contractorId: string) => {
    const nextContractors = draft.contractors.filter((c) => c.id !== contractorId);
    const nextBids: Record<string, number> = {};
    for (const [k, v] of Object.entries(draft.bids)) {
      if (!k.endsWith(`__${contractorId}`)) {
        nextBids[k] = v;
      }
    }
    persistChanges(
      {...draft, contractors: nextContractors, bids: nextBids, updatedAtMs: Date.now()},
      true
    );
  };

  const handleBidAmount = (lotId: string, contractorId: string, parsed: number) => {
    const key = makeBidKey(lotId, contractorId);
    const nextBids = {...draft.bids};
    if (parsed > 0) {
      nextBids[key] = parsed;
    } else {
      delete nextBids[key];
    }
    persistChanges({...draft, bids: nextBids, updatedAtMs: Date.now()});
  };

  const handleQuickAddRow = (lotId: string) => {
    const rawName = (quickNames[lotId] || '').trim();
    const rawAmount = (quickAmounts[lotId] || '').trim();
    if (!rawName && !rawAmount) return;

    const cleanAmount = Number(
      rawAmount
        .replace(/\s+/g, '')
        .replace(/,/g, '.')
        .replace(/[^0-9.]/g, '')
    );

    const existing = draft.contractors.find(
      (c) => c.name.trim().toLowerCase() === rawName.toLowerCase()
    );

    let targetContractor = existing;
    let nextContractors = draft.contractors;

    if (!targetContractor && rawName) {
      // Reuse the first unused default placeholder ("Entrepreneur 1", etc.) that has no bids anywhere
      const unusedPlaceholder = draft.contractors.find((c) => {
        if (!/^Entrepreneur \d+$/.test(c.name.trim())) return false;
        return !Object.entries(draft.bids).some(
          ([k, v]) => k.endsWith(`__${c.id}`) && v > 0
        );
      });
      if (unusedPlaceholder) {
        const renamed: ContractorItem = {
          ...unusedPlaceholder,
          name: rawName.slice(0, BLUEPRINT_LIMITS.MAX_CONTRACTOR_NAME_LEN),
        };
        targetContractor = renamed;
        nextContractors = draft.contractors.map((c) =>
          c.id === renamed.id ? renamed : c
        );
      }
    }

    if (!targetContractor) {
      if (draft.contractors.length >= BLUEPRINT_LIMITS.MAX_CONTRACTORS) return;
      targetContractor = {
        id: generateSafeId('c'),
        name: (rawName || `Entrepreneur ${draft.contractors.length + 1}`).slice(
          0,
          BLUEPRINT_LIMITS.MAX_CONTRACTOR_NAME_LEN
        ),
      };
      nextContractors = [...draft.contractors, targetContractor];
    }

    const nextBids = {...draft.bids};
    if (Number.isFinite(cleanAmount) && cleanAmount > 0) {
      nextBids[makeBidKey(lotId, targetContractor.id)] = cleanAmount;
    }

    setQuickNames((prev) => ({...prev, [lotId]: ''}));
    setQuickAmounts((prev) => ({...prev, [lotId]: ''}));

    persistChanges(
      {
        ...draft,
        contractors: nextContractors,
        bids: nextBids,
        updatedAtMs: Date.now(),
      },
      true
    );

    window.setTimeout(() => {
      quickNameRefs.current[lotId]?.focus();
    }, 20);
  };

  const handleImportLotsList = async (importedLots: ProjectItem[], mode: 'replace' | 'append') => {
    if (mode === 'replace') {
      persistChanges(
        {
          ...draft,
          projects: importedLots,
          bids: {},
          updatedAtMs: Date.now(),
        },
        true
      );
    } else {
      const merged = [...draft.projects, ...importedLots].slice(
        0,
        BLUEPRINT_LIMITS.MAX_PROJECTS
      );
      persistChanges(
        {
          ...draft,
          projects: merged,
          updatedAtMs: Date.now(),
        },
        true
      );
    }
  };

  const focusNextPriceInput = (lotId: string, currentContractorIndex: number) => {
    const nextContractor = draft.contractors[currentContractorIndex + 1];
    if (nextContractor) {
      const nextKey = makeBidKey(lotId, nextContractor.id);
      priceInputRefs.current[nextKey]?.focus();
    }
  };

  return (
    <div className="space-y-5 pb-24 lg:pb-10">
      {/* Top Action Bar */}
      <div className="flex items-center justify-between gap-2 flex-wrap">
        <button
          type="button"
          onClick={onBack}
          className="inline-flex items-center gap-2 min-h-[44px] px-3 rounded-xl text-sm font-semibold text-[#181C1A] hover:bg-white border border-transparent hover:border-[#E2E5E0] transition-colors"
        >
          <ArrowLeft className="w-4 h-4" />
          <span>Retour</span>
        </button>

        <div className="flex items-center gap-2">
          <span className="text-xs font-medium text-[#5C6660] px-1 hidden sm:inline">
            {saveState === 'saving'
              ? 'Enregistrement...'
              : saveState === 'dirty'
                ? 'Modifications...'
                : 'Enregistré'}
          </span>

          <button
            type="button"
            onClick={onOpenScanSheet}
            className="inline-flex items-center gap-1.5 min-h-[44px] px-3.5 rounded-xl border border-[#D4D9D4] bg-white text-[#181C1A] text-xs sm:text-sm font-semibold hover:bg-[#FAFBF9] transition-colors whitespace-nowrap shrink-0"
          >
            <Camera className="w-4 h-4 text-[#0F4C3A]" />
            <span>Scanner photo</span>
          </button>

          <button
            type="button"
            onClick={onOpenImageExport}
            className="inline-flex items-center gap-2 min-h-[44px] px-4 rounded-xl bg-[#0F4C3A] text-white text-xs sm:text-sm font-semibold hover:bg-[#0B3A2C] transition-colors whitespace-nowrap shrink-0"
          >
            <ImageIcon className="w-4 h-4" />
            <span>Imprimer en image</span>
          </button>
        </div>
      </div>

      {/* Top Header Card (N° Consultation | Wilaya | Date strictly) */}
      <section className="rounded-2xl bg-[#0F4C3A] text-white p-5 sm:p-6 space-y-4">
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 items-center">
          <div>
            <p className="text-xs font-medium text-[#A7F3D0]">N° Consultation</p>
            <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight font-display">
              {draft.tenderNumber}
            </h1>
          </div>

          <div className="sm:text-center">
            <p className="text-xs font-medium text-[#A7F3D0]">Wilaya</p>
            <p className="text-lg sm:text-xl font-bold">
              {draft.wilayaName} ({draft.wilayaCode})
            </p>
          </div>

          <div className="sm:text-right">
            <p className="text-xs font-medium text-[#A7F3D0]">Date &amp; Heure</p>
            <p className="text-lg font-bold tabular-nums">
              le {formatShortDateFR(draft.tenderDate)} · {draft.tenderTime || '09:00'}
            </p>
            <p
              className={`text-xs font-semibold pt-0.5 ${
                urgency.status === 'within24h'
                  ? 'text-[#FDE68A]'
                  : urgency.status === 'past'
                    ? 'text-[#FCA5A5]'
                    : 'text-[#A7F3D0]'
              }`}
            >
              {urgency.label}
              {draft.reminderEnabled ? ' · Alerte 24h active' : ''}
            </p>
          </div>
        </div>

        <div className="pt-3 border-t border-white/15 flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={onEditHeader}
              className="inline-flex items-center gap-1.5 min-h-[40px] px-3.5 rounded-xl bg-white/12 hover:bg-white/20 text-xs font-semibold text-white transition-colors"
            >
              <Edit3 className="w-3.5 h-3.5" />
              <span>Modifier N° / Date / Heure / Wilaya</span>
            </button>

            <button
              type="button"
              onClick={() => downloadTenderCalendarICS(draft)}
              className="inline-flex items-center gap-1.5 min-h-[40px] px-3.5 rounded-xl bg-white/12 hover:bg-white/20 text-xs font-semibold text-white transition-colors"
            >
              <CalendarPlus className="w-3.5 h-3.5" />
              <span>Calendrier (24h avant)</span>
            </button>

            <button
              type="button"
              onClick={() =>
                persistChanges(
                  {...draft, reminderEnabled: !draft.reminderEnabled, updatedAtMs: Date.now()},
                  true
                )
              }
              className="inline-flex items-center gap-1.5 min-h-[40px] px-3.5 rounded-xl bg-white/12 hover:bg-white/20 text-xs font-semibold text-white transition-colors"
            >
              <Bell className="w-3.5 h-3.5" />
              <span>{draft.reminderEnabled ? 'Rappel 24h activé' : 'Activer rappel'}</span>
            </button>
          </div>

          {!confirmDelete ? (
            <button
              type="button"
              onClick={() => setConfirmDelete(true)}
              className="inline-flex items-center gap-1.5 min-h-[40px] px-3 rounded-xl text-xs font-semibold text-[#FECACA] hover:bg-red-500/20 transition-colors"
            >
              <Trash2 className="w-3.5 h-3.5" />
              <span>Supprimer</span>
            </button>
          ) : (
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={onDelete}
                className="min-h-[40px] px-3.5 rounded-xl bg-red-600 text-white text-xs font-semibold hover:bg-red-700"
              >
                Confirmer
              </button>
              <button
                type="button"
                onClick={() => setConfirmDelete(false)}
                className="min-h-[40px] px-3 rounded-xl bg-white/15 text-white text-xs font-semibold"
              >
                Annuler
              </button>
            </div>
          )}
        </div>
      </section>

      {/* Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setIsImportLotsOpen(true)}
            className="inline-flex items-center gap-1.5 min-h-[44px] px-4 rounded-xl bg-[#ECFDF5] border border-[#16A34A]/40 text-sm font-semibold text-[#0F4C3A] hover:bg-[#D1FAE5] transition-colors"
          >
            <ClipboardPaste className="w-4 h-4" />
            <span>Coller liste lots</span>
          </button>

          <button
            type="button"
            onClick={handleAddLot}
            disabled={draft.projects.length >= BLUEPRINT_LIMITS.MAX_PROJECTS}
            className="inline-flex items-center gap-1.5 min-h-[44px] px-4 rounded-xl bg-white border border-[#D4D9D4] text-sm font-semibold text-[#181C1A] hover:bg-[#FAFBF9] disabled:opacity-50 transition-colors"
          >
            <Plus className="w-4 h-4 text-[#0F4C3A]" />
            <span>Ajouter un lot</span>
          </button>

          <button
            type="button"
            onClick={handleAddContractor}
            disabled={draft.contractors.length >= BLUEPRINT_LIMITS.MAX_CONTRACTORS}
            className="inline-flex items-center gap-1.5 min-h-[44px] px-4 rounded-xl bg-white border border-[#D4D9D4] text-sm font-semibold text-[#181C1A] hover:bg-[#FAFBF9] disabled:opacity-50 transition-colors"
          >
            <Plus className="w-4 h-4 text-[#0F4C3A]" />
            <span>Ajouter un entrepreneur</span>
          </button>
        </div>

        <div className="flex items-center gap-1 p-1 bg-[#E9ECE8] rounded-xl">
          <button
            type="button"
            onClick={() => setViewMode('sheet')}
            className={`inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold rounded-lg transition-colors ${
              viewMode === 'sheet' ? 'bg-white text-[#181C1A]' : 'text-[#5C6660]'
            }`}
          >
            <List className="w-3.5 h-3.5" />
            <span>Tableau mobile</span>
          </button>
          <button
            type="button"
            onClick={() => setViewMode('matrix')}
            className={`inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold rounded-lg transition-colors ${
              viewMode === 'matrix' ? 'bg-white text-[#181C1A]' : 'text-[#5C6660]'
            }`}
          >
            <TableIcon className="w-3.5 h-3.5" />
            <span>Tableau croisé</span>
          </button>
        </div>
      </div>

      {repeatedLotsCount > 0 && (
        <section className="rounded-2xl bg-[#FFFBEB] border border-[#F59E0B] px-4 py-3.5 flex items-start gap-3">
          <History className="w-5 h-5 text-[#B45309] shrink-0 mt-0.5" />
          <div className="space-y-0.5">
            <h2 className="text-sm font-bold text-[#78350F]">
              {repeatedLotsCount} projet(s) déjà consulté(s) auparavant
            </h2>
            <p className="text-xs text-[#92400E]">
              Les anciens prix moins-disant sont affichés directement sous chaque lot concerné pour comparaison.
            </p>
          </div>
        </section>
      )}

      {draft.projects.length > 5 && (
        <div className="relative">
          <Search className="w-4 h-4 text-[#5C6660] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="search"
            value={lotSearch}
            onChange={(e) => setLotSearch(e.target.value)}
            placeholder={`Filtrer parmi les ${draft.projects.length} lots (ex : 14, Skikda, Collo)...`}
            className="w-full min-h-[44px] rounded-xl border border-[#D4D9D4] bg-white pl-10 pr-3.5 text-sm text-[#181C1A] focus:outline-none focus:border-[#0F4C3A]"
          />
        </div>
      )}

      {/* MOBILE-FRIENDLY SHEET TABLE PER LOT */}
      {viewMode === 'sheet' && (
        <div className="space-y-5">
          {visibleLots.length === 0 ? (
            <div className="rounded-2xl bg-white border border-[#E2E5E0] p-8 text-center text-sm text-[#5C6660]">
              {draft.projects.length === 0
                ? 'Ajoutez un lot ou collez une liste de lots pour commencer la saisie des prix.'
                : 'Aucun lot ne correspond à ce filtre.'}
            </div>
          ) : (
            visibleLots.map((lot) => {
              const {minAmount, winningContractorIds} = getProjectLowestBid(
                lot.id,
                draft.contractors,
                draft.bids
              );
              const prevMatches = previousMatchesByLotId[lot.id] ?? [];
              const latestPrev =
                prevMatches.find((m) => m.minAmount !== null) ?? prevMatches[0] ?? null;
              const isHistoryExpanded = Boolean(expandedHistoryLots[lot.id]);

              return (
                <section
                  key={lot.id}
                  className="rounded-2xl bg-white border border-[#E2E5E0] overflow-hidden"
                >
                  {/* Underlined Lot Title Row */}
                  <div className="px-4 sm:px-5 py-3.5 border-b-2 border-[#0F4C3A] bg-[#FAFBF9] flex flex-wrap items-center justify-between gap-2.5">
                    <div className="flex items-center gap-2.5 flex-1 min-w-[200px]">
                      <span className="text-xs font-extrabold text-[#0F4C3A] whitespace-nowrap tabular-nums">
                        Lot {String(lot.number).padStart(2, '0')}
                      </span>
                      <input
                        type="text"
                        value={lot.name}
                        maxLength={BLUEPRINT_LIMITS.MAX_PROJECT_NAME_LEN}
                        placeholder="Désignation du lot (ex : Racc MT / BT...)"
                        onChange={(e) => handleUpdateLotName(lot.id, e.target.value)}
                        className="flex-1 min-h-[40px] rounded-lg border border-[#D4D9D4] sm:border-transparent sm:hover:border-[#D4D9D4] focus:border-[#0F4C3A] bg-white px-2.5 text-sm font-bold text-[#181C1A] focus:outline-none"
                      />
                    </div>

                    {draft.projects.length > 1 && (
                      <button
                        type="button"
                        onClick={() => handleRemoveLot(lot.id)}
                        aria-label={`Supprimer Lot ${lot.number}`}
                        className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-lg text-[#7A847E] hover:text-red-600 hover:bg-red-50 transition-colors shrink-0"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    )}
                  </div>

                  {/* Repeat-Project Alert & Previous Price */}
                  {latestPrev && (
                    <div className="px-4 py-2.5 bg-[#FFFBEB] border-b border-[#F59E0B]/40 space-y-2">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-start gap-2 text-xs">
                          <History className="w-4 h-4 text-[#B45309] shrink-0 mt-0.5" />
                          <div className="space-y-0.5">
                            <p className="font-bold text-[#92400E] tabular-nums">
                              Projet déjà consulté · N° {latestPrev.tenderNumber} ({latestPrev.wilayaName} · le{' '}
                              {formatShortDateFR(latestPrev.tenderDate)})
                            </p>
                            {latestPrev.minAmount !== null ? (
                              <p className="font-extrabold text-[#15803D] font-mono-num">
                                Moins-disant précédent :{' '}
                                {latestPrev.winningContractorNames.join(' / ')} —{' '}
                                {formatMontant(latestPrev.minAmount)}
                              </p>
                            ) : (
                              <p className="text-[#92400E]">
                                Aucun prix enregistré dans l’ancienne consultation
                              </p>
                            )}
                          </div>
                        </div>

                        <div className="flex items-center gap-2 shrink-0">
                          {latestPrev.bids.length > 1 && (
                            <button
                              type="button"
                              onClick={() =>
                                setExpandedHistoryLots((prev) => ({
                                  ...prev,
                                  [lot.id]: !prev[lot.id],
                                }))
                              }
                              className="min-h-[32px] px-2.5 rounded-lg bg-white border border-[#F59E0B]/50 text-[11px] font-bold text-[#92400E] inline-flex items-center gap-1"
                            >
                              <span>{isHistoryExpanded ? 'Masquer' : `Voir ${latestPrev.bids.length} prix`}</span>
                              {isHistoryExpanded ? (
                                <ChevronUp className="w-3.5 h-3.5" />
                              ) : (
                                <ChevronDown className="w-3.5 h-3.5" />
                              )}
                            </button>
                          )}
                          {onOpenTenderById && (
                            <button
                              type="button"
                              onClick={() => onOpenTenderById(latestPrev.tenderId)}
                              className="min-h-[32px] px-2.5 rounded-lg bg-[#D97706] text-white text-[11px] font-bold hover:bg-[#B45309]"
                            >
                              Ouvrir N° {latestPrev.tenderNumber}
                            </button>
                          )}
                        </div>
                      </div>

                      {isHistoryExpanded && (
                        <div className="rounded-lg bg-white border border-[#F59E0B]/30 divide-y divide-[#ECEFEA] text-xs">
                          {prevMatches.map((match) => (
                            <div key={`${match.tenderId}-${match.lotId}`} className="p-2 space-y-1">
                              <p className="font-bold text-[#78350F] tabular-nums">
                                N° {match.tenderNumber} · le {formatShortDateFR(match.tenderDate)}
                              </p>
                              {match.bids.map((b, bi) => (
                                <div
                                  key={`${b.contractorName}-${bi}`}
                                  className={`flex items-center justify-between px-2 py-1 rounded ${
                                    b.isLowest ? 'bg-[#ECFDF5] font-bold text-[#14532D]' : 'text-[#181C1A]'
                                  }`}
                                >
                                  <span>{b.contractorName}</span>
                                  <span className="font-mono-num">{formatMontant(b.amount)}</span>
                                </div>
                              ))}
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  )}

                  {/* Ultra-Fast Live Bid-Opening Entry Bar */}
                  <div className="p-2.5 sm:px-4 bg-[#F3F6F3] border-b border-[#E2E5E0] flex items-center gap-2">
                    <input
                      ref={(el) => {
                        quickNameRefs.current[lot.id] = el;
                      }}
                      type="text"
                      enterKeyHint="next"
                      placeholder="Saisie rapide : Entrepreneur..."
                      value={quickNames[lot.id] || ''}
                      onChange={(e) =>
                        setQuickNames((prev) => ({...prev, [lot.id]: e.target.value}))
                      }
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                          e.preventDefault();
                          quickAmountRefs.current[lot.id]?.focus();
                        }
                      }}
                      className="flex-1 min-w-0 min-h-[46px] rounded-xl border border-[#D4D9D4] bg-white px-3 text-sm font-semibold text-[#181C1A] focus:outline-none focus:border-[#0F4C3A]"
                    />
                    <input
                      ref={(el) => {
                        quickAmountRefs.current[lot.id] = el;
                      }}
                      type="text"
                      inputMode="decimal"
                      enterKeyHint="done"
                      placeholder="Montant"
                      value={quickAmounts[lot.id] || ''}
                      onChange={(e) =>
                        setQuickAmounts((prev) => ({...prev, [lot.id]: e.target.value}))
                      }
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                          e.preventDefault();
                          handleQuickAddRow(lot.id);
                        }
                      }}
                      className="w-32 sm:w-44 min-h-[46px] rounded-xl border border-[#D4D9D4] bg-white px-3 text-right text-sm font-mono-num font-bold text-[#181C1A] focus:outline-none focus:border-[#0F4C3A]"
                    />
                    <button
                      type="button"
                      onClick={() => handleQuickAddRow(lot.id)}
                      aria-label="Ajouter rapidement"
                      className="min-h-[46px] min-w-[46px] px-3 rounded-xl bg-[#0F4C3A] text-white font-bold text-sm hover:bg-[#0B3A2C] flex items-center justify-center shrink-0"
                    >
                      <Plus className="w-5 h-5" />
                    </button>
                  </div>

                  {/* Mobile-Ergonomic 2-Column Table: Entrepreneur | Montant */}
                  {draft.contractors.length === 0 ? (
                    <div className="p-6 text-center text-sm text-[#5C6660]">
                      Ajoutez au moins un entrepreneur pour saisir les prix.
                    </div>
                  ) : (
                    <div>
                      <table className="w-full border-collapse">
                        <thead>
                          <tr className="bg-[#F3F5F2] border-b border-[#E2E5E0]">
                            <th className="py-2.5 px-3 sm:px-5 text-left text-xs font-bold text-[#5C6660] w-[44%]">
                              Entrepreneur
                            </th>
                            <th className="py-2.5 px-3 sm:px-5 text-right text-xs font-bold text-[#5C6660] w-[56%]">
                              Montant
                            </th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-[#ECEFEA]">
                          {draft.contractors.map((contractor, cIdx) => {
                            const key = makeBidKey(lot.id, contractor.id);
                            const amount = draft.bids[key];
                            const isLowest = winningContractorIds.includes(contractor.id);

                            return (
                              <tr key={contractor.id} className="align-middle">
                                <td className="p-2 sm:px-4 sm:py-2.5 border-r border-[#ECEFEA]">
                                  <div className="flex items-center gap-1">
                                    <input
                                      type="text"
                                      value={contractor.name}
                                      maxLength={BLUEPRINT_LIMITS.MAX_CONTRACTOR_NAME_LEN}
                                      onChange={(e) =>
                                        handleUpdateContractorName(contractor.id, e.target.value)
                                      }
                                      aria-label="Nom de l'entrepreneur"
                                      className="w-full min-h-[44px] rounded-lg border border-transparent hover:border-[#D4D9D4] focus:border-[#0F4C3A] bg-[#FAFBF9] focus:bg-white px-2 text-sm font-bold text-[#181C1A] focus:outline-none"
                                    />
                                    {draft.contractors.length > 1 && (
                                      <button
                                        type="button"
                                        onClick={() => handleRemoveContractor(contractor.id)}
                                        aria-label={`Supprimer ${contractor.name}`}
                                        className="min-h-[40px] min-w-[34px] flex items-center justify-center rounded-lg text-[#7A847E] hover:text-red-600 hover:bg-red-50 shrink-0"
                                      >
                                        <Trash2 className="w-3.5 h-3.5" />
                                      </button>
                                    )}
                                  </div>
                                </td>

                                <td className="p-2 sm:px-4 sm:py-2.5">
                                  <PriceInput
                                    value={amount}
                                    isLowest={isLowest}
                                    ariaLabel={`Montant de ${contractor.name}`}
                                    onChange={(val) => handleBidAmount(lot.id, contractor.id, val)}
                                    onEnterNext={() => focusNextPriceInput(lot.id, cIdx)}
                                    inputRef={(el) => {
                                      priceInputRefs.current[key] = el;
                                    }}
                                  />
                                </td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>

                      {/* Lot Bottom Summary */}
                      <div className="px-4 sm:px-5 py-3 bg-[#FAFBF9] border-t border-[#ECEFEA] flex flex-wrap items-center justify-between gap-2">
                        <button
                          type="button"
                          onClick={handleAddContractor}
                          disabled={draft.contractors.length >= BLUEPRINT_LIMITS.MAX_CONTRACTORS}
                          className="inline-flex items-center gap-1.5 text-xs font-bold text-[#0F4C3A] hover:underline min-h-[40px]"
                        >
                          <Plus className="w-4 h-4" />
                          <span>Ajouter une ligne</span>
                        </button>

                        {minAmount !== null ? (
                          <div className="text-xs sm:text-sm font-bold text-[#15803D] font-mono-num">
                            Moins-disant : {formatMontant(minAmount)}
                          </div>
                        ) : (
                          <span className="text-xs text-[#7A847E]">
                            Tapez sur « Montant » pour saisir
                          </span>
                        )}
                      </div>
                    </div>
                  )}
                </section>
              );
            })
          )}
        </div>
      )}

      {/* MATRIX MODE: Multi-lot cross comparison table */}
      {viewMode === 'matrix' && (
        <section className="rounded-2xl bg-white border border-[#E2E5E0] overflow-hidden">
          <div className="px-4 py-3 border-b border-[#ECEFEA] flex flex-wrap items-center justify-between gap-2 bg-[#FAFBF9]">
            <h2 className="text-sm sm:text-base font-bold text-[#181C1A]">
              Tableau comparatif (Moins-disant encadré en vert)
            </h2>
            <span className="text-xs text-[#5C6660] tabular-nums">
              {draft.projects.length} lot(s) · {draft.contractors.length} entrepreneur(s)
            </span>
          </div>

          {draft.projects.length === 0 || draft.contractors.length === 0 ? (
            <div className="p-8 text-center text-sm text-[#5C6660]">
              Ajoutez au moins un lot et un entrepreneur.
            </div>
          ) : (
            <div className="overflow-x-auto bid-scroll">
              <table className="w-full border-collapse text-left min-w-[640px]">
                <thead>
                  <tr className="bg-[#F3F5F2] border-b border-[#E2E5E0]">
                    <th className="sticky left-0 z-10 bg-[#F3F5F2] px-4 py-3 text-xs sm:text-sm font-bold text-[#181C1A] min-w-[190px] border-r border-[#E2E5E0]">
                      Lot
                    </th>
                    {draft.contractors.map((contractor) => (
                      <th
                        key={contractor.id}
                        className="px-3 py-2.5 text-center min-w-[185px] border-r border-[#E2E5E0] align-top"
                      >
                        <div className="flex items-center gap-1">
                          <input
                            type="text"
                            value={contractor.name}
                            maxLength={BLUEPRINT_LIMITS.MAX_CONTRACTOR_NAME_LEN}
                            onChange={(e) =>
                              handleUpdateContractorName(contractor.id, e.target.value)
                            }
                            aria-label="Nom de l'entrepreneur"
                            className="w-full min-h-[38px] rounded-lg bg-white border border-[#D4D9D4] px-2.5 text-center text-xs sm:text-sm font-bold text-[#181C1A] focus:outline-none focus:border-[#0F4C3A]"
                          />
                          {draft.contractors.length > 1 && (
                            <button
                              type="button"
                              onClick={() => handleRemoveContractor(contractor.id)}
                              aria-label={`Supprimer ${contractor.name}`}
                              className="min-h-[38px] min-w-[34px] flex items-center justify-center rounded-lg text-[#7A847E] hover:text-red-600 hover:bg-red-50 transition-colors shrink-0"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>
                        <p className="text-[11px] font-medium text-[#5C6660] mt-1 tabular-nums">
                          Moins-disant : {winCounts[contractor.id] ?? 0} lot(s)
                        </p>
                      </th>
                    ))}
                    <th className="px-4 py-3 text-center text-xs sm:text-sm font-bold text-[#0F4C3A] min-w-[170px]">
                      Moins-disant
                    </th>
                  </tr>
                </thead>

                <tbody className="divide-y divide-[#ECEFEA]">
                  {visibleLots.map((lot) => {
                    const {minAmount, winningContractorIds} = getProjectLowestBid(
                      lot.id,
                      draft.contractors,
                      draft.bids
                    );
                    const winningNames = draft.contractors
                      .filter((c) => winningContractorIds.includes(c.id))
                      .map((c) => c.name)
                      .join(' / ');

                    return (
                      <tr key={lot.id} className="hover:bg-[#FAFBF9]/60">
                        <td className="sticky left-0 z-10 bg-white px-3 py-3 border-r border-[#E2E5E0] align-middle">
                          <div className="flex items-start justify-between gap-2">
                            <div className="flex-1 space-y-1">
                              <div className="text-xs font-bold text-[#0F4C3A] tabular-nums">
                                Lot {String(lot.number).padStart(2, '0')}
                              </div>
                              <input
                                type="text"
                                value={lot.name}
                                maxLength={BLUEPRINT_LIMITS.MAX_PROJECT_NAME_LEN}
                                placeholder="Désignation (optionnel)"
                                onChange={(e) => handleUpdateLotName(lot.id, e.target.value)}
                                className="w-full min-h-[34px] rounded-lg border border-transparent hover:border-[#D4D9D4] focus:border-[#0F4C3A] focus:bg-white bg-[#FAFBF9] px-2 text-xs text-[#181C1A] focus:outline-none"
                              />
                            </div>
                            {draft.projects.length > 1 && (
                              <button
                                type="button"
                                onClick={() => handleRemoveLot(lot.id)}
                                aria-label={`Supprimer Lot ${lot.number}`}
                                className="min-h-[34px] min-w-[34px] flex items-center justify-center rounded-lg text-[#7A847E] hover:text-red-600 hover:bg-red-50 transition-colors"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            )}
                          </div>
                        </td>

                        {draft.contractors.map((contractor) => {
                          const key = makeBidKey(lot.id, contractor.id);
                          const amount = draft.bids[key];
                          const isLowest = winningContractorIds.includes(contractor.id);

                          return (
                            <td
                              key={contractor.id}
                              className="p-2 border-r border-[#E2E5E0] align-middle"
                            >
                              <PriceInput
                                compact
                                value={amount}
                                isLowest={isLowest}
                                ariaLabel={`Montant ${contractor.name} Lot ${lot.number}`}
                                onChange={(val) => handleBidAmount(lot.id, contractor.id, val)}
                              />
                            </td>
                          );
                        })}

                        <td className="px-3 py-3 text-center align-middle bg-[#F0FDF4]/60">
                          {minAmount !== null ? (
                            <div className="space-y-0.5">
                              <p className="text-sm font-bold text-[#15803D] font-mono-num">
                                {formatMontant(minAmount)}
                              </p>
                              <p className="text-xs font-medium text-[#166534] truncate max-w-[155px] mx-auto">
                                {winningNames}
                              </p>
                            </div>
                          ) : (
                            <span className="text-xs text-[#7A847E]">—</span>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </section>
      )}

      <ImportLotsModal
        isOpen={isImportLotsOpen}
        existingLots={draft.projects}
        allTenders={allTenders}
        currentTenderId={draft.id}
        onClose={() => setIsImportLotsOpen(false)}
        onImportLots={handleImportLotsList}
      />
    </div>
  );
};
