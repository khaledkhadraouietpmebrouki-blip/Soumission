import {
  AlertTriangle,
  Bell,
  Calendar,
  Camera,
  ChevronRight,
  Clock,
  FileSpreadsheet,
  History,
  Image as ImageIcon,
  Plus,
  Search,
  Volume2,
} from 'lucide-react';
import React, {useMemo, useState} from 'react';
import {TenderRecord} from '../types';
import {formatMontant} from '../utils/bidCalculations';
import {
  formatShortDateFR,
  getTenderSortKey,
  getTenderUrgency,
} from '../utils/dateAndReminders';
import {countRepeatedLotsInTender} from '../utils/projectHistory';

interface TendersListViewProps {
  tenders: TenderRecord[];
  loading: boolean;
  nowMs: number;
  soundBlocked?: boolean;
  onSelectTender: (tender: TenderRecord) => void;
  onCreateNew: () => void;
  onScanSheet: () => void;
  onExportImage: (tender: TenderRecord) => void;
  onAddSample: () => void;
  onGoToAlerts: () => void;
  onOpenSearch: () => void;
  onPlayAlertSound: () => void;
}

type FilterKey = 'all' | 'upcoming' | 'within24h' | 'past';

export const TendersListView: React.FC<TendersListViewProps> = ({
  tenders,
  loading,
  nowMs,
  soundBlocked = false,
  onSelectTender,
  onCreateNew,
  onScanSheet,
  onExportImage,
  onAddSample,
  onGoToAlerts,
  onOpenSearch,
  onPlayAlertSound,
}) => {
  const [searchTerm, setSearchTerm] = useState('');
  const [filter, setFilter] = useState<FilterKey>('all');

  const sortedTenders = useMemo(
    () => [...tenders].sort((a, b) => getTenderSortKey(a).localeCompare(getTenderSortKey(b))),
    [tenders]
  );

  const urgent24hAlerts = useMemo(
    () =>
      sortedTenders.filter(
        (t) => t.reminderEnabled && getTenderUrgency(t.tenderDate, t.tenderTime, nowMs).isWithin24h
      ),
    [sortedTenders, nowMs]
  );

  const counts = useMemo(() => {
    let upcoming = 0;
    let within24h = 0;
    let past = 0;
    for (const t of sortedTenders) {
      const u = getTenderUrgency(t.tenderDate, t.tenderTime, nowMs);
      if (u.isRemaining) upcoming++;
      else past++;
      if (u.isWithin24h) within24h++;
    }
    return {all: sortedTenders.length, upcoming, within24h, past};
  }, [sortedTenders, nowMs]);

  const filteredTenders = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    const qDigits = q.replace(/[\s\u00a0\u202f.,]/g, '');
    const hasDigits = /\d/.test(qDigits);

    return sortedTenders.filter((t) => {
      const u = getTenderUrgency(t.tenderDate, t.tenderTime, nowMs);
      if (filter === 'within24h' && !u.isWithin24h) return false;
      if (filter === 'upcoming' && !u.isRemaining) return false;
      if (filter === 'past' && u.isRemaining) return false;

      if (!q) return true;
      if (
        t.tenderNumber.toLowerCase().includes(q) ||
        t.wilayaName.toLowerCase().includes(q) ||
        t.wilayaCode.includes(q)
      ) {
        return true;
      }
      if (t.projects.some((p) => p.name.toLowerCase().includes(q))) {
        return true;
      }
      if (t.contractors.some((c) => c.name.toLowerCase().includes(q))) {
        return true;
      }
      if (
        hasDigits &&
        Object.values(t.bids).some((val) => {
          if (typeof val !== 'number' || val <= 0) return false;
          const formatted = formatMontant(val).toLowerCase();
          return (
            formatted.includes(q) ||
            String(val).replace('.', '').includes(qDigits) ||
            formatted.replace(/[\s.,]/g, '').includes(qDigits)
          );
        })
      ) {
        return true;
      }
      return false;
    });
  }, [sortedTenders, searchTerm, filter, nowMs]);

  const upcomingFiltered = useMemo(
    () =>
      filteredTenders.filter(
        (t) => getTenderUrgency(t.tenderDate, t.tenderTime, nowMs).isRemaining
      ),
    [filteredTenders, nowMs]
  );

  const pastFiltered = useMemo(
    () =>
      filteredTenders
        .filter((t) => !getTenderUrgency(t.tenderDate, t.tenderTime, nowMs).isRemaining)
        .reverse(),
    [filteredTenders, nowMs]
  );

  if (loading) {
    return (
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4 py-4">
        {[1, 2, 3].map((idx) => (
          <div
            key={idx}
            className="h-44 rounded-2xl bg-white border border-[#E2E5E0] p-5 animate-pulse space-y-3"
          >
            <div className="h-3 w-1/2 bg-[#E9ECE8] rounded" />
            <div className="h-6 w-2/3 bg-[#E9ECE8] rounded" />
            <div className="h-4 w-full bg-[#F1F3F0] rounded" />
          </div>
        ))}
      </div>
    );
  }

  const renderTenderCard = (tender: TenderRecord) => {
    const urgency = getTenderUrgency(tender.tenderDate, tender.tenderTime, nowMs);
    const timeLabel = tender.tenderTime || '09:00';
    const repeatedCount = countRepeatedLotsInTender(tender, tenders);

    return (
      <article
        key={tender.id}
        className={`rounded-2xl bg-white border p-5 flex flex-col justify-between gap-4 transition-colors ${
          urgency.isWithin24h
            ? 'border-[#F59E0B] bg-[#FFFDF8]'
            : !urgency.isRemaining
              ? 'border-[#E2E5E0] opacity-85'
              : 'border-[#E2E5E0] hover:border-[#C5CBC7]'
        }`}
      >
        <div
          role="button"
          tabIndex={0}
          onClick={() => onSelectTender(tender)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' || e.key === ' ') {
              e.preventDefault();
              onSelectTender(tender);
            }
          }}
          className="space-y-3 cursor-pointer focus:outline-none"
        >
          <div className="flex items-start justify-between gap-2">
            <div>
              <p className="text-xs font-bold text-[#0F4C3A]">
                {tender.wilayaName} ({tender.wilayaCode})
              </p>
              <h3 className="text-lg font-extrabold text-[#181C1A] font-display mt-0.5">
                Consultation N° {tender.tenderNumber}
              </h3>
            </div>
            <ChevronRight className="w-5 h-5 text-[#7A847E] shrink-0 mt-1" />
          </div>

          {/* Date & Time Block */}
          <div
            className={`rounded-xl px-3.5 py-2.5 flex items-center justify-between gap-2 text-xs tabular-nums ${
              urgency.isWithin24h
                ? 'bg-[#FEF3C7] text-[#92400E]'
                : urgency.isRemaining
                  ? 'bg-[#ECFDF5] text-[#065F46]'
                  : 'bg-[#F3F5F2] text-[#5C6660]'
            }`}
          >
            <div className="flex items-center gap-3 flex-wrap font-bold">
              <span className="inline-flex items-center gap-1.5">
                <Calendar className="w-3.5 h-3.5 shrink-0" />
                <span>{formatShortDateFR(tender.tenderDate, true)}</span>
              </span>
              <span className="inline-flex items-center gap-1">
                <Clock className="w-3.5 h-3.5 shrink-0" />
                <span>{timeLabel}</span>
              </span>
            </div>

            <span className="font-extrabold whitespace-nowrap inline-flex items-center gap-1">
              {urgency.isWithin24h && <Bell className="w-3.5 h-3.5" />}
              <span>{urgency.countdownText}</span>
            </span>
          </div>

          <div className="flex items-center justify-between text-xs text-[#5C6660] tabular-nums">
            <span>
              {tender.projects.length} lot(s) · {tender.contractors.length} entrepreneur(s)
            </span>
            {tender.reminderEnabled && urgency.isRemaining && (
              <span className="inline-flex items-center gap-1 text-[#0F4C3A] font-semibold">
                <Volume2 className="w-3.5 h-3.5" />
                <span>Alerte 24h</span>
              </span>
            )}
          </div>

          {repeatedCount > 0 && (
            <div className="rounded-lg bg-[#FFFBEB] border border-[#F59E0B]/40 px-2.5 py-1.5 text-[11px] font-bold text-[#92400E] flex items-center gap-1.5">
              <History className="w-3.5 h-3.5 text-[#B45309] shrink-0" />
              <span>{repeatedCount} projet(s) déjà consulté(s) auparavant</span>
            </div>
          )}
        </div>

        <div className="pt-3 border-t border-[#ECEFEA] flex items-center justify-between gap-2">
          <button
            type="button"
            onClick={() => onSelectTender(tender)}
            className="flex-1 min-h-[44px] rounded-xl bg-[#F3F5F2] hover:bg-[#E7EBE6] text-xs sm:text-sm font-semibold text-[#181C1A] transition-colors"
          >
            Ouvrir le tableau
          </button>
          <button
            type="button"
            onClick={() => onExportImage(tender)}
            title="Imprimer en image"
            aria-label={`Imprimer Consultation ${tender.tenderNumber} en image`}
            className="min-h-[44px] px-3.5 rounded-xl border border-[#D4D9D4] hover:border-[#0F4C3A] text-xs font-semibold text-[#0F4C3A] inline-flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0"
          >
            <ImageIcon className="w-4 h-4" />
            <span>Image</span>
          </button>
        </div>
      </article>
    );
  };

  return (
    <div className="space-y-5 pb-24 lg:pb-10">
      {/* 24-Hour Urgent Sound Alert Banner */}
      {urgent24hAlerts.length > 0 && (
        <section className="rounded-2xl bg-[#FFFBEB] border border-[#F59E0B] p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-start gap-3">
            <AlertTriangle className="w-5 h-5 text-[#B45309] shrink-0 mt-0.5" />
            <div className="space-y-1">
              <h2 className="text-sm font-bold text-[#78350F]">
                Alerte 24h : {urgent24hAlerts.length} consultation(s) dans moins de 24 heures
              </h2>
              <p className="text-xs text-[#92400E] tabular-nums">
                {urgent24hAlerts
                  .map((t) => {
                    const u = getTenderUrgency(t.tenderDate, t.tenderTime, nowMs);
                    return `N° ${t.tenderNumber} (${t.wilayaName}) · ${formatShortDateFR(t.tenderDate)} à ${t.tenderTime || '09:00'} (${u.countdownText})`;
                  })
                  .join(' · ')}
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={onPlayAlertSound}
              className="min-h-[40px] px-3.5 rounded-xl bg-white border border-[#F59E0B] text-[#92400E] text-xs font-bold hover:bg-[#FEF3C7] transition-colors inline-flex items-center gap-1.5 whitespace-nowrap"
            >
              <Volume2 className="w-4 h-4" />
              <span>{soundBlocked ? 'Activer le son' : 'Sonnerie'}</span>
            </button>
            <button
              type="button"
              onClick={onGoToAlerts}
              className="min-h-[40px] px-4 rounded-xl bg-[#D97706] text-white text-xs font-bold hover:bg-[#B45309] transition-colors whitespace-nowrap"
            >
              Rappels
            </button>
          </div>
        </section>
      )}

      {/* Search & Filter Controls */}
      {tenders.length > 0 && (
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
          <div className="flex items-center gap-2 flex-1 max-w-lg">
            <div className="relative flex-1">
              <Search className="w-4 h-4 text-[#5C6660] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="search"
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                placeholder="Rechercher N°, Wilaya, lot, entrepreneur ou prix..."
                className="w-full min-h-[44px] rounded-xl border border-[#D4D9D4] bg-white pl-10 pr-3.5 text-sm text-[#181C1A] focus:outline-none focus:border-[#0F4C3A]"
              />
            </div>
            <button
              type="button"
              onClick={onOpenSearch}
              title="Rechercher un projet, entrepreneur ou montant dans les anciennes consultations"
              className="min-h-[44px] px-3.5 rounded-xl border border-[#D4D9D4] bg-white hover:bg-[#FAFBF9] text-xs font-bold text-[#0F4C3A] inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
            >
              <Search className="w-3.5 h-3.5" />
              <span>Anciennes</span>
            </button>
          </div>

          <div className="flex items-center gap-1 p-1 bg-[#E9ECE8] rounded-xl overflow-x-auto">
            {(
              [
                {key: 'all', label: `Toutes (${counts.all})`},
                {key: 'upcoming', label: `À venir (${counts.upcoming})`},
                {key: 'within24h', label: `Sous 24h (${counts.within24h})`},
                {key: 'past', label: `Passées (${counts.past})`},
              ] as const
            ).map((item) => (
              <button
                key={item.key}
                type="button"
                onClick={() => setFilter(item.key)}
                className={`min-h-[36px] px-3.5 rounded-lg text-xs font-semibold whitespace-nowrap shrink-0 transition-colors tabular-nums ${
                  filter === item.key
                    ? 'bg-white text-[#181C1A]'
                    : 'text-[#5C6660] hover:text-[#181C1A]'
                }`}
              >
                {item.label}
              </button>
            ))}
          </div>
        </div>
      )}

      {/* Empty State */}
      {tenders.length === 0 ? (
        <section className="rounded-2xl bg-white border border-[#E2E5E0] p-8 sm:p-12 text-center max-w-xl mx-auto space-y-4">
          <div className="w-14 h-14 rounded-2xl bg-[#ECFDF5] text-[#0F4C3A] flex items-center justify-center mx-auto">
            <FileSpreadsheet className="w-7 h-7" />
          </div>
          <div className="space-y-1.5">
            <h2 className="text-xl font-bold text-[#181C1A]">Aucune consultation enregistrée</h2>
            <p className="text-sm text-[#5C6660] leading-relaxed">
              Ajoutez votre première consultation avec sa date et son heure pour recevoir l’alerte sonore 24h avant, ou scannez directement une feuille manuscrite.
            </p>
          </div>
          <div className="flex flex-col sm:flex-row items-center justify-center gap-2.5 pt-2">
            <button
              type="button"
              onClick={onScanSheet}
              className="w-full sm:w-auto min-h-[48px] inline-flex items-center justify-center gap-2 px-5 rounded-xl bg-[#0F4C3A] text-white text-sm font-semibold hover:bg-[#0B3A2C] transition-colors"
            >
              <Camera className="w-4 h-4" />
              <span>Scanner une feuille</span>
            </button>
            <button
              type="button"
              onClick={onCreateNew}
              className="w-full sm:w-auto min-h-[48px] inline-flex items-center justify-center gap-2 px-5 rounded-xl border border-[#D4D9D4] bg-white text-[#181C1A] text-sm font-semibold hover:bg-[#FAFBF9] transition-colors"
            >
              <Plus className="w-4 h-4 text-[#0F4C3A]" />
              <span>Saisie manuelle</span>
            </button>
          </div>
          <button
            type="button"
            onClick={onAddSample}
            className="text-xs font-semibold text-[#0F4C3A] hover:underline pt-1"
          >
            Ajouter un exemple (120/2026)
          </button>
        </section>
      ) : filteredTenders.length === 0 ? (
        <div className="rounded-2xl bg-white border border-[#E2E5E0] p-8 text-center text-sm text-[#5C6660]">
          Aucune consultation ne correspond à votre recherche.
        </div>
      ) : filter === 'all' ? (
        <div className="space-y-6">
          {upcomingFiltered.length > 0 && (
            <section className="space-y-3">
              <div className="flex items-center justify-between px-1">
                <h2 className="text-sm font-extrabold text-[#181C1A] flex items-center gap-2">
                  <Clock className="w-4 h-4 text-[#0F4C3A]" />
                  <span>Consultations à venir — Date &amp; Heure ({upcomingFiltered.length})</span>
                </h2>
              </div>
              <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
                {upcomingFiltered.map(renderTenderCard)}
              </div>
            </section>
          )}

          {pastFiltered.length > 0 && (
            <section className="space-y-3">
              <h2 className="text-sm font-bold text-[#5C6660] px-1">
                Échéances passées ({pastFiltered.length})
              </h2>
              <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
                {pastFiltered.map(renderTenderCard)}
              </div>
            </section>
          )}
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          {filteredTenders.map(renderTenderCard)}
        </div>
      )}
    </div>
  );
};
