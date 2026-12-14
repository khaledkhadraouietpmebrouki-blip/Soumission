import {Download, Share, Smartphone, X} from 'lucide-react';
import React, {useState} from 'react';
import {usePWAInstall} from '../hooks/usePWAInstall';

export const PWAInstallButton: React.FC<{compact?: boolean}> = ({compact = false}) => {
  const {isInstallable, isInstalled, isIOS, install} = usePWAInstall();
  const [showIOSGuide, setShowIOSGuide] = useState(false);

  if (isInstalled) {
    return null;
  }

  if (isInstallable) {
    return (
      <button
        type="button"
        onClick={install}
        className={`inline-flex items-center justify-center gap-2 rounded-xl bg-[#0F4C3A] text-white font-semibold hover:bg-[#0B3A2C] transition-colors whitespace-nowrap shrink-0 min-h-[44px] ${
          compact ? 'px-3 text-xs' : 'w-full px-4 py-2.5 text-sm'
        }`}
      >
        <Download className="w-4 h-4 shrink-0" />
        <span>Installer sur le téléphone</span>
      </button>
    );
  }

  if (isIOS) {
    return (
      <>
        <button
          type="button"
          onClick={() => setShowIOSGuide(true)}
          className={`inline-flex items-center justify-center gap-2 rounded-xl border border-[#D4D9D4] bg-white text-[#181C1A] font-semibold hover:bg-[#F1F3F0] transition-colors whitespace-nowrap shrink-0 min-h-[44px] ${
            compact ? 'px-3 text-xs' : 'w-full px-4 py-2.5 text-sm'
          }`}
        >
          <Smartphone className="w-4 h-4 shrink-0 text-[#0F4C3A]" />
          <span>Ajouter à l’écran d’accueil</span>
        </button>

        {showIOSGuide && (
          <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/50 backdrop-blur-sm p-4">
            <div className="w-full max-w-sm rounded-3xl bg-white p-6 space-y-4 border border-[#E2E5E0]">
              <div className="flex items-center justify-between">
                <h3 className="text-lg font-bold text-[#181C1A]">Installer sur iPhone / iPad</h3>
                <button
                  type="button"
                  onClick={() => setShowIOSGuide(false)}
                  className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl text-[#5C6660] hover:bg-[#F6F7F5]"
                  aria-label="Fermer"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
              <ol className="space-y-3 text-sm text-[#3F4742] leading-relaxed">
                <li className="flex items-center gap-2">
                  <span className="font-bold text-[#0F4C3A]">1.</span>
                  <span>
                    Appuyez sur le bouton <strong>Partager</strong>{' '}
                    <Share className="inline w-4 h-4 mx-1" /> dans Safari.
                  </span>
                </li>
                <li className="flex items-center gap-2">
                  <span className="font-bold text-[#0F4C3A]">2.</span>
                  <span>
                    Sélectionnez <strong>Sur l’écran d’accueil</strong>.
                  </span>
                </li>
              </ol>
              <button
                type="button"
                onClick={() => setShowIOSGuide(false)}
                className="w-full min-h-[44px] rounded-xl bg-[#0F4C3A] text-white text-sm font-semibold"
              >
                Compris
              </button>
            </div>
          </div>
        )}
      </>
    );
  }

  return null;
};
