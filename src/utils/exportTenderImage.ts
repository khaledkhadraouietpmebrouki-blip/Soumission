import {ContractorItem, ProjectItem, TenderRecord, makeBidKey} from '../types';
import {formatMontant, getProjectLowestBid} from './bidCalculations';
import {formatShortDateFR} from './dateAndReminders';

export interface RenderedTenderPage {
  dataUrl: string;
  blob: Blob;
  width: number;
  height: number;
  pageNumber: number;
  totalPages: number;
}

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
) {
  const radius = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.arcTo(x + w, y, x + w, y + h, radius);
  ctx.arcTo(x + w, y + h, x, y + h, radius);
  ctx.arcTo(x, y + h, x, y, radius);
  ctx.arcTo(x, y, x + w, y, radius);
  ctx.closePath();
}

function truncateText(ctx: CanvasRenderingContext2D, text: string, maxWidth: number): string {
  if (ctx.measureText(text).width <= maxWidth) return text;
  let result = text;
  while (result.length > 1 && ctx.measureText(`${result}…`).width > maxWidth) {
    result = result.slice(0, -1);
  }
  return `${result}…`;
}

function getContractorsForLot(
  lot: ProjectItem,
  contractors: ContractorItem[],
  bids: Record<string, number>,
  onlyQuoted: boolean
): ContractorItem[] {
  if (!onlyQuoted) return contractors;
  const quoted = contractors.filter((c) => {
    const val = bids[makeBidKey(lot.id, c.id)];
    return typeof val === 'number' && Number.isFinite(val) && val > 0;
  });
  return quoted;
}

async function renderSinglePage(
  tender: TenderRecord,
  pageProjects: ProjectItem[],
  pageNumber: number,
  totalPages: number,
  onlyQuoted: boolean
): Promise<RenderedTenderPage> {
  const contractors = tender.contractors;
  const canvasWidth = 920;
  const outerPad = 42;
  const contentW = canvasWidth - outerPad * 2;

  const topHeaderH = 104;
  const projectTitleH = 48;
  const colHeaderH = 44;
  const rowH = 50;
  const projectGap = 24;
  const footerH = 44;

  const blocksHeight =
    pageProjects.length === 0
      ? 90
      : pageProjects.reduce((sum, lot) => {
          const lotContractors = getContractorsForLot(lot, contractors, tender.bids, onlyQuoted);
          const rowsCount = Math.max(1, lotContractors.length);
          return sum + projectTitleH + colHeaderH + rowsCount * rowH + projectGap;
        }, 0);

  const canvasHeight = outerPad + topHeaderH + 24 + blocksHeight + footerH + outerPad;

  const dpr = 2;
  const canvas = document.createElement('canvas');
  canvas.width = canvasWidth * dpr;
  canvas.height = canvasHeight * dpr;

  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error("Impossible de générer l'image du tableau");
  }

  ctx.scale(dpr, dpr);
  ctx.direction = 'ltr';

  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(0, 0, canvasWidth, canvasHeight);

  ctx.strokeStyle = '#DCE2DC';
  ctx.lineWidth = 1.5;
  drawRoundedRect(ctx, 14, 14, canvasWidth - 28, canvasHeight - 28, 16);
  ctx.stroke();

  const hx = outerPad;
  const hy = outerPad;
  ctx.fillStyle = '#0F4C3A';
  drawRoundedRect(ctx, hx, hy, contentW, topHeaderH, 14);
  ctx.fill();

  ctx.fillStyle = '#A7F3D0';
  ctx.font = '600 12px "Plus Jakarta Sans", "Manrope", sans-serif';
  ctx.textAlign = 'left';
  ctx.fillText('N° CONSULTATION', hx + 26, hy + 34);
  ctx.textAlign = 'center';
  ctx.fillText('WILAYA', hx + contentW / 2, hy + 34);
  ctx.textAlign = 'right';
  ctx.fillText('DATE', hx + contentW - 26, hy + 34);

  ctx.fillStyle = '#FFFFFF';
  ctx.font = '800 26px "Plus Jakarta Sans", "Manrope", sans-serif';
  ctx.textAlign = 'left';
  ctx.fillText(truncateText(ctx, tender.tenderNumber, contentW * 0.34), hx + 26, hy + 72);

  ctx.font = '700 22px "Plus Jakarta Sans", "Manrope", sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText(
    truncateText(ctx, `${tender.wilayaName} (${tender.wilayaCode})`, contentW * 0.34),
    hx + contentW / 2,
    hy + 70
  );

  ctx.textAlign = 'right';
  const dateDisplay = tender.tenderTime
    ? `le ${formatShortDateFR(tender.tenderDate)} · ${tender.tenderTime}`
    : `le ${formatShortDateFR(tender.tenderDate)}`;
  ctx.fillText(dateDisplay, hx + contentW - 26, hy + 70);

  let cursorY = hy + topHeaderH + 24;

  if (pageProjects.length === 0) {
    ctx.fillStyle = '#6B7280';
    ctx.font = '500 16px "Manrope", sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('Aucun lot enregistré dans cette consultation.', canvasWidth / 2, cursorY + 40);
    cursorY += 90;
  } else {
    const entrepreneurColW = Math.round(contentW * 0.46);
    const amountColW = contentW - entrepreneurColW;
    const xLeft = outerPad;
    const xSplit = outerPad + entrepreneurColW;

    pageProjects.forEach((project) => {
      const lotLabel = project.name
        ? `Lot ${String(project.number).padStart(2, '0')} — ${project.name}`
        : `Lot ${String(project.number).padStart(2, '0')}`;

      ctx.fillStyle = '#181C1A';
      ctx.font = '700 17px "Plus Jakarta Sans", "Manrope", sans-serif';
      ctx.textAlign = 'left';
      ctx.fillText(truncateText(ctx, lotLabel, contentW - 12), xLeft, cursorY + 28);

      ctx.strokeStyle = '#0F4C3A';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(xLeft, cursorY + 38);
      ctx.lineTo(xLeft + contentW, cursorY + 38);
      ctx.stroke();

      cursorY += projectTitleH;

      ctx.fillStyle = '#EFF2EF';
      ctx.fillRect(xLeft, cursorY, contentW, colHeaderH);
      ctx.strokeStyle = '#D1D7D2';
      ctx.lineWidth = 1;
      ctx.strokeRect(xLeft, cursorY, contentW, colHeaderH);

      ctx.beginPath();
      ctx.moveTo(xSplit, cursorY);
      ctx.lineTo(xSplit, cursorY + colHeaderH);
      ctx.stroke();

      ctx.fillStyle = '#181C1A';
      ctx.font = '700 14px "Plus Jakarta Sans", "Manrope", sans-serif';
      ctx.textAlign = 'left';
      ctx.fillText('Entrepreneur', xLeft + 18, cursorY + 27);
      ctx.textAlign = 'right';
      ctx.fillText('Montant', xLeft + contentW - 18, cursorY + 27);

      cursorY += colHeaderH;

      const lotContractors = getContractorsForLot(project, contractors, tender.bids, onlyQuoted);
      const {winningContractorIds} = getProjectLowestBid(
        project.id,
        contractors,
        tender.bids
      );

      if (lotContractors.length === 0) {
        ctx.fillStyle = '#FFFFFF';
        ctx.fillRect(xLeft, cursorY, contentW, rowH);
        ctx.strokeStyle = '#E2E5E0';
        ctx.strokeRect(xLeft, cursorY, contentW, rowH);
        ctx.fillStyle = '#6B7280';
        ctx.font = '500 14px "Manrope", sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText(
          onlyQuoted ? 'Aucun prix saisi pour ce lot' : 'Aucun entrepreneur saisi',
          canvasWidth / 2,
          cursorY + 30
        );
        cursorY += rowH;
      } else {
        lotContractors.forEach((contractor, idx) => {
          const ry = cursorY;
          const amount = tender.bids[makeBidKey(project.id, contractor.id)];
          const isLowest = winningContractorIds.includes(contractor.id);

          ctx.fillStyle = idx % 2 === 1 ? '#FAFBF9' : '#FFFFFF';
          ctx.fillRect(xLeft, ry, contentW, rowH);

          ctx.strokeStyle = '#DFE3DF';
          ctx.lineWidth = 1;
          ctx.strokeRect(xLeft, ry, contentW, rowH);

          ctx.beginPath();
          ctx.moveTo(xSplit, ry);
          ctx.lineTo(xSplit, ry + rowH);
          ctx.stroke();

          ctx.fillStyle = isLowest ? '#14532D' : '#181C1A';
          ctx.font = isLowest
            ? '700 16px "Plus Jakarta Sans", "Manrope", sans-serif'
            : '600 16px "Manrope", sans-serif';
          ctx.textAlign = 'left';
          ctx.fillText(truncateText(ctx, contractor.name, entrepreneurColW - 32), xLeft + 18, ry + 31);

          if (isLowest) {
            const boxPadX = 10;
            const boxPadY = 5;
            const boxX = xSplit + boxPadX;
            const boxY = ry + boxPadY;
            const boxW = amountColW - boxPadX * 2;
            const boxH = rowH - boxPadY * 2;

            ctx.fillStyle = '#ECFDF5';
            drawRoundedRect(ctx, boxX, boxY, boxW, boxH, 8);
            ctx.fill();

            ctx.strokeStyle = '#16A34A';
            ctx.lineWidth = 3;
            drawRoundedRect(ctx, boxX, boxY, boxW, boxH, 8);
            ctx.stroke();

            ctx.fillStyle = '#15803D';
            ctx.font = '700 12px "Plus Jakarta Sans", "Manrope", sans-serif';
            ctx.textAlign = 'left';
            ctx.fillText('✓ Moins-disant', boxX + 12, ry + 29);

            ctx.fillStyle = '#14532D';
            ctx.font = '700 17px "IBM Plex Mono", monospace';
            ctx.textAlign = 'right';
            ctx.fillText(formatMontant(amount), boxX + boxW - 14, ry + 31);
          } else {
            ctx.fillStyle = amount && amount > 0 ? '#1F2937' : '#9CA3AF';
            ctx.font = '600 16px "IBM Plex Mono", monospace';
            ctx.textAlign = 'right';
            ctx.fillText(formatMontant(amount), xLeft + contentW - 24, ry + 31);
          }

          cursorY += rowH;
        });
      }

      cursorY += projectGap;
    });
  }

  ctx.fillStyle = '#6B7280';
  ctx.font = '500 12px "Manrope", sans-serif';
  ctx.textAlign = 'left';
  ctx.fillText('Carnet Consultations — Moins-disant encadré en vert', outerPad, cursorY + 16);

  ctx.textAlign = 'right';
  const todayStr = new Date().toLocaleDateString('fr-FR');
  const pageSuffix = totalPages > 1 ? ` · Page ${pageNumber}/${totalPages}` : '';
  ctx.fillText(`Édité le ${todayStr}${pageSuffix}`, canvasWidth - outerPad, cursorY + 16);

  const dataUrl = canvas.toDataURL('image/png');
  const blob = await new Promise<Blob>((resolve, reject) => {
    canvas.toBlob((b) => {
      if (b) resolve(b);
      else reject(new Error('Échec de conversion en PNG'));
    }, 'image/png');
  });

  return {
    dataUrl,
    blob,
    width: canvasWidth,
    height: canvasHeight,
    pageNumber,
    totalPages,
  };
}

export async function renderTenderPagesAsPng(
  tender: TenderRecord,
  options: {onlyQuoted?: boolean} = {}
): Promise<RenderedTenderPage[]> {
  if (typeof document !== 'undefined' && 'fonts' in document) {
    try {
      await document.fonts.ready;
    } catch {
      // Proceed even if font readiness rejects
    }
  }

  const onlyQuoted = Boolean(options.onlyQuoted);
  const quotedProjects = onlyQuoted
    ? tender.projects.filter(
        (lot) => getContractorsForLot(lot, tender.contractors, tender.bids, true).length > 0
      )
    : tender.projects;

  const projectsToRender =
    onlyQuoted && quotedProjects.length > 0 ? quotedProjects : tender.projects;

  if (projectsToRender.length === 0) {
    return [await renderSinglePage(tender, [], 1, 1, onlyQuoted)];
  }

  // Cap logical height per PNG page at ~3100px so 2x DPR stays well below mobile canvas limits
  const maxContentHeightPerPage = 3100;
  const projectTitleH = 48;
  const colHeaderH = 44;
  const rowH = 50;
  const projectGap = 24;

  const chunks: ProjectItem[][] = [];
  let currentChunk: ProjectItem[] = [];
  let currentHeight = 0;

  for (const lot of projectsToRender) {
    const lotContractors = getContractorsForLot(lot, tender.contractors, tender.bids, onlyQuoted);
    const rowsCount = Math.max(1, lotContractors.length);
    const blockH = projectTitleH + colHeaderH + rowsCount * rowH + projectGap;

    if (currentChunk.length > 0 && currentHeight + blockH > maxContentHeightPerPage) {
      chunks.push(currentChunk);
      currentChunk = [lot];
      currentHeight = blockH;
    } else {
      currentChunk.push(lot);
      currentHeight += blockH;
    }
  }

  if (currentChunk.length > 0) {
    chunks.push(currentChunk);
  }

  const totalPages = chunks.length;
  const pages: RenderedTenderPage[] = [];
  for (let i = 0; i < totalPages; i++) {
    pages.push(await renderSinglePage(tender, chunks[i], i + 1, totalPages, onlyQuoted));
  }
  return pages;
}

export async function renderTenderAsPng(tender: TenderRecord): Promise<RenderedTenderPage> {
  const pages = await renderTenderPagesAsPng(tender);
  return pages[0];
}
