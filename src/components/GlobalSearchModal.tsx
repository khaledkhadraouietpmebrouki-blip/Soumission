import {
  Calendar,
  Check,
  ChevronRight,
  History,
  Search,
  UserCheck,
  X,
} from 'lucide-react';
import React, {useEffect, useMemo, useRef, useState} from 'react';
import {TenderRecord, makeBidKey} from '../types';
import {formatMontant, getProjectLowestBid} from '../utils/bidCalculations';
import {formatShortDateFR, getTenderUrgency} from '../utils/dateAndReminders';
import {findPreviousMatchesForLot, normalizeLotText} from '../utils/projectHistory';

interface GlobalSearchModalProps {
  isOpen: boolean;
  tenders: TenderRecord[];
  onClose: () => void;
  onSelectTender: (tender: TenderRecord) => void;
}

type SearchScope = 'all' | 'lot' | 'contractor' | 'price';

interface SearchResultItem {
  tender: TenderRecord;
  lotId: string;
  lotNumber: number;
  lotName: string;
  matchedBids: Array<{
    contractorName: string;
    amount: number;
    isLowest: boolean;
    isMatch: boolean;
  }>;
}

function normalizeDigits(text: string): string {
  return text.replace(/[\s\u00a0\u202f.,]/g, '');
}

export const GlobalSearchModal: React.FC<GlobalSearchModalProps> = ({
  isOpen,
  tenders,
  onClose,
  onSelectTender,
}) => {
  const [queryText, setQueryText] = useState('');
  const [scope, setScope] = useState<SearchScope>('all');
  const [onlyPast, setOnlyPast] = useState(false);
  const inputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    const timer = window.setTimeout(() => {
      inputRef.current?.focus();
    }, 40);
    return () => window.clearTimeout(timer);
  }, [isOpen]);

  const scopedTenders = useMemo(() => {
    if (!onlyPast) return tenders;
    const now = Date.now();
    return tenders.filter((t) => !getTenderUrgency(t.tenderDate, t.tenderTime, now).isRemaining);
  }, [tenders, onlyPast]);

  const results = useMemo<SearchResultItem[]>(() => {
    const qRaw = queryText.trim();
    if (!qRaw) return [];

    const qNorm = normalizeLotText(qRaw);
    const qLower = qRaw.toLowerCase();
    const qDigits = normalizeDigits(qRaw);
    const hasDigits = /\d/.test(qDigits);

    const out: SearchResultItem[] = [];

    for (const tender of scopedTenders) {
      for (const lot of tender.projects) {
        const lotNorm = normalizeLotText(lot.name);
        const lotRawLower = `${lot.number} ${lot.name}`.toLowerCase();
        const lotMatches =
          (scope === 'all' || scope === 'lot') &&
          ((qNorm.length > 0 && lotNorm.includes(qNorm)) ||
            lotRawLower.includes(qLower) ||
            tender.tenderNumber.toLowerCase().includes(qLower));

        const {winningContractorIds} = getProjectLowestBid(
          lot.id,
          tender.contractors,
          tender.bids
        );

        let contractorMatched = false;
        let priceMatched = false;

        const bidsWithStatus = tender.contractors
          .map((c) => {
            const amount = tender.bids[makeBidKey(lot.id, c.id)];
            const hasValidBid = typeof amount === 'number' && Number.isFinite(amount) && amount > 0;
            const cMatches =
              (scope === 'all' || scope === 'contractor') &&
              c.name.toLowerCase().includes(qLower);

            let pMatches = false;
            if (hasValidBid && (scope === 'all' || scope === 'price') && hasDigits) {
              const formatted = formatMontant(amount);
              const amountDigits = normalizeDigits(String(amount));
              const formattedDigits = normalizeDigits(formatted);
              pMatches =
                formatted.toLowerCase().includes(qLower) ||
                amountDigits.includes(qDigits) ||
                formattedDigits.includes(qDigits);
            }

            if (cMatches && (hasValidBid || scope === 'contractor')) {
              contractorMatched = true;
            }
            if (pMatches) {
              priceMatched = true;
            }

            if (!hasValidBid && !cMatches) return null;

            return {
              contractorName: c.name,
              amount: hasValidBid ? amount : 0,
              isLowest: hasValidBid && winningContractorIds.includes(c.id),
              isMatch: cMatches || pMatches,
            };
          })
          .filter(
            (
              b
            ): b is {
              contractorName: string;
              amount: number;
              isLowest: boolean;
              isMatch: boolean;
            } => b !== null
          )
          .sort((a, b) => {
            if (a.isMatch !== b.isMatch) return a.isMatch ? -1 : 1;
            if (a.amount > 0 && b.amount > 0) return a.amount - b.amount;
            return b.amount - a.amount;
          });

        if (lotMatches || contractorMatched || priceMatched) {
          out.push({
            tender,
            lotId: lot.id,
            lotNumber: lot.number,
            lotName: lot.name,
            matchedBids: bidsWithStatus,
          });
        }
      }
    }

    return out.sort((a, b) => b.tender.tenderDate.localeCompare(a.tender.tenderDate));
  }, [scopedTenders, queryText, scope]);

  const repeatedOverview = useMemo(() => {
    if (queryText.trim()) return [];
    const seen = new Set<string>();
    const list: Array<{
      tender: TenderRecord;
      lotNumber: number;
      lotName: string;
      lastWinAmount: number | null;
      lastWinners: string[];
      lastTenderNumber: string;
      lastTenderDate: string;
    }> = [];

    const sortedNewest = [...tenders].sort((a, b) => b.tenderDate.localeCompare(a.tenderDate));
    for (const tender of sortedNewest) {
      for (const lot of tender.projects) {
        const key = normalizeLotText(lot.name);
        if (!key || seen.has(key)) continue;
        const prevs = findPreviousMatchesForLot(lot.name, tender.id, tenders);
        if (prevs.length > 0) {
          seen.add(key);
          const withPrice = prevs.find((p) => p.minAmount !== null) ?? prevs[0];
          list.push({
            tender,
            lotNumber: lot.number,
            lotName: lot.name,
            lastWinAmount: withPrice.minAmount,
            lastWinners: withPrice.winningContractorNames,
            lastTenderNumber: withPrice.tenderNumber,
            lastTenderDate: withPrice.tenderDate,
          });
        }
      }
    }
    return list;
  }, [tenders, queryText]);

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/60 backdrop-blur-sm sm:p-4">
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="global-search-title"
        className="w-full max-w-2xl rounded-t-3xl sm:rounded-2xl bg-[#F6F7F5] border border-[#E2E5E0] max-h-[92vh] flex flex-col overflow-hidden"
      >
        <div className="bg-white border-b border-[#ECEFEA] px-5 pt-3 sm:pt-4 pb-4 space-y-3">
          <div className="sm:hidden w-10 h-1.5 bg-[#D4D9D4] rounded-full mx-auto" />

          <div className="flex items-center justify-between gap-2">
            <div>
              <h2 id="global-search-title" className="text-base sm:text-lg font-bold text-[#181C1A]">
                Rechercher dans les consultations
              </h2>
              <p className="text-xs text-[#5C6660]">
                Projet (lot), entrepreneur ou montant parmi les consultations enregistrées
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

          <div className="relative">
            <Search className="w-4 h-4 text-[#5C6660] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              ref={inputRef}
              type="search"
              value={queryText}
              onChange={(e) => setQueryText(e.target.value)}
              placeholder="Tapez un projet, un entrepreneur ou un prix..."
              className="w-full min-h-[46px] rounded-xl border border-[#D4D9D4] bg-[#FAFBF9] focus:bg-white pl-10 pr-4 text-sm sm:text-base text-[#181C1A] focus:outline-none focus:border-[#0F4C3A]"
            />
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-1 p-1 bg-[#E9ECE8] rounded-xl overflow-x-auto">
              {(
                [
                  {key: 'all', label: 'Tout'},
                  {key: 'lot', label: 'Projets'},
                  {key: 'contractor', label: 'Entrepreneurs'},
                  {key: 'price', label: 'Montants'},
                ] as const
              ).map((item) => (
                <button
                  key={item.key}
                  type="button"
                  onClick={() => setScope(item.key)}
                  className={`min-h-[34px] px-3 rounded-lg text-xs font-semibold whitespace-nowrap shrink-0 transition-colors ${
                    scope === item.key
                      ? 'bg-white text-[#181C1A]'
                      : 'text-[#5C6660] hover:text-[#181C1A]'
                  }`}
                >
                  {item.label}
                </button>
              ))}
            </div>

            <label className="inline-flex items-center gap-2 text-xs font-semibold text-[#181C1A] cursor-pointer px-1">
              <input
                type="checkbox"
                checked={onlyPast}
                onChange={(e) => setOnlyPast(e.target.checked)}
                className="w-4 h-4 accent-[#0F4C3A] rounded"
              />
              <span>Anciennes uniquement</span>
            </label>
          </div>
        </div>

        <div className="flex-1 overflow-y-auto p-4 sm:p-5 space-y-3 pb-safe">
          {queryText.trim() ? (
            results.length === 0 ? (
              <div className="rounded-2xl bg-white border border-[#E2E5E0] p-8 text-center text-sm text-[#5C6660]">
                Aucun résultat trouvé pour « {queryText.trim()} ».
              </div>
            ) : (
              <>
                <p className="text-xs font-bold text-[#5C6660] px-1 tabular-nums">
                  {results.length} résultat(s)
                </p>
                {results.map((item) => (
                  <article
                    key={`${item.tender.id}-${item.lotId}`}
                    className="rounded-2xl bg-white border border-[#E2E5E0] p-4 space-y-2.5"
                  >
                    <div
                      role="button"
                      tabIndex={0}
                      onClick={() => {
                        onSelectTender(item.tender);
                        onClose();
                      }}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' || e.key === ' ') {
                          e.preventDefault();
                          onSelectTender(item.tender);
                          onClose();
                        }
                      }}
                      className="flex items-start justify-between gap-3 cursor-pointer"
                    >
                      <div className="space-y-1">
                        <div className="flex items-center flex-wrap gap-2 text-xs text-[#5C6660] tabular-nums">
                          <span className="font-bold text-[#0F4C3A]">
                            Consultation N° {item.tender.tenderNumber}
                          </span>
                          <span aria-hidden="true">·</span>
                          <span>
                            {item.tender.wilayaName} ({item.tender.wilayaCode})
                          </span>
                          <span aria-hidden="true">·</span>
                          <span className="inline-flex items-center gap-1">
                            <Calendar className="w-3.5 h-3.5" />
                            <span>{formatShortDateFR(item.tender.tenderDate)}</span>
                          </span>
                        </div>
                        <h3 className="text-sm font-extrabold text-[#181C1A]">
                          Lot {String(item.lotNumber).padStart(2, '0')}
                          {item.lotName ? ` — ${item.lotName}` : ''}
                        </h3>
                      </div>

                      <ChevronRight className="w-5 h-5 text-[#7A847E] shrink-0 mt-1" />
                    </div>

                    {item.matchedBids.length > 0 ? (
                      <div className="rounded-xl border border-[#ECEFEA] divide-y divide-[#ECEFEA] overflow-hidden">
                        {item.matchedBids.map((bid, idx) => (
                          <div
                            key={`${bid.contractorName}-${idx}`}
                            className={`px-3 py-2 flex items-center justify-between gap-2 text-xs sm:text-sm ${
                              bid.isLowest
                                ? 'bg-[#ECFDF5] text-[#14532D]'
                                : bid.isMatch
                                  ? 'bg-[#FFFBEB]'
                                  : 'bg-white'
                            }`}
                          >
                            <div className="flex items-center gap-2 min-w-0">
                              {bid.isLowest ? (
                                <Check className="w-4 h-4 text-[#16A34A] shrink-0" />
                              ) : (
                                <UserCheck className="w-3.5 h-3.5 text-[#7A847E] shrink-0" />
                              )}
                              <span className="font-bold truncate">{bid.contractorName}</span>
                              {bid.isLowest && (
                                <span className="text-[11px] font-bold text-[#15803D] shrink-0">
                                  Moins-disant
                                </span>
                              )}
                            </div>

                            <span className="font-mono-num font-bold tabular-nums shrink-0">
                              {bid.amount > 0 ? formatMontant(bid.amount) : '—'}
                            </span>
                          </div>
                        ))}
                      </div>
                    ) : (
                      <p className="text-xs text-[#7A847E]">Aucun prix saisi pour ce lot.</p>
                    )}
                  </article>
                ))}
              </>
            )
          ) : repeatedOverview.length > 0 ? (
            <div className="space-y-2.5">
              <div className="flex items-center gap-2 px-1">
                <History className="w-4 h-4 text-[#B45309]" />
                <h3 className="text-xs sm:text-sm font-bold text-[#181C1A]">
                  Projets relancés détectés ({repeatedOverview.length})
                </h3>
              </div>
              {repeatedOverview.map((item, idx) => (
                <div
                  key={`${item.tender.id}-${item.lotNumber}-${idx}`}
                  role="button"
                  tabIndex={0}
                  onClick={() => {
                    onSelectTender(item.tender);
                    onClose();
                  }}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      onSelectTender(item.tender);
                      onClose();
                    }
                  }}
                  className="rounded-2xl bg-white border border-[#F59E0B]/60 p-3.5 flex items-center justify-between gap-3 cursor-pointer hover:bg-[#FFFDF7]"
                >
                  <div className="space-y-1 min-w-0">
                    <p className="text-xs font-bold text-[#B45309] tabular-nums">
                      Ancienne N° {item.lastTenderNumber} (le {formatShortDateFR(item.lastTenderDate)})
                    </p>
                    <p className="text-sm font-bold text-[#181C1A] truncate">
                      Lot {String(item.lotNumber).padStart(2, '0')} — {item.lotName}
                    </p>
                    {item.lastWinAmount !== null ? (
                      <p className="text-xs font-bold text-[#15803D] font-mono-num">
                        Moins-disant précédent :{' '}
                        {item.lastWinners.length > 0 ? `${item.lastWinners.join(' / ')} — ` : ''}
                        {formatMontant(item.lastWinAmount)}
                      </p>
                    ) : (
                      <p className="text-xs text-[#5C6660]">Aucun prix enregistré précédemment</p>
                    )}
                  </div>
                  <ChevronRight className="w-5 h-5 text-[#7A847E] shrink-0" />
                </div>
              ))}
            </div>
          ) : (
            <div className="rounded-2xl bg-white border border-[#E2E5E0] p-8 text-center text-sm text-[#5C6660]">
              Tapez un nom de projet, un entrepreneur ou un montant pour retrouver les prix des consultations précédentes.
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
