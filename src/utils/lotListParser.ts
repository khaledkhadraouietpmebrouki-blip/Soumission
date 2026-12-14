import {BLUEPRINT_LIMITS} from '../types';

export interface ParsedLotEntry {
  number: number;
  affaireNumber: string;
  intitule: string;
  adresse: string;
  programme: string;
}

export interface LotParseResult {
  lots: ParsedLotEntry[];
  duplicatesSkipped: number;
  truncatedCount: number;
}

function isHeaderLine(line: string): boolean {
  const norm = line
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');
  return (
    (norm.includes('num lot') && norm.includes('affaires')) ||
    (norm.includes('n° affaire') && norm.includes('intitule')) ||
    (norm.includes('n°affaire') && norm.includes('intitule')) ||
    (norm.includes('c. max') && norm.includes('lettre soumission')) ||
    (norm.includes('programme') && norm.includes('categ'))
  );
}

function isShortLotHeaderLine(line: string): {number: number} | null {
  // Matches lines like "1\tB", "34\tC", "1", "Lot 12", "12\tB\t"
  const match = /^(?:lot\s*)?(\d{1,3})(?:[\t\s]+[a-dA-D]{1,2})?$/i.exec(line.trim());
  if (!match) return null;
  const num = Number(match[1]);
  if (!Number.isInteger(num) || num < 1 || num > 999) return null;
  return {number: num};
}

function parseDetailRow(line: string): {
  affaireNumber: string;
  intitule: string;
  adresse: string;
  programme: string;
} {
  if (line.includes('\t')) {
    const cols = line
      .split('\t')
      .map((c) => c.replace(/\s+/g, ' ').trim())
      .filter((c, idx, arr) => c.length > 0 || idx < arr.length - 1);

    if (cols.length >= 2 && /^\d{6,16}$/.test(cols[0])) {
      return {
        affaireNumber: cols[0],
        intitule: cols[1] || '',
        adresse: cols[2] || '',
        programme: cols[3] || '',
      };
    }
    return {
      affaireNumber: '',
      intitule: cols[0] || '',
      adresse: cols[1] || '',
      programme: cols[2] || '',
    };
  }

  const spaceMatch = /^(\d{7,16})\s+(.+)$/.exec(line.trim());
  if (spaceMatch) {
    return {
      affaireNumber: spaceMatch[1],
      intitule: spaceMatch[2].replace(/\s+/g, ' ').trim(),
      adresse: '',
      programme: '',
    };
  }

  return {
    affaireNumber: '',
    intitule: line.replace(/\s+/g, ' ').trim(),
    adresse: '',
    programme: '',
  };
}

export function parseLotListText(rawText: string): LotParseResult {
  const lines = rawText
    .replace(/\r\n?/g, '\n')
    .split('\n')
    .map((l) => l.trim())
    .filter((l) => l.length > 0 && !isHeaderLine(l));

  const rawParsed: ParsedLotEntry[] = [];
  let i = 0;

  while (i < lines.length) {
    const current = lines[i];

    // Pattern 1: 2-line portal format: "1\tB" followed by "13202600715\tA.E.G Maison ..."
    const lotHeader = isShortLotHeaderLine(current);
    if (lotHeader && i + 1 < lines.length && !isShortLotHeaderLine(lines[i + 1])) {
      const detail = parseDetailRow(lines[i + 1]);
      if (detail.intitule || detail.affaireNumber) {
        rawParsed.push({
          number: lotHeader.number,
          affaireNumber: detail.affaireNumber,
          intitule: detail.intitule || detail.affaireNumber,
          adresse: detail.adresse,
          programme: detail.programme,
        });
        i += 2;
        continue;
      }
    }

    // Pattern 2: Single-line tab/semicolon table: "1\t13202600715\tA.E.G..." or "1\tA.E.G..."
    if (current.includes('\t') || current.includes(';')) {
      const sep = current.includes('\t') ? '\t' : ';';
      const cols = current
        .split(sep)
        .map((c) => c.replace(/\s+/g, ' ').trim())
        .filter((c) => c.length > 0);

      if (cols.length >= 2 && /^(?:lot\s*)?(\d{1,3})$/i.test(cols[0])) {
        const num = Number(cols[0].replace(/[^0-9]/g, ''));
        let offset = 1;
        if (cols[offset] && /^[a-dA-D]{1,2}$/.test(cols[offset]) && cols.length > offset + 1) {
          offset++;
        }
        let affaireNumber = '';
        if (cols[offset] && /^\d{6,16}$/.test(cols[offset]) && cols.length > offset + 1) {
          affaireNumber = cols[offset];
          offset++;
        }
        const intitule = cols[offset] || affaireNumber;
        if (intitule) {
          rawParsed.push({
            number: num,
            affaireNumber,
            intitule,
            adresse: cols[offset + 1] || '',
            programme: cols[offset + 2] || '',
          });
          i += 1;
          continue;
        }
      }
    }

    // Pattern 3: Numbered text line: "Lot 01 : ..." or "1 - ..." or "1) ..." or "1. ..."
    const numberedMatch = /^(?:lot\s*)?(\d{1,3})\s*[:\-–.)]\s+(.+)$/i.exec(current);
    if (numberedMatch) {
      const num = Number(numberedMatch[1]);
      const rest = parseDetailRow(numberedMatch[2]);
      if (num >= 1 && num <= 999 && rest.intitule) {
        rawParsed.push({
          number: num,
          affaireNumber: rest.affaireNumber,
          intitule: rest.intitule,
          adresse: rest.adresse,
          programme: rest.programme,
        });
        i += 1;
        continue;
      }
    }

    // Pattern 4: Plain line without explicit number
    if (!lotHeader) {
      const detail = parseDetailRow(current);
      if (detail.intitule) {
        rawParsed.push({
          number: rawParsed.length + 1,
          affaireNumber: detail.affaireNumber,
          intitule: detail.intitule,
          adresse: detail.adresse,
          programme: detail.programme,
        });
      }
    }

    i += 1;
  }

  // Deduplicate exact repeated lot numbers (e.g. duplicate Lot 33 in pasted tables)
  const seenNumbers = new Set<number>();
  const uniqueLots: ParsedLotEntry[] = [];
  let duplicatesSkipped = 0;

  for (const item of rawParsed) {
    if (seenNumbers.has(item.number)) {
      duplicatesSkipped++;
      continue;
    }
    seenNumbers.add(item.number);
    uniqueLots.push(item);
  }

  const truncatedCount = Math.max(0, uniqueLots.length - BLUEPRINT_LIMITS.MAX_PROJECTS);
  const capped = uniqueLots.slice(0, BLUEPRINT_LIMITS.MAX_PROJECTS);

  return {
    lots: capped,
    duplicatesSkipped,
    truncatedCount,
  };
}

export function formatParsedLotName(
  entry: ParsedLotEntry,
  includeAffaireNumber: boolean
): string {
  const base =
    includeAffaireNumber && entry.affaireNumber
      ? `${entry.affaireNumber} — ${entry.intitule}`
      : entry.intitule;
  return base.trim().slice(0, BLUEPRINT_LIMITS.MAX_PROJECT_NAME_LEN);
}
