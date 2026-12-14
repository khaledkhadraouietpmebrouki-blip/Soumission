import {Download, Share2, X} from 'lucide-react';
import React, {useEffect, useMemo, useState} from 'react';
import {TenderRecord, makeBidKey} from '../types';
import {formatShortDateFR} from '../utils/dateAndReminders';
import {RenderedTenderPage, renderTenderPagesAsPng} from '../utils/exportTenderImage';

interface ImagePreviewModalProps {
  tender: TenderRecord | null;
  onClose: () => void;
}

export const ImagePreviewModal: React.FC<ImagePreviewModalProps> = ({tender, onClose}) => {
  const [pages, setPages] = useState<RenderedTenderPage[]>([]);
  const [onlyQuoted, setOnlyQuoted] = useState(true);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [shareNote, setShareNote] = useState('');

  const pricedLotsCount = useMemo(() => {
    if (!tender) return 0;
    return tender.projects.filter((lot) =>
      tender.contractors.some((c) => {
        const val = tender.bids[makeBidKey(lot.id, c.id)];
        return typeof val === 'number' && Number.isFinite(val) && val > 0;
      })
    ).length;
  }, [tender]);

  useEffect(() => {
    if (tender) {
      setOnlyQuoted(pricedLotsCount > 0);
    }
  }, [tender?.id, pricedLotsCount]);

  useEffect(() => {
    if (!tender) {
      setPages([]);
      return;
    }
    let active = true;
    setLoading(true);
    setError('');
    setShareNote('');
    renderTenderPagesAsPng(tender, {onlyQuoted: onlyQuoted && pricedLotsCount > 0})
      .then((res) => {
        if (active) setPages(res);
      })
      .catch((err) => {
        if (active) {
          setError(err instanceof Error ? err.message : "Erreur lors de la génération de l'image");
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [tender, onlyQuoted, pricedLotsCount]);

  if (!tender) return null;

  const baseName = `Consultation-${tender.tenderNumber.replace(/[^\w-]+/g, '_')}`;

  const downloadPage = (page: RenderedTenderPage) => {
    const fileName =
      page.totalPages > 1 ? `${baseName}-p${page.pageNumber}.png` : `${baseName}.png`;
    const a = document.createElement('a');
    a.href = page.dataUrl;
    a.download = fileName;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
  };

  const handleDownloadAll = () => {
    pages.forEach((p, idx) => {
      window.setTimeout(() => {
        downloadPage(p);
      }, idx * 200);
    });
  };

  const handleShare = async () => {
    if (pages.length === 0) return;
    setShareNote('');
    const files = pages.map((page) => {
      const fileName =
        page.totalPages > 1 ? `${baseName}-p${page.pageNumber}.png` : `${baseName}.png`;
      return new File([page.blob], fileName, {type: 'image/png'});
    });

    if (navigator.canShare && navigator.canShare({files})) {
      try {
        await navigator.share({
          title: `Consultation N° ${tender.tenderNumber} — ${tender.wilayaName}`,
          files,
        });
      } catch {
        // Cancelled
      }
    } else {
      handleDownloadAll();
      setShareNote('Image(s) enregistrée(s) sur votre appareil pour les partager.');
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/60 backdrop-blur-sm sm:p-4">
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="image-preview-title"
        className="w-full max-w-3xl rounded-t-3xl sm:rounded-2xl bg-white border border-[#E2E5E0] max-h-[92vh] flex flex-col overflow-hidden"
      >
        <div className="sm:hidden w-10 h-1.5 bg-[#D4D9D4] rounded-full mx-auto mt-3" />

        <div className="flex items-center justify-between px-5 py-3.5 border-b border-[#ECEFEA] gap-3">
          <div>
            <h2 id="image-preview-title" className="text-base sm:text-lg font-bold text-[#181C1A]">
              Imprimer en image (PNG)
            </h2>
            <p className="text-xs text-[#5C6660] tabular-nums">
              N° {tender.tenderNumber} · {tender.wilayaName} ({tender.wilayaCode}) · le{' '}
              {formatShortDateFR(tender.tenderDate)}
              {pricedLotsCount > 0 ? ` · ${pricedLotsCount}/${tender.projects.length} lot(s) chiffré(s)` : ''}
              {pages.length > 1 ? ` · ${pages.length} pages` : ''}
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

        {pricedLotsCount > 0 && tender.projects.length > 1 && (
          <div className="px-5 py-2.5 bg-[#FAFBF9] border-b border-[#ECEFEA] flex items-center justify-between gap-2">
            <label className="inline-flex items-center gap-2 text-xs font-semibold text-[#181C1A] cursor-pointer">
              <input
                type="checkbox"
                checked={onlyQuoted}
                onChange={(e) => setOnlyQuoted(e.target.checked)}
                className="w-4 h-4 accent-[#0F4C3A] rounded"
              />
              <span>
                Imprimer uniquement les lots chiffrés ({pricedLotsCount}/{tender.projects.length})
              </span>
            </label>
          </div>
        )}

        <div className="flex-1 overflow-auto p-4 sm:p-5 bg-[#F6F7F5] space-y-4">
          {loading && (
            <div className="h-64 flex items-center justify-center text-sm font-medium text-[#5C6660]">
              Génération de l’image haute résolution...
            </div>
          )}

          {error && (
            <div className="rounded-xl bg-red-50 border border-red-200 p-4 text-sm text-red-700">
              {error}
            </div>
          )}

          {pages.length > 0 && !loading && (
            <div className="space-y-4">
              {pages.map((page) => (
                <div key={page.pageNumber} className="space-y-1.5">
                  {page.totalPages > 1 && (
                    <div className="flex items-center justify-between px-1">
                      <span className="text-xs font-bold text-[#181C1A]">
                        Page {page.pageNumber} / {page.totalPages}
                      </span>
                      <button
                        type="button"
                        onClick={() => downloadPage(page)}
                        className="text-xs font-bold text-[#0F4C3A] hover:underline"
                      >
                        Télécharger page {page.pageNumber}
                      </button>
                    </div>
                  )}
                  <div className="rounded-xl border border-[#D4D9D4] bg-white p-2 overflow-auto">
                    <img
                      src={page.dataUrl}
                      alt={`Fiche Consultation ${tender.tenderNumber} page ${page.pageNumber}`}
                      className="w-full h-auto rounded-lg"
                    />
                  </div>
                </div>
              ))}
              <p className="text-xs text-[#5C6660] text-center tabular-nums">
                {pages.length === 1
                  ? `Image PNG prête (${pages[0].width} × ${pages[0].height} px)`
                  : `${pages.length} images PNG prêtes`}
              </p>
            </div>
          )}

          {shareNote && (
            <p className="mt-3 text-center text-xs font-medium text-[#0F4C3A]">{shareNote}</p>
          )}
        </div>

        <div className="p-4 border-t border-[#ECEFEA] bg-white flex flex-col sm:flex-row gap-2.5 pb-safe">
          <button
            type="button"
            disabled={pages.length === 0 || loading}
            onClick={handleDownloadAll}
            className="flex-1 min-h-[48px] inline-flex items-center justify-center gap-2 rounded-xl bg-[#0F4C3A] text-white font-semibold text-sm hover:bg-[#0B3A2C] disabled:opacity-50 transition-colors"
          >
            <Download className="w-4 h-4" />
            <span>
              {pages.length > 1
                ? `Enregistrer les ${pages.length} images (PNG)`
                : 'Enregistrer l’image (PNG)'}
            </span>
          </button>
          <button
            type="button"
            disabled={pages.length === 0 || loading}
            onClick={handleShare}
            className="flex-1 min-h-[48px] inline-flex items-center justify-center gap-2 rounded-xl border border-[#D4D9D4] bg-white text-[#181C1A] font-semibold text-sm hover:bg-[#F6F7F5] disabled:opacity-50 transition-colors"
          >
            <Share2 className="w-4 h-4 text-[#0F4C3A]" />
            <span>Partager</span>
          </button>
        </div>
      </div>
    </div>
  );
};
