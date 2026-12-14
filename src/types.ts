export interface ProjectItem {
  id: string;
  number: number;
  name: string;
}

export interface ContractorItem {
  id: string;
  name: string;
}

export interface TenderRecord {
  id: string;
  ownerId: string;
  tenderNumber: string;
  tenderDate: string; // YYYY-MM-DD
  tenderTime: string; // HH:MM or ''
  wilayaCode: string; // '01' .. '58'
  wilayaName: string;
  title: string;
  reminderEnabled: boolean;
  projects: ProjectItem[];
  contractors: ContractorItem[];
  bids: Record<string, number>; // key: `${projectId}__${contractorId}`
  createdAtMs: number;
  updatedAtMs: number;
}

export interface UserProfile {
  uid: string;
  displayName: string;
  email?: string;
  notificationsEnabled: boolean;
}

export type AppTab = 'tenders' | 'alerts' | 'settings';

export const BLUEPRINT_LIMITS = {
  MAX_TENDER_NUMBER_LEN: 60,
  MAX_TITLE_LEN: 160,
  MAX_WILAYA_NAME_LEN: 60,
  MAX_PROJECT_NAME_LEN: 240,
  MAX_CONTRACTOR_NAME_LEN: 120,
  MAX_PROJECTS: 120,
  MAX_CONTRACTORS: 30,
  MAX_BIDS: 3600,
  DATE_PATTERN: /^\d{4}-\d{2}-\d{2}$/,
  TIME_PATTERN: /^\d{2}:\d{2}$/,
  WILAYA_CODE_PATTERN: /^\d{2}$/,
} as const;

export function makeBidKey(projectId: string, contractorId: string): string {
  return `${projectId}__${contractorId}`;
}
