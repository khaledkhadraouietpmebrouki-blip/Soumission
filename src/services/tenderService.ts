import {
  Timestamp,
  collection,
  deleteDoc,
  doc,
  getDoc,
  limit,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
} from 'firebase/firestore';
import {OperationType, auth, db, handleFirestoreError} from '../firebase';
import {BLUEPRINT_LIMITS, ContractorItem, ProjectItem, TenderRecord, UserProfile} from '../types';
import {getTenderSortKey} from '../utils/dateAndReminders';

const LOCAL_TENDERS_KEY = 'daftar_munaqasat_tenders_v1';
const LOCAL_NOTIF_KEY = 'daftar_munaqasat_notif_v1';

export function generateSafeId(prefix = 'id'): string {
  const rand = Math.random().toString(36).slice(2, 10);
  const ts = Date.now().toString(36);
  return `${prefix}_${ts}_${rand}`.replace(/[^a-zA-Z0-9_-]/g, '');
}

function sanitizeProjects(projects: ProjectItem[]): ProjectItem[] {
  return projects.slice(0, BLUEPRINT_LIMITS.MAX_PROJECTS).map((p, idx) => ({
    id: (p.id || generateSafeId('p')).replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 64),
    number: Math.max(1, Math.min(999, Math.round(Number(p.number) || idx + 1))),
    name: String(p.name || '').trim().slice(0, BLUEPRINT_LIMITS.MAX_PROJECT_NAME_LEN),
  }));
}

function sanitizeContractors(contractors: ContractorItem[]): ContractorItem[] {
  return contractors.slice(0, BLUEPRINT_LIMITS.MAX_CONTRACTORS).map((c, idx) => ({
    id: (c.id || generateSafeId('c')).replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 64),
    name: (String(c.name || '').trim() || `Entrepreneur ${idx + 1}`).slice(
      0,
      BLUEPRINT_LIMITS.MAX_CONTRACTOR_NAME_LEN
    ),
  }));
}

function sanitizeBids(bids: Record<string, number>): Record<string, number> {
  const clean: Record<string, number> = {};
  const entries = Object.entries(bids).slice(0, BLUEPRINT_LIMITS.MAX_BIDS);
  for (const [key, val] of entries) {
    if (typeof val === 'number' && Number.isFinite(val) && val > 0) {
      clean[key.slice(0, 130)] = val;
    }
  }
  return clean;
}

function sanitizeTenderPayload(tender: TenderRecord, ownerId: string) {
  return {
    ownerId,
    tenderNumber: (tender.tenderNumber.trim() || '01/2026').slice(
      0,
      BLUEPRINT_LIMITS.MAX_TENDER_NUMBER_LEN
    ),
    tenderDate: BLUEPRINT_LIMITS.DATE_PATTERN.test(tender.tenderDate)
      ? tender.tenderDate
      : new Date().toISOString().slice(0, 10),
    tenderTime: BLUEPRINT_LIMITS.TIME_PATTERN.test(tender.tenderTime) ? tender.tenderTime : '',
    wilayaCode: BLUEPRINT_LIMITS.WILAYA_CODE_PATTERN.test(tender.wilayaCode)
      ? tender.wilayaCode
      : '36',
    wilayaName: (tender.wilayaName.trim() || 'El Tarf').slice(0, BLUEPRINT_LIMITS.MAX_WILAYA_NAME_LEN),
    title: '',
    reminderEnabled: Boolean(tender.reminderEnabled),
    projects: sanitizeProjects(tender.projects),
    contractors: sanitizeContractors(tender.contractors),
    bids: sanitizeBids(tender.bids),
  };
}

function docToTender(id: string, data: Record<string, unknown>): TenderRecord {
  const createdAt = data.createdAt instanceof Timestamp ? data.createdAt.toMillis() : Date.now();
  const updatedAt = data.updatedAt instanceof Timestamp ? data.updatedAt.toMillis() : Date.now();
  return {
    id,
    ownerId: String(data.ownerId || ''),
    tenderNumber: String(data.tenderNumber || ''),
    tenderDate: String(data.tenderDate || ''),
    tenderTime: String(data.tenderTime || ''),
    wilayaCode: String(data.wilayaCode || '36'),
    wilayaName: String(data.wilayaName || 'El Tarf'),
    title: String(data.title || ''),
    reminderEnabled: Boolean(data.reminderEnabled),
    projects: Array.isArray(data.projects) ? (data.projects as ProjectItem[]) : [],
    contractors: Array.isArray(data.contractors) ? (data.contractors as ContractorItem[]) : [],
    bids:
      data.bids && typeof data.bids === 'object' ? (data.bids as Record<string, number>) : {},
    createdAtMs: createdAt,
    updatedAtMs: updatedAt,
  };
}

export async function ensureUserProfile(user: {
  uid: string;
  displayName: string | null;
  email: string | null;
}): Promise<UserProfile> {
  const path = `users/${user.uid}`;
  const userRef = doc(db, 'users', user.uid);
  try {
    const snap = await getDoc(userRef);
    if (snap.exists()) {
      const data = snap.data();
      return {
        uid: user.uid,
        displayName: String(data.displayName || user.displayName || 'Utilisateur'),
        email: typeof data.email === 'string' ? data.email : user.email || undefined,
        notificationsEnabled: Boolean(data.notificationsEnabled),
      };
    }
    const payload = {
      uid: user.uid,
      displayName: (user.displayName || 'Utilisateur').slice(0, 120),
      ...(user.email ? {email: user.email.slice(0, 200)} : {}),
      notificationsEnabled: false,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };
    await setDoc(userRef, payload);
    return {
      uid: user.uid,
      displayName: payload.displayName,
      email: payload.email,
      notificationsEnabled: false,
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function updateUserNotificationPreference(
  uid: string,
  notificationsEnabled: boolean
): Promise<void> {
  const path = `users/${uid}`;
  try {
    await updateDoc(doc(db, 'users', uid), {
      notificationsEnabled,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export function subscribeToCloudTenders(
  uid: string,
  onData: (tenders: TenderRecord[]) => void,
  onError: (err: Error) => void
): () => void {
  const path = 'tenders';
  const q = query(collection(db, path), where('ownerId', '==', uid), limit(50));
  return onSnapshot(
    q,
    (snapshot) => {
      const items = snapshot.docs.map((d) => docToTender(d.id, d.data() as Record<string, unknown>));
      items.sort((a, b) => getTenderSortKey(a).localeCompare(getTenderSortKey(b)));
      onData(items);
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, path);
      } catch (wrapped) {
        onError(wrapped instanceof Error ? wrapped : new Error(String(wrapped)));
      }
    }
  );
}

export async function createCloudTender(tender: TenderRecord): Promise<void> {
  const uid = auth.currentUser?.uid;
  if (!uid) throw new Error('Utilisateur non connecté');
  const path = `tenders/${tender.id}`;
  const clean = sanitizeTenderPayload(tender, uid);
  try {
    await setDoc(doc(db, 'tenders', tender.id), {
      ...clean,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function updateCloudTender(tender: TenderRecord): Promise<void> {
  const uid = auth.currentUser?.uid;
  if (!uid) throw new Error('Utilisateur non connecté');
  const path = `tenders/${tender.id}`;
  const clean = sanitizeTenderPayload(tender, uid);
  try {
    await updateDoc(doc(db, 'tenders', tender.id), {
      tenderNumber: clean.tenderNumber,
      tenderDate: clean.tenderDate,
      tenderTime: clean.tenderTime,
      wilayaCode: clean.wilayaCode,
      wilayaName: clean.wilayaName,
      title: clean.title,
      reminderEnabled: clean.reminderEnabled,
      projects: clean.projects,
      contractors: clean.contractors,
      bids: clean.bids,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteCloudTender(tenderId: string): Promise<void> {
  const path = `tenders/${tenderId}`;
  try {
    await deleteDoc(doc(db, 'tenders', tenderId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export function loadLocalTenders(): TenderRecord[] {
  try {
    const raw = localStorage.getItem(LOCAL_TENDERS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as TenderRecord[];
    return Array.isArray(parsed)
      ? parsed.sort((a, b) => getTenderSortKey(a).localeCompare(getTenderSortKey(b)))
      : [];
  } catch {
    return [];
  }
}

export function saveLocalTenders(tenders: TenderRecord[]): void {
  try {
    localStorage.setItem(LOCAL_TENDERS_KEY, JSON.stringify(tenders));
  } catch {
    // Ignore storage quota error
  }
}

export function loadLocalNotifPref(): boolean {
  try {
    return localStorage.getItem(LOCAL_NOTIF_KEY) === 'true';
  } catch {
    return false;
  }
}

export function saveLocalNotifPref(enabled: boolean): void {
  try {
    localStorage.setItem(LOCAL_NOTIF_KEY, enabled ? 'true' : 'false');
  } catch {
    // Ignore
  }
}

export function buildSampleTender(ownerId: string): TenderRecord {
  const tomorrow = new Date();
  tomorrow.setDate(tomorrow.getDate() + 1);
  const y = tomorrow.getFullYear();
  const m = String(tomorrow.getMonth() + 1).padStart(2, '0');
  const d = String(tomorrow.getDate()).padStart(2, '0');

  const p1 = generateSafeId('p');
  const c1 = generateSafeId('c');
  const c2 = generateSafeId('c');
  const c3 = generateSafeId('c');
  const c4 = generateSafeId('c');
  const c5 = generateSafeId('c');
  const c6 = generateSafeId('c');
  const c7 = generateSafeId('c');
  const c8 = generateSafeId('c');

  return {
    id: generateSafeId('tender'),
    ownerId,
    tenderNumber: '120/2026',
    tenderDate: `${y}-${m}-${d}`,
    tenderTime: '10:00',
    wilayaCode: '36',
    wilayaName: 'El Tarf',
    title: '',
    reminderEnabled: true,
    projects: [{id: p1, number: 1, name: 'Racc MT / BT localité Sebaa - FSGCL 2025 à Berrihane'}],
    contractors: [
      {id: c1, name: 'Mebrouki'},
      {id: c2, name: 'Ben Jdid'},
      {id: c3, name: 'BADR'},
      {id: c4, name: 'H.H'},
      {id: c5, name: 'Belbacha'},
      {id: c6, name: 'Silini'},
      {id: c7, name: 'Sahnoun'},
      {id: c8, name: 'Madi'},
    ],
    bids: {
      [`${p1}__${c1}`]: 24073700,
      [`${p1}__${c2}`]: 19848664.5,
      [`${p1}__${c3}`]: 21809725,
      [`${p1}__${c4}`]: 22268291.5,
      [`${p1}__${c5}`]: 19635000,
      [`${p1}__${c6}`]: 20230000,
      [`${p1}__${c7}`]: 29811477.19,
      [`${p1}__${c8}`]: 24244346,
    },
    createdAtMs: Date.now(),
    updatedAtMs: Date.now(),
  };
}
