import {TenderRecord} from '../types';
import {playAlertSound} from './alertSound';

export type ReminderUrgency = 'within24h' | 'upcoming' | 'past';

const HOUR_MS = 60 * 60 * 1000;
const DAY_MS = 24 * HOUR_MS;

export function getLocalTodayISO(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function getLocalTomorrowISO(): string {
  const now = new Date();
  now.setDate(now.getDate() + 1);
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function getTenderTargetDate(dateStr: string, timeStr?: string): Date | null {
  const dMatch = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateStr);
  if (!dMatch) return null;
  const tMatch = /^(\d{2}):(\d{2})$/.exec(timeStr || '');
  const hour = tMatch ? Number(tMatch[1]) : 9;
  const minute = tMatch ? Number(tMatch[2]) : 0;
  return new Date(Number(dMatch[1]), Number(dMatch[2]) - 1, Number(dMatch[3]), hour, minute, 0, 0);
}

export function getTenderSortKey(tender: Pick<TenderRecord, 'tenderDate' | 'tenderTime'>): string {
  return `${tender.tenderDate} ${tender.tenderTime || '09:00'}`;
}

export function formatRemainingCountdown(msRemaining: number): string {
  if (msRemaining <= 0) return 'Échéance passée';
  const totalMinutes = Math.max(1, Math.ceil(msRemaining / 60000));
  if (totalMinutes < 60) {
    return `Dans ${totalMinutes} min`;
  }
  const totalHours = Math.floor(totalMinutes / 60);
  const mins = totalMinutes % 60;
  if (totalHours < 24) {
    return mins > 0 ? `Dans ${totalHours}h ${String(mins).padStart(2, '0')}m` : `Dans ${totalHours}h`;
  }
  const days = Math.floor(totalHours / 24);
  const remHours = totalHours % 24;
  if (days === 1 && remHours === 0) {
    return 'Dans 24h';
  }
  return remHours > 0 ? `Dans ${days}j ${remHours}h` : `Dans ${days} jour${days > 1 ? 's' : ''}`;
}

export function getTenderUrgency(
  dateStr: string,
  timeStr?: string,
  nowMs = Date.now()
): {
  status: ReminderUrgency;
  msRemaining: number;
  isWithin24h: boolean;
  isRemaining: boolean;
  countdownText: string;
  label: string;
} {
  const target = getTenderTargetDate(dateStr, timeStr);
  if (!target) {
    return {
      status: 'past',
      msRemaining: -1,
      isWithin24h: false,
      isRemaining: false,
      countdownText: 'Date invalide',
      label: 'Date invalide',
    };
  }

  const msRemaining = target.getTime() - nowMs;
  if (msRemaining <= 0) {
    return {
      status: 'past',
      msRemaining,
      isWithin24h: false,
      isRemaining: false,
      countdownText: 'Passée',
      label: 'Échéance passée',
    };
  }

  const countdownText = formatRemainingCountdown(msRemaining);
  if (msRemaining <= DAY_MS) {
    return {
      status: 'within24h',
      msRemaining,
      isWithin24h: true,
      isRemaining: true,
      countdownText,
      label: `${countdownText} · Alerte 24h`,
    };
  }

  return {
    status: 'upcoming',
    msRemaining,
    isWithin24h: false,
    isRemaining: true,
    countdownText,
    label: countdownText,
  };
}

const FRENCH_DAYS = ['Dim', 'Lun', 'Mar', 'Mer', 'Jeu', 'Ven', 'Sam'];

export function formatShortDateFR(dateStr: string, withDay = false): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateStr);
  if (!match) return dateStr;
  const [year, month, day] = [match[1], match[2], match[3]];
  const formatted = `${day}/${month}/${year}`;
  if (withDay) {
    const dObj = new Date(Number(year), Number(month) - 1, Number(day));
    return `${FRENCH_DAYS[dObj.getDay()]} ${formatted}`;
  }
  return formatted;
}

export async function requestBrowserNotifications(): Promise<NotificationPermission | 'unsupported'> {
  if (typeof window === 'undefined' || !('Notification' in window)) {
    return 'unsupported';
  }
  if (Notification.permission === 'granted') return 'granted';
  return Notification.requestPermission();
}

const NOTIFIED_24H_KEY = 'tender_notified_24h_v2';

export interface Trigger24hResult {
  urgentTenders: TenderRecord[];
  newlyTriggered: TenderRecord[];
  soundPlayed: boolean;
  soundBlocked: boolean;
}

export async function trigger24hAlerts(
  tenders: TenderRecord[],
  notificationsEnabled: boolean,
  soundEnabled: boolean,
  nowMs = Date.now()
): Promise<Trigger24hResult> {
  const urgentTenders = tenders.filter((t) => {
    if (!t.reminderEnabled) return false;
    return getTenderUrgency(t.tenderDate, t.tenderTime, nowMs).isWithin24h;
  });

  if (urgentTenders.length === 0) {
    return {urgentTenders: [], newlyTriggered: [], soundPlayed: false, soundBlocked: false};
  }

  let notifiedMap: Record<string, string> = {};
  try {
    notifiedMap = JSON.parse(localStorage.getItem(NOTIFIED_24H_KEY) || '{}') as Record<string, string>;
  } catch {
    notifiedMap = {};
  }

  const newlyTriggered: TenderRecord[] = [];

  for (const tender of urgentTenders) {
    const dedupKey = `${tender.id}__${tender.tenderDate}__${tender.tenderTime || '09:00'}`;
    if (notifiedMap[dedupKey]) continue;

    newlyTriggered.push(tender);
    notifiedMap[dedupKey] = new Date(nowMs).toISOString();

    if (
      notificationsEnabled &&
      typeof window !== 'undefined' &&
      'Notification' in window &&
      Notification.permission === 'granted'
    ) {
      const urgency = getTenderUrgency(tender.tenderDate, tender.tenderTime, nowMs);
      const timePart = tender.tenderTime ? ` à ${tender.tenderTime}` : '';
      const title = `Alerte 24h : Consultation N° ${tender.tenderNumber}`;
      const body = `${urgency.countdownText} · ${tender.wilayaName} (${tender.wilayaCode}) · ${formatShortDateFR(tender.tenderDate)}${timePart}`;

      try {
        new Notification(title, {
          body,
          icon: '/pwa-192x192.png',
          tag: dedupKey,
          silent: false,
        });
      } catch {
        // Ignore restricted environments
      }
    }
  }

  if (newlyTriggered.length > 0) {
    try {
      localStorage.setItem(NOTIFIED_24H_KEY, JSON.stringify(notifiedMap));
    } catch {
      // Ignore
    }
  }

  let soundPlayed = false;
  let soundBlocked = false;
  if (newlyTriggered.length > 0 && soundEnabled) {
    soundPlayed = await playAlertSound();
    if (!soundPlayed) {
      soundBlocked = true;
    }
  }

  return {urgentTenders, newlyTriggered, soundPlayed, soundBlocked};
}

export function downloadTenderCalendarICS(tender: TenderRecord): void {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(tender.tenderDate);
  if (!match) return;

  const [year, month, day] = [match[1], match[2], match[3]];
  const timeMatch = /^(\d{2}):(\d{2})$/.exec(tender.tenderTime || '');
  const hour = timeMatch ? timeMatch[1] : '09';
  const minute = timeMatch ? timeMatch[2] : '00';

  const dtStart = `${year}${month}${day}T${hour}${minute}00`;
  const endHour = String((Number(hour) + 1) % 24).padStart(2, '0');
  const dtEnd = `${year}${month}${day}T${endHour}${minute}00`;

  const summary = `Consultation N° ${tender.tenderNumber} — ${tender.wilayaName}`;
  const description = `Consultation N° ${tender.tenderNumber} - Wilaya ${tender.wilayaName} (${tender.wilayaCode})`;

  const icsLines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//Carnet Consultations//FR',
    'CALSCALE:GREGORIAN',
    'BEGIN:VEVENT',
    `UID:consultation-${tender.id}@carnet-consultations`,
    `DTSTART:${dtStart}`,
    `DTEND:${dtEnd}`,
    `SUMMARY:${summary}`,
    `DESCRIPTION:${description}`,
    `LOCATION:Wilaya ${tender.wilayaName}`,
    'BEGIN:VALARM',
    'TRIGGER:-PT24H',
    'ACTION:AUDIO',
    'END:VALARM',
    'BEGIN:VALARM',
    'TRIGGER:-PT24H',
    'ACTION:DISPLAY',
    `DESCRIPTION:Rappel 24h avant : ${summary}`,
    'END:VALARM',
    'END:VEVENT',
    'END:VCALENDAR',
  ];

  const blob = new Blob([icsLines.join('\r\n')], {type: 'text/calendar;charset=utf-8'});
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `Consultation-${tender.tenderNumber.replace(/[^\w-]+/g, '_')}.ics`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}
