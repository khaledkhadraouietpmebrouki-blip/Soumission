import {ContractorItem, ProjectItem, makeBidKey} from '../types';

export interface LowestBidResult {
  minAmount: number | null;
  winningContractorIds: string[];
}

export function getProjectLowestBid(
  projectId: string,
  contractors: ContractorItem[],
  bids: Record<string, number>
): LowestBidResult {
  let minAmount: number | null = null;
  const winningContractorIds: string[] = [];

  for (const contractor of contractors) {
    const key = makeBidKey(projectId, contractor.id);
    const val = bids[key];
    if (typeof val === 'number' && Number.isFinite(val) && val > 0) {
      if (minAmount === null || val < minAmount) {
        minAmount = val;
        winningContractorIds.length = 0;
        winningContractorIds.push(contractor.id);
      } else if (val === minAmount) {
        winningContractorIds.push(contractor.id);
      }
    }
  }

  return {minAmount, winningContractorIds};
}

export function getContractorWinCounts(
  projects: ProjectItem[],
  contractors: ContractorItem[],
  bids: Record<string, number>
): Record<string, number> {
  const counts: Record<string, number> = {};
  for (const c of contractors) {
    counts[c.id] = 0;
  }
  for (const p of projects) {
    const {winningContractorIds} = getProjectLowestBid(p.id, contractors, bids);
    for (const cid of winningContractorIds) {
      counts[cid] = (counts[cid] ?? 0) + 1;
    }
  }
  return counts;
}

export function formatMontant(amount: number | undefined | null): string {
  if (amount === undefined || amount === null || !Number.isFinite(amount) || amount <= 0) {
    return '—';
  }
  return new Intl.NumberFormat('fr-FR', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })
    .format(amount)
    .replace(/\u202f|\u00a0/g, ' ');
}

export function parseFrenchAmount(rawValue: string): number {
  const cleaned = rawValue
    .replace(/\s+/g, '')
    .replace(/,/g, '.')
    .replace(/[^0-9.]/g, '');
  const parts = cleaned.split('.');
  const normalized =
    parts.length > 2 ? `${parts[0]}.${parts.slice(1).join('')}` : cleaned;
  const parsed = normalized ? Number(normalized) : 0;
  return Number.isFinite(parsed) && parsed > 0 ? parsed : 0;
}
