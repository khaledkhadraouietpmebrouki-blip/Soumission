import {TenderRecord, makeBidKey} from '../types';
import {getProjectLowestBid} from './bidCalculations';

export interface PreviousLotMatch {
  tenderId: string;
  tenderNumber: string;
  tenderDate: string;
  wilayaCode: string;
  wilayaName: string;
  lotId: string;
  lotNumber: number;
  lotName: string;
  minAmount: number | null;
  winningContractorNames: string[];
  bids: Array<{contractorName: string; amount: number; isLowest: boolean}>;
}

const BOILERPLATE_WORDS = new Set([
  'aeg',
  'aaeg',
  'maison',
  'maisons',
  'villa',
  'cite',
  'cité',
  'sise',
  'sis',
  'lotissement',
  'lot',
  'projet',
  'travaux',
  'racc',
  'raccordement',
  'deplt',
  'déplt',
  'deplacement',
  'rx',
  'reseau',
  'gaz',
  'genant',
  'gênant',
  'logts',
  'logements',
  'rcn',
  'tpr',
  'et',
  'de',
  'du',
  'des',
  'la',
  'le',
  'les',
  'au',
  'aux',
  'en',
  'par',
  'pour',
  'avec',
]);

export function normalizeLotText(raw: string): string {
  return raw
    .replace(/^\s*\d{6,16}\s*[—–-]\s*/g, '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/\ba\.?\s*e\.?\s*g\.?\b/g, 'aeg')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

export function extractAffaireNumber(raw: string): string | null {
  const m = /\b(\d{8,16})\b/.exec(raw);
  return m ? m[1] : null;
}

function getDistinctiveTokens(normalized: string): string[] {
  return normalized
    .split(/\s+/)
    .filter((t) => t.length >= 2 && !BOILERPLATE_WORDS.has(t));
}

export function areLotNamesMatching(nameA: string, nameB: string): boolean {
  const affA = extractAffaireNumber(nameA);
  const affB = extractAffaireNumber(nameB);
  if (affA && affB && affA === affB) {
    return true;
  }

  const normA = normalizeLotText(nameA);
  const normB = normalizeLotText(nameB);
  if (normA.length < 6 || normB.length < 6) {
    return false;
  }
  if (normA === normB) {
    return true;
  }

  const tokensA = getDistinctiveTokens(normA);
  const tokensB = getDistinctiveTokens(normB);
  if (tokensA.length < 2 || tokensB.length < 2) {
    return false;
  }

  const setA = new Set(tokensA);
  const setB = new Set(tokensB);
  let overlap = 0;
  for (const t of setA) {
    if (setB.has(t)) overlap++;
  }

  if (overlap < 2) return false;
  const minSize = Math.min(setA.size, setB.size);
  const unionSize = new Set([...setA, ...setB]).size;
  const containment = overlap / minSize;
  const jaccard = overlap / unionSize;

  return jaccard >= 0.72 || (containment >= 0.85 && overlap >= 3);
}

export function findPreviousMatchesForLot(
  lotName: string,
  currentTenderId: string | null,
  allTenders: TenderRecord[]
): PreviousLotMatch[] {
  if (!lotName || lotName.trim().length < 4) return [];

  const matches: PreviousLotMatch[] = [];

  for (const tender of allTenders) {
    if (currentTenderId && tender.id === currentTenderId) continue;

    for (const lot of tender.projects) {
      if (!areLotNamesMatching(lotName, lot.name)) continue;

      const {minAmount, winningContractorIds} = getProjectLowestBid(
        lot.id,
        tender.contractors,
        tender.bids
      );

      const bids = tender.contractors
        .map((c) => {
          const amount = tender.bids[makeBidKey(lot.id, c.id)];
          if (typeof amount !== 'number' || !Number.isFinite(amount) || amount <= 0) {
            return null;
          }
          return {
            contractorName: c.name,
            amount,
            isLowest: winningContractorIds.includes(c.id),
          };
        })
        .filter((b): b is {contractorName: string; amount: number; isLowest: boolean} => b !== null)
        .sort((a, b) => a.amount - b.amount);

      const winningContractorNames = tender.contractors
        .filter((c) => winningContractorIds.includes(c.id))
        .map((c) => c.name);

      matches.push({
        tenderId: tender.id,
        tenderNumber: tender.tenderNumber,
        tenderDate: tender.tenderDate,
        wilayaCode: tender.wilayaCode,
        wilayaName: tender.wilayaName,
        lotId: lot.id,
        lotNumber: lot.number,
        lotName: lot.name,
        minAmount,
        winningContractorNames,
        bids,
      });
    }
  }

  // Most recent consultations first
  return matches.sort((a, b) => b.tenderDate.localeCompare(a.tenderDate));
}

export function countRepeatedLotsInTender(
  tender: TenderRecord,
  allTenders: TenderRecord[]
): number {
  let count = 0;
  for (const lot of tender.projects) {
    if (findPreviousMatchesForLot(lot.name, tender.id, allTenders).length > 0) {
      count++;
    }
  }
  return count;
}
