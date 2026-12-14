import {User, onAuthStateChanged} from 'firebase/auth';
import {Bell, Camera, FileSpreadsheet, LogIn, Plus, Search, Settings, WifiOff} from 'lucide-react';
import React, {useCallback, useEffect, useMemo, useState} from 'react';
import {AlertsView} from './components/AlertsView';
import {ErrorBoundary} from './components/ErrorBoundary';
import {GlobalSearchModal} from './components/GlobalSearchModal';
import {ImagePreviewModal} from './components/ImagePreviewModal';
import {PWAInstallButton} from './components/PWAInstallButton';
import {ScanSheetModal} from './components/ScanSheetModal';
import {SettingsView} from './components/SettingsView';
import {TenderDetailView} from './components/TenderDetailView';
import {TenderFormModal} from './components/TenderFormModal';
import {TendersListView} from './components/TendersListView';
import {auth, logoutUser, signInWithGoogle, testConnection} from './firebase';
import {
  buildSampleTender,
  createCloudTender,
  deleteCloudTender,
  ensureUserProfile,
  loadLocalNotifPref,
  loadLocalTenders,
  saveLocalNotifPref,
  saveLocalTenders,
  subscribeToCloudTenders,
  updateCloudTender,
  updateUserNotificationPreference,
} from './services/tenderService';
import {AppTab, ContractorItem, ProjectItem, TenderRecord, UserProfile} from './types';
import {loadSoundPref, playAlertSound, saveSoundPref, unlockAlertAudio} from './utils/alertSound';
import {getTenderSortKey, getTenderUrgency, trigger24hAlerts} from './utils/dateAndReminders';

function AppShell() {
  const [authReady, setAuthReady] = useState(false);
  const [firebaseUser, setFirebaseUser] = useState<User | null>(null);
  const [useLocalMode, setUseLocalMode] = useState(false);
  const [userProfile, setUserProfile] = useState<UserProfile | null>(null);

  const [tenders, setTenders] = useState<TenderRecord[]>([]);
  const [loadingTenders, setLoadingTenders] = useState(true);
  const [activeTab, setActiveTab] = useState<AppTab>('tenders');
  const [selectedTenderId, setSelectedTenderId] = useState<string | null>(null);

  const [isFormOpen, setIsFormOpen] = useState(false);
  const [editingTender, setEditingTender] = useState<TenderRecord | null>(null);
  const [exportTender, setExportTender] = useState<TenderRecord | null>(null);
  const [isScanOpen, setIsScanOpen] = useState(false);
  const [isSearchOpen, setIsSearchOpen] = useState(false);

  const [notificationsEnabled, setNotificationsEnabled] = useState<boolean>(loadLocalNotifPref);
  const [soundEnabled, setSoundEnabled] = useState<boolean>(loadSoundPref);
  const [soundBlocked, setSoundBlocked] = useState(false);
  const [nowMs, setNowMs] = useState<number>(() => Date.now());
  const [authError, setAuthError] = useState('');
  const [isOnline, setIsOnline] = useState(
    typeof navigator !== 'undefined' ? navigator.onLine : true
  );

  useEffect(() => {
    void testConnection();
    const onOnline = () => setIsOnline(true);
    const onOffline = () => setIsOnline(false);
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);

    const unlockOnGesture = () => {
      void unlockAlertAudio().then((unlocked) => {
        if (unlocked) setSoundBlocked(false);
      });
    };
    window.addEventListener('pointerdown', unlockOnGesture, {passive: true});
    window.addEventListener('keydown', unlockOnGesture, {passive: true});

    const ticker = window.setInterval(() => {
      setNowMs(Date.now());
    }, 30000);

    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
      window.removeEventListener('pointerdown', unlockOnGesture);
      window.removeEventListener('keydown', unlockOnGesture);
      window.clearInterval(ticker);
    };
  }, []);

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, async (user) => {
      setFirebaseUser(user);
      setAuthReady(true);
      if (user) {
        setUseLocalMode(false);
        try {
          const profile = await ensureUserProfile(user);
          setUserProfile(profile);
          setNotificationsEnabled(profile.notificationsEnabled);
        } catch {
          // Handled cleanly
        }
      } else {
        setUserProfile(null);
      }
    });
    return unsub;
  }, []);

  useEffect(() => {
    if (!authReady) return;

    if (firebaseUser) {
      setLoadingTenders(true);
      const unsub = subscribeToCloudTenders(
        firebaseUser.uid,
        (items) => {
          setTenders(items);
          setLoadingTenders(false);
        },
        () => {
          setLoadingTenders(false);
        }
      );
      return unsub;
    }

    if (useLocalMode) {
      setTenders(loadLocalTenders());
      setLoadingTenders(false);
      return;
    }

    setLoadingTenders(false);
  }, [authReady, firebaseUser, useLocalMode]);

  useEffect(() => {
    if (tenders.length === 0) return;
    void trigger24hAlerts(tenders, notificationsEnabled, soundEnabled, nowMs).then((res) => {
      if (res.soundBlocked) {
        setSoundBlocked(true);
      }
    });
  }, [tenders, notificationsEnabled, soundEnabled, nowMs]);

  const handlePlayAlertSound = useCallback(async () => {
    await unlockAlertAudio();
    const ok = await playAlertSound();
    setSoundBlocked(!ok);
    return ok;
  }, []);

  const handleToggleSound = useCallback((enabled: boolean) => {
    setSoundEnabled(enabled);
    saveSoundPref(enabled);
    if (enabled) {
      void unlockAlertAudio();
    }
  }, []);

  const urgentAlertCount = useMemo(
    () =>
      tenders.filter(
        (t) =>
          t.reminderEnabled && getTenderUrgency(t.tenderDate, t.tenderTime, nowMs).isWithin24h
      ).length,
    [tenders, nowMs]
  );

  const selectedTender = useMemo(
    () => tenders.find((t) => t.id === selectedTenderId) ?? null,
    [tenders, selectedTenderId]
  );

  const handleGoogleSignIn = async () => {
    setAuthError('');
    try {
      await signInWithGoogle();
    } catch {
      setAuthError('Connexion Google impossible. Vous pouvez continuer en mode local.');
    }
  };

  const handleSignOut = async () => {
    await logoutUser();
    setSelectedTenderId(null);
    setTenders([]);
    setUseLocalMode(false);
  };

  const handleSaveNewOrEditedTender = async (tender: TenderRecord) => {
    if (firebaseUser) {
      const exists = tenders.some((t) => t.id === tender.id);
      if (exists) {
        await updateCloudTender(tender);
      } else {
        await createCloudTender(tender);
        setSelectedTenderId(tender.id);
      }
    } else {
      const exists = tenders.some((t) => t.id === tender.id);
      const next = exists
        ? tenders.map((t) => (t.id === tender.id ? tender : t))
        : [...tenders, tender];
      next.sort((a, b) => getTenderSortKey(a).localeCompare(getTenderSortKey(b)));
      setTenders(next);
      saveLocalTenders(next);
      if (!exists) setSelectedTenderId(tender.id);
    }
  };

  const handleUpdateTender = async (updated: TenderRecord) => {
    if (firebaseUser) {
      await updateCloudTender(updated);
    } else {
      const next = tenders
        .map((t) => (t.id === updated.id ? updated : t))
        .sort((a, b) => getTenderSortKey(a).localeCompare(getTenderSortKey(b)));
      setTenders(next);
      saveLocalTenders(next);
    }
  };

  const handleImportScannedIntoExisting = async (
    newLots: ProjectItem[],
    allContractors: ContractorItem[],
    newBids: Record<string, number>
  ) => {
    if (!selectedTender) return;
    await handleUpdateTender({
      ...selectedTender,
      projects: [...selectedTender.projects, ...newLots],
      contractors: allContractors,
      bids: {...selectedTender.bids, ...newBids},
      updatedAtMs: Date.now(),
    });
  };

  const handleDeleteTender = async (tenderId: string) => {
    if (firebaseUser) {
      await deleteCloudTender(tenderId);
    } else {
      const next = tenders.filter((t) => t.id !== tenderId);
      setTenders(next);
      saveLocalTenders(next);
    }
    setSelectedTenderId(null);
  };

  const handleAddSample = async () => {
    const owner = firebaseUser?.uid || 'local_user';
    const sample = buildSampleTender(owner);
    await handleSaveNewOrEditedTender(sample);
    setActiveTab('tenders');
  };

  const handleToggleNotifications = async (enabled: boolean) => {
    setNotificationsEnabled(enabled);
    saveLocalNotifPref(enabled);
    if (firebaseUser) {
      await updateUserNotificationPreference(firebaseUser.uid, enabled);
    }
  };

  const handleToggleTenderReminder = async (tender: TenderRecord) => {
    await handleUpdateTender({
      ...tender,
      reminderEnabled: !tender.reminderEnabled,
      updatedAtMs: Date.now(),
    });
  };

  if (!authReady) {
    return (
      <div className="min-h-screen bg-[#F6F7F5] flex items-center justify-center p-6">
        <p className="text-sm font-semibold text-[#5C6660]">Chargement...</p>
      </div>
    );
  }

  if (!firebaseUser && !useLocalMode) {
    return (
      <div className="min-h-screen bg-[#F6F7F5] flex items-center justify-center p-4 sm:p-6">
        <div className="w-full max-w-md rounded-3xl bg-white border border-[#E2E5E0] p-6 sm:p-8 space-y-6">
          <div className="space-y-2 text-center">
            <div className="w-14 h-14 rounded-2xl bg-[#0F4C3A] text-white flex items-center justify-center mx-auto">
              <FileSpreadsheet className="w-7 h-7" />
            </div>
            <h1 className="text-2xl font-extrabold text-[#181C1A] font-display pt-2">
              Carnet Consultations
            </h1>
            <p className="text-sm text-[#5C6660] leading-relaxed">
              Suivez vos consultations à venir avec date et heure, recevez l’alerte sonore 24h avant, saisissez les prix ou scannez une feuille manuscrite, puis imprimez en image.
            </p>
          </div>

          {authError && (
            <div className="rounded-xl bg-amber-50 border border-amber-200 p-3 text-xs text-amber-800 text-center">
              {authError}
            </div>
          )}

          <div className="space-y-3">
            <button
              type="button"
              onClick={handleGoogleSignIn}
              className="w-full min-h-[48px] inline-flex items-center justify-center gap-2.5 rounded-xl bg-[#0F4C3A] text-white font-semibold text-sm hover:bg-[#0B3A2C] transition-colors"
            >
              <LogIn className="w-4 h-4" />
              <span>Continuer avec Google (Sauvegarde Cloud)</span>
            </button>

            <button
              type="button"
              onClick={() => setUseLocalMode(true)}
              className="w-full min-h-[48px] rounded-xl border border-[#D4D9D4] bg-white text-[#181C1A] font-semibold text-sm hover:bg-[#FAFBF9] transition-colors"
            >
              Utiliser sans compte (Stockage téléphone)
            </button>
          </div>

          <PWAInstallButton />
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[#F6F7F5] text-[#181C1A] flex flex-col">
      <header className="sticky top-0 z-30 bg-white/90 backdrop-blur-md border-b border-[#E2E5E0]">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 h-14 sm:h-16 flex items-center justify-between gap-4 sm:gap-8">
          <button
            type="button"
            onClick={() => {
              setSelectedTenderId(null);
              setActiveTab('tenders');
            }}
            className="text-base sm:text-lg font-extrabold tracking-tight text-[#0F4C3A] whitespace-nowrap shrink-0 font-display"
          >
            Carnet Consultations
          </button>

          <nav className="hidden lg:flex items-center gap-6 text-sm font-semibold text-[#5C6660]">
            <button
              type="button"
              onClick={() => {
                setSelectedTenderId(null);
                setActiveTab('tenders');
              }}
              className={`whitespace-nowrap shrink-0 py-1 border-b-2 transition-colors ${
                activeTab === 'tenders' && !selectedTender
                  ? 'border-[#0F4C3A] text-[#181C1A]'
                  : 'border-transparent hover:text-[#181C1A]'
              }`}
            >
              Consultations
            </button>
            <button
              type="button"
              onClick={() => {
                setSelectedTenderId(null);
                setActiveTab('alerts');
              }}
              className={`whitespace-nowrap shrink-0 py-1 border-b-2 transition-colors ${
                activeTab === 'alerts' && !selectedTender
                  ? 'border-[#0F4C3A] text-[#181C1A]'
                  : 'border-transparent hover:text-[#181C1A]'
              }`}
            >
              Rappels {urgentAlertCount > 0 ? `(${urgentAlertCount})` : ''}
            </button>
            <button
              type="button"
              onClick={() => {
                setSelectedTenderId(null);
                setActiveTab('settings');
              }}
              className={`whitespace-nowrap shrink-0 py-1 border-b-2 transition-colors ${
                activeTab === 'settings' && !selectedTender
                  ? 'border-[#0F4C3A] text-[#181C1A]'
                  : 'border-transparent hover:text-[#181C1A]'
              }`}
            >
              Paramètres
            </button>
          </nav>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setIsSearchOpen(true)}
              aria-label="Rechercher dans les anciennes consultations"
              title="Rechercher un projet, entrepreneur ou montant"
              className="min-h-[40px] px-3 rounded-xl border border-[#D4D9D4] bg-white text-[#181C1A] text-xs sm:text-sm font-semibold hover:bg-[#FAFBF9] transition-colors inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
            >
              <Search className="w-4 h-4 text-[#0F4C3A]" />
              <span className="hidden sm:inline">Rechercher</span>
            </button>

            <button
              type="button"
              onClick={() => setIsScanOpen(true)}
              aria-label="Scanner une feuille"
              title="Scanner une feuille manuscrite"
              className="min-h-[40px] px-3 rounded-xl border border-[#D4D9D4] bg-white text-[#181C1A] text-xs sm:text-sm font-semibold hover:bg-[#FAFBF9] transition-colors inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
            >
              <Camera className="w-4 h-4 text-[#0F4C3A]" />
              <span className="hidden sm:inline">Scanner</span>
            </button>

            <button
              type="button"
              onClick={() => {
                setEditingTender(null);
                setIsFormOpen(true);
              }}
              className="min-h-[40px] px-3.5 sm:px-4 rounded-xl bg-[#0F4C3A] text-white text-xs sm:text-sm font-semibold hover:bg-[#0B3A2C] transition-colors inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
            >
              <Plus className="w-4 h-4" />
              <span>Nouvelle</span>
            </button>
          </div>
        </div>
      </header>

      <main className="flex-1 w-full max-w-6xl mx-auto px-4 sm:px-6 pt-5">
        {!isOnline && (
          <div className="mb-4 rounded-xl bg-amber-50 border border-amber-200 px-4 py-2.5 flex items-center gap-2 text-xs font-medium text-amber-900">
            <WifiOff className="w-4 h-4 shrink-0" />
            <span>Hors ligne — données en cache affichées.</span>
          </div>
        )}

        {selectedTender ? (
          <TenderDetailView
            tender={selectedTender}
            allTenders={tenders}
            onBack={() => setSelectedTenderId(null)}
            onOpenTenderById={(id) => setSelectedTenderId(id)}
            onUpdate={handleUpdateTender}
            onEditHeader={() => {
              setEditingTender(selectedTender);
              setIsFormOpen(true);
            }}
            onOpenImageExport={() => setExportTender(selectedTender)}
            onOpenScanSheet={() => setIsScanOpen(true)}
            onDelete={() => handleDeleteTender(selectedTender.id)}
          />
        ) : activeTab === 'tenders' ? (
          <TendersListView
            tenders={tenders}
            loading={loadingTenders}
            nowMs={nowMs}
            soundBlocked={soundBlocked}
            onSelectTender={(t) => setSelectedTenderId(t.id)}
            onCreateNew={() => {
              setEditingTender(null);
              setIsFormOpen(true);
            }}
            onScanSheet={() => setIsScanOpen(true)}
            onExportImage={(t) => setExportTender(t)}
            onAddSample={handleAddSample}
            onGoToAlerts={() => setActiveTab('alerts')}
            onOpenSearch={() => setIsSearchOpen(true)}
            onPlayAlertSound={handlePlayAlertSound}
          />
        ) : activeTab === 'alerts' ? (
          <AlertsView
            tenders={tenders}
            nowMs={nowMs}
            notificationsEnabled={notificationsEnabled}
            soundEnabled={soundEnabled}
            onToggleNotifications={handleToggleNotifications}
            onToggleSound={handleToggleSound}
            onPlayAlertSound={handlePlayAlertSound}
            onToggleTenderReminder={handleToggleTenderReminder}
            onSelectTender={(t) => setSelectedTenderId(t.id)}
          />
        ) : (
          <SettingsView
            isCloudMode={Boolean(firebaseUser)}
            userProfile={userProfile}
            onGoogleSignIn={handleGoogleSignIn}
            onSignOut={handleSignOut}
            onAddSample={handleAddSample}
            tendersCount={tenders.length}
          />
        )}
      </main>

      <nav
        aria-label="Navigation principale"
        className="lg:hidden fixed bottom-0 left-0 right-0 z-40 bg-white/95 backdrop-blur-md border-t border-[#E2E5E0] pb-safe"
      >
        <div className="grid grid-cols-3 h-16 items-center">
          <button
            type="button"
            onClick={() => {
              setSelectedTenderId(null);
              setActiveTab('tenders');
            }}
            className={`min-h-[44px] flex flex-col items-center justify-center gap-1 ${
              activeTab === 'tenders' && !selectedTender ? 'text-[#0F4C3A]' : 'text-[#5C6660]'
            }`}
          >
            <FileSpreadsheet className="w-5 h-5" />
            <span className="text-[11px] font-semibold">Consultations</span>
          </button>

          <button
            type="button"
            onClick={() => {
              setSelectedTenderId(null);
              setActiveTab('alerts');
            }}
            className={`min-h-[44px] relative flex flex-col items-center justify-center gap-1 ${
              activeTab === 'alerts' && !selectedTender ? 'text-[#0F4C3A]' : 'text-[#5C6660]'
            }`}
          >
            <div className="relative">
              <Bell className="w-5 h-5" />
              {urgentAlertCount > 0 && (
                <span className="absolute -top-1.5 -right-2 min-w-[16px] h-4 px-1 rounded-full bg-[#D97706] text-white text-[10px] font-bold flex items-center justify-center tabular-nums">
                  {urgentAlertCount}
                </span>
              )}
            </div>
            <span className="text-[11px] font-semibold">Rappels</span>
          </button>

          <button
            type="button"
            onClick={() => {
              setSelectedTenderId(null);
              setActiveTab('settings');
            }}
            className={`min-h-[44px] flex flex-col items-center justify-center gap-1 ${
              activeTab === 'settings' && !selectedTender ? 'text-[#0F4C3A]' : 'text-[#5C6660]'
            }`}
          >
            <Settings className="w-5 h-5" />
            <span className="text-[11px] font-semibold">Paramètres</span>
          </button>
        </div>
      </nav>

      <GlobalSearchModal
        isOpen={isSearchOpen}
        tenders={tenders}
        onClose={() => setIsSearchOpen(false)}
        onSelectTender={(t) => setSelectedTenderId(t.id)}
      />

      <TenderFormModal
        isOpen={isFormOpen}
        initialTender={editingTender}
        allTenders={tenders}
        ownerId={firebaseUser?.uid || 'local_user'}
        onClose={() => setIsFormOpen(false)}
        onSave={handleSaveNewOrEditedTender}
      />

      <ScanSheetModal
        isOpen={isScanOpen}
        ownerId={firebaseUser?.uid || 'local_user'}
        existingTender={selectedTender}
        onClose={() => setIsScanOpen(false)}
        onImportNew={handleSaveNewOrEditedTender}
        onImportIntoExisting={handleImportScannedIntoExisting}
      />

      <ImagePreviewModal tender={exportTender} onClose={() => setExportTender(null)} />
    </div>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <AppShell />
    </ErrorBoundary>
  );
}
