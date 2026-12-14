import {Cloud, HardDrive, LogIn, LogOut, Plus} from 'lucide-react';
import React from 'react';
import {UserProfile} from '../types';
import {PWAInstallButton} from './PWAInstallButton';

interface SettingsViewProps {
  isCloudMode: boolean;
  userProfile: UserProfile | null;
  onGoogleSignIn: () => void;
  onSignOut: () => void;
  onAddSample: () => void;
  tendersCount: number;
}

export const SettingsView: React.FC<SettingsViewProps> = ({
  isCloudMode,
  userProfile,
  onGoogleSignIn,
  onSignOut,
  onAddSample,
  tendersCount,
}) => {
  return (
    <div className="space-y-5 max-w-2xl mx-auto pb-24 lg:pb-10">
      <section className="rounded-2xl bg-white border border-[#E2E5E0] p-5 space-y-4">
        <div className="flex items-start gap-3">
          <div className="w-10 h-10 rounded-xl bg-[#ECFDF5] text-[#0F4C3A] flex items-center justify-center shrink-0">
            {isCloudMode ? <Cloud className="w-5 h-5" /> : <HardDrive className="w-5 h-5" />}
          </div>
          <div className="space-y-1 flex-1">
            <h2 className="text-base font-bold text-[#181C1A]">
              {isCloudMode ? 'Synchronisation Cloud activée' : 'Stockage local sur cet appareil'}
            </h2>
            {isCloudMode && userProfile ? (
              <p className="text-xs sm:text-sm text-[#5C6660]">
                Connecté en tant que <strong className="text-[#181C1A]">{userProfile.displayName}</strong>
                {userProfile.email ? ` (${userProfile.email})` : ''} · Vos données sont sauvegardées en ligne.
              </p>
            ) : (
              <p className="text-xs sm:text-sm text-[#5C6660]">
                Les données sont enregistrées uniquement sur ce téléphone. Connectez-vous avec Google pour synchroniser entre vos appareils.
              </p>
            )}
          </div>
        </div>

        <div className="pt-2">
          {isCloudMode ? (
            <button
              type="button"
              onClick={onSignOut}
              className="min-h-[44px] inline-flex items-center gap-2 px-4 rounded-xl border border-[#D4D9D4] text-sm font-semibold text-[#181C1A] hover:bg-[#F6F7F5] transition-colors"
            >
              <LogOut className="w-4 h-4 text-[#5C6660]" />
              <span>Se déconnecter</span>
            </button>
          ) : (
            <button
              type="button"
              onClick={onGoogleSignIn}
              className="min-h-[44px] inline-flex items-center gap-2 px-5 rounded-xl bg-[#0F4C3A] text-white text-sm font-semibold hover:bg-[#0B3A2C] transition-colors"
            >
              <LogIn className="w-4 h-4" />
              <span>Connexion Google (Synchronisation)</span>
            </button>
          )}
        </div>
      </section>

      <section className="rounded-2xl bg-white border border-[#E2E5E0] p-5 space-y-3">
        <h2 className="text-base font-bold text-[#181C1A]">Installer l’application</h2>
        <p className="text-xs sm:text-sm text-[#5C6660] leading-relaxed">
          Installez Carnet Consultations sur l’écran d’accueil de votre téléphone pour un accès rapide comme une application native.
        </p>
        <PWAInstallButton />
      </section>

      <section className="rounded-2xl bg-white border border-[#E2E5E0] p-5 space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="text-base font-bold text-[#181C1A]">Données</h2>
          <span className="text-xs font-medium text-[#5C6660] tabular-nums">
            {tendersCount} consultation(s)
          </span>
        </div>
        <p className="text-xs sm:text-sm text-[#5C6660]">
          Ajouter une fiche modèle (Consultation N° 120/2026 — El Tarf) pour tester le tableau des prix et l’export image.
        </p>
        <button
          type="button"
          onClick={onAddSample}
          className="min-h-[44px] inline-flex items-center gap-2 px-4 rounded-xl border border-[#D4D9D4] text-sm font-semibold text-[#181C1A] hover:bg-[#F6F7F5] transition-colors"
        >
          <Plus className="w-4 h-4 text-[#0F4C3A]" />
          <span>Ajouter l’exemple 120/2026</span>
        </button>
      </section>
    </div>
  );
};
