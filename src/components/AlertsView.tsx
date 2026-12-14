import {
  Bell,
  BellRing,
  Calendar,
  CalendarPlus,
  CheckCircle2,
  ChevronRight,
  Clock,
  Volume2,
  VolumeX,
} from 'lucide-react';
import React, {useState} from 'react';
import {TenderRecord} from '../types';
import {
  downloadTenderCalendarICS,
  formatShortDateFR,
  getTenderSortKey,
  getTenderUrgency,
  requestBrowserNotifications,
} from '../utils/dateAndReminders';

interface AlertsViewProps {
  tenders: TenderRecord[];
  nowMs: number;
  notificationsEnabled: boolean;
  soundEnabled: boolean;
  onToggleNotifications: (enabled: boolean) => Promise<void> | void;
  onToggleSound: (enabled: boolean) => void;
  onPlayAlertSound: () => Promise<boolean> | void;
  onToggleTenderReminder: (tender: TenderRecord) => Promise<void> | void;
  onSelectTender: (tender: TenderRecord) => void;
}

export const AlertsView: React.FC<AlertsViewProps> = ({
  tenders,
  nowMs,
  notificationsEnabled,
  soundEnabled,
  onToggleNotifications,
  onToggleSound,
  onPlayAlertSound,
  onToggleTenderReminder,
  onSelectTender,
}) => {
  const [permState, setPermState] = useState<string>(() =>
    typeof window !== 'undefined' && 'Notification' in window
      ? Notification.permission
      : 'unsupported'
  );
  const [testNotice, setTestNotice] = useState('');

  const handleEnableNotifications = async () => {
    const result = await requestBrowserNotifications();
    setPermState(result);
    if (result === 'granted') {
      await onToggleNotifications(true);
      setTestNotice('Notifications 24h avant activées avec succès.');
    } else if (result === 'denied') {
      setTestNotice('Permission refusée dans le navigateur. Activez-la depuis les paramètres.');
    } else if (result === 'unsupported') {
      await onToggleNotifications(!notificationsEnabled);
      setTestNotice('Notifications système non supportées ici ; la sonnerie et le calendrier (.ics) restent actifs.');
    }
  };

  const handleTestSoundAndNotif = async () => {
    await onPlayAlertSound();
    if (typeof window !== 'undefined' && 'Notification' in window && Notification.permission === 'granted') {
      new Notification('Test alerte 24h — Carnet Consultations', {
        body: 'Voici l’alerte sonore et visuelle déclenchée 24 heures avant la consultation.',
        icon: '/pwa-192x192.png',
        silent: false,
      });
      setTestNotice('Sonnerie et notification de test déclenchées.');
    } else {
      setTestNotice('Sonnerie de test jouée.');
    }
  };

  const sorted = [...tenders].sort((a, b) => getTenderSortKey(a).localeCompare(getTenderSortKey(b)));
  const within24hList = sorted.filter((t) => getTenderUrgency(t.tenderDate, t.tenderTime, nowMs).isWithin24h);
  const upcomingList = sorted.filter((t) => {
    const u = getTenderUrgency(t.tenderDate, t.tenderTime, nowMs);
    return u.isRemaining && !u.isWithin24h;
  });
  const pastList = sorted.filter((t) => !getTenderUrgency(t.tenderDate, t.tenderTime, nowMs).isRemaining).reverse();

  const renderGroup = (
    title: string,
    items: TenderRecord[],
    highlight: 'amber' | 'neutral'
  ) => {
    if (items.length === 0) return null;
    return (
      <section className="space-y-2.5">
        <h3 className="text-sm font-bold text-[#181C1A] px-1">{title}</h3>
        <div className="space-y-2.5">
          {items.map((tender) => {
            const urgency = getTenderUrgency(tender.tenderDate, tender.tenderTime, nowMs);
            return (
              <div
                key={tender.id}
                className={`rounded-2xl bg-white border p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${
                  highlight === 'amber' ? 'border-[#F59E0B] bg-[#FFFDF7]' : 'border-[#E2E5E0]'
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
                  className="space-y-1.5 cursor-pointer flex-1"
                >
                  <div className="flex items-center flex-wrap gap-2 text-xs text-[#5C6660] tabular-nums">
                    <span className="font-semibold text-[#0F4C3A]">
                      {tender.wilayaName} ({tender.wilayaCode})
                    </span>
                    <span aria-hidden="true">·</span>
                    <span className="inline-flex items-center gap-1 font-semibold text-[#181C1A]">
                      <Calendar className="w-3.5 h-3.5 text-[#5C6660]" />
                      <span>{formatShortDateFR(tender.tenderDate, true)}</span>
                    </span>
                    <span className="inline-flex items-center gap-1 font-semibold text-[#181C1A]">
                      <Clock className="w-3.5 h-3.5 text-[#5C6660]" />
                      <span>{tender.tenderTime || '09:00'}</span>
                    </span>
                  </div>
                  <div className="flex items-center gap-2">
                    <p className="text-base font-bold text-[#181C1A]">
                      Consultation N° {tender.tenderNumber}
                    </p>
                    <ChevronRight className="w-4 h-4 text-[#7A847E]" />
                  </div>
                  <p
                    className={`text-xs font-bold tabular-nums ${
                      highlight === 'amber'
                        ? 'text-[#B45309]'
                        : urgency.isRemaining
                          ? 'text-[#0F4C3A]'
                          : 'text-[#5C6660]'
                    }`}
                  >
                    {urgency.label}
                  </p>
                </div>

                <div className="flex items-center gap-2 shrink-0 flex-wrap">
                  <button
                    type="button"
                    onClick={() => downloadTenderCalendarICS(tender)}
                    className="min-h-[44px] px-3.5 rounded-xl border border-[#D4D9D4] bg-white hover:bg-[#F6F7F5] text-xs font-semibold text-[#181C1A] inline-flex items-center gap-1.5 transition-colors"
                  >
                    <CalendarPlus className="w-4 h-4 text-[#0F4C3A]" />
                    <span>Calendrier</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => onToggleTenderReminder(tender)}
                    className={`min-h-[44px] px-3.5 rounded-xl text-xs font-semibold inline-flex items-center gap-1.5 transition-colors ${
                      tender.reminderEnabled
                        ? 'bg-[#ECFDF5] text-[#15803D] border border-[#16A34A]/30'
                        : 'bg-[#F3F5F2] text-[#5C6660]'
                    }`}
                  >
                    <Bell className="w-3.5 h-3.5" />
                    <span>{tender.reminderEnabled ? 'Alerte 24h active' : 'Inactif'}</span>
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      </section>
    );
  };

  return (
    <div className="space-y-6 pb-24 lg:pb-10">
      <section className="rounded-2xl bg-white border border-[#E2E5E0] p-5 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-start gap-3">
            <div className="w-10 h-10 rounded-xl bg-[#FFFBEB] text-[#D97706] flex items-center justify-center shrink-0">
              <BellRing className="w-5 h-5" />
            </div>
            <div className="space-y-1">
              <h2 className="text-base font-bold text-[#181C1A]">
                Alertes sonores 24 heures avant
              </h2>
              <p className="text-xs sm:text-sm text-[#5C6660] leading-relaxed">
                L’application sonne et affiche une alerte exactement 24 heures avant la date et l’heure de chaque consultation.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => onToggleSound(!soundEnabled)}
              className={`min-h-[44px] px-3.5 rounded-xl border text-xs sm:text-sm font-semibold inline-flex items-center gap-2 transition-colors ${
                soundEnabled
                  ? 'border-[#16A34A]/40 bg-[#ECFDF5] text-[#15803D]'
                  : 'border-[#D4D9D4] bg-[#F3F5F2] text-[#5C6660]'
              }`}
            >
              {soundEnabled ? <Volume2 className="w-4 h-4" /> : <VolumeX className="w-4 h-4" />}
              <span>{soundEnabled ? 'Son activé' : 'Son coupé'}</span>
            </button>

            <button
              type="button"
              onClick={handleTestSoundAndNotif}
              className="min-h-[44px] px-3.5 rounded-xl border border-[#D4D9D4] bg-white text-xs sm:text-sm font-semibold text-[#181C1A] hover:bg-[#F6F7F5] inline-flex items-center gap-1.5"
            >
              <Volume2 className="w-4 h-4 text-[#0F4C3A]" />
              <span>Tester le son</span>
            </button>

            {permState !== 'granted' ? (
              <button
                type="button"
                onClick={handleEnableNotifications}
                className="min-h-[44px] px-4 rounded-xl bg-[#0F4C3A] text-white text-xs sm:text-sm font-semibold hover:bg-[#0B3A2C] transition-colors"
              >
                Activer notifications
              </button>
            ) : (
              <span className="inline-flex items-center gap-1.5 text-xs font-bold text-[#15803D] px-2">
                <CheckCircle2 className="w-4 h-4" />
                <span>Notifications actives</span>
              </span>
            )}
          </div>
        </div>

        {testNotice && (
          <p className="text-xs font-medium text-[#0F4C3A] bg-[#ECFDF5] rounded-xl px-3.5 py-2.5">
            {testNotice}
          </p>
        )}
      </section>

      {tenders.length === 0 ? (
        <div className="rounded-2xl bg-white border border-[#E2E5E0] p-8 text-center text-sm text-[#5C6660]">
          Aucun rendez-vous enregistré pour le moment.
        </div>
      ) : (
        <div className="space-y-6">
          {renderGroup('Alerte 24h — Moins de 24 heures', within24hList, 'amber')}
          {renderGroup('À venir (Date & Heure)', upcomingList, 'neutral')}
          {renderGroup('Échéances passées', pastList, 'neutral')}
        </div>
      )}
    </div>
  );
};
