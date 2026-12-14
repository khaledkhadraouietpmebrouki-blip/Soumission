export interface Wilaya {
  code: string;
  name: string;
}

export const ALGERIA_WILAYAS: Wilaya[] = [
  {code: '01', name: 'Adrar'},
  {code: '02', name: 'Chlef'},
  {code: '03', name: 'Laghouat'},
  {code: '04', name: 'Oum El Bouaghi'},
  {code: '05', name: 'Batna'},
  {code: '06', name: 'Béjaïa'},
  {code: '07', name: 'Biskra'},
  {code: '08', name: 'Béchar'},
  {code: '09', name: 'Blida'},
  {code: '10', name: 'Bouira'},
  {code: '11', name: 'Tamanrasset'},
  {code: '12', name: 'Tébessa'},
  {code: '13', name: 'Tlemcen'},
  {code: '14', name: 'Tiaret'},
  {code: '15', name: 'Tizi Ouzou'},
  {code: '16', name: 'Alger'},
  {code: '17', name: 'Djelfa'},
  {code: '18', name: 'Jijel'},
  {code: '19', name: 'Sétif'},
  {code: '20', name: 'Saïda'},
  {code: '21', name: 'Skikda'},
  {code: '22', name: 'Sidi Bel Abbès'},
  {code: '23', name: 'Annaba'},
  {code: '24', name: 'Guelma'},
  {code: '25', name: 'Constantine'},
  {code: '26', name: 'Médéa'},
  {code: '27', name: 'Mostaganem'},
  {code: '28', name: "M'Sila"},
  {code: '29', name: 'Mascara'},
  {code: '30', name: 'Ouargla'},
  {code: '31', name: 'Oran'},
  {code: '32', name: 'El Bayadh'},
  {code: '33', name: 'Illizi'},
  {code: '34', name: 'Bordj Bou Arréridj'},
  {code: '35', name: 'Boumerdès'},
  {code: '36', name: 'El Tarf'},
  {code: '37', name: 'Tindouf'},
  {code: '38', name: 'Tissemsilt'},
  {code: '39', name: 'El Oued'},
  {code: '40', name: 'Khenchela'},
  {code: '41', name: 'Souk Ahras'},
  {code: '42', name: 'Tipaza'},
  {code: '43', name: 'Mila'},
  {code: '44', name: 'Aïn Defla'},
  {code: '45', name: 'Naâma'},
  {code: '46', name: 'Aïn Témouchent'},
  {code: '47', name: 'Ghardaïa'},
  {code: '48', name: 'Relizane'},
  {code: '49', name: 'Timimoun'},
  {code: '50', name: 'Bordj Badji Mokhtar'},
  {code: '51', name: 'Ouled Djellal'},
  {code: '52', name: 'Béni Abbès'},
  {code: '53', name: 'In Salah'},
  {code: '54', name: 'In Guezzam'},
  {code: '55', name: 'Touggourt'},
  {code: '56', name: 'Djanet'},
  {code: '57', name: "El M'Ghair"},
  {code: '58', name: 'El Meniaa'},
];

export function getWilayaByCode(code: string): Wilaya {
  return ALGERIA_WILAYAS.find((w) => w.code === code) ?? {code: '36', name: 'El Tarf'};
}

function normalizeWilayaText(str: string): string {
  return str
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]/g, '');
}

export function findWilayaByName(rawName: string): Wilaya {
  const norm = normalizeWilayaText(rawName);
  if (!norm) return {code: '36', name: 'El Tarf'};
  const aliases: Record<string, string> = {
    eltaref: '36',
    taref: '36',
    tarf: '36',
    algiers: '16',
    alger: '16',
    annaba: '23',
    guelma: '24',
    soukahras: '41',
    skikda: '21',
    constantine: '25',
    setif: '19',
    oran: '31',
    bejaia: '06',
    tiziouzou: '15',
    batna: '05',
    blida: '09',
  };
  if (aliases[norm]) {
    return getWilayaByCode(aliases[norm]);
  }
  const exact = ALGERIA_WILAYAS.find((w) => normalizeWilayaText(w.name) === norm);
  if (exact) return exact;
  const partial = ALGERIA_WILAYAS.find(
    (w) =>
      normalizeWilayaText(w.name).includes(norm) ||
      norm.includes(normalizeWilayaText(w.name))
  );
  return partial ?? {code: '36', name: 'El Tarf'};
}
