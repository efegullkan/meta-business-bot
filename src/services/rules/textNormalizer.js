// Folds Turkish (and other common Latin) characters so "Fiyatı", "fiyati" and "FİYATI" compare equal.
const FOLD = { ç: 'c', ğ: 'g', ı: 'i', ö: 'o', ş: 's', ü: 'u' };

export function normalizeText(input) {
  if (typeof input !== 'string') return '';
  return input
    .toLocaleLowerCase('tr-TR')
    .replace(/[çğıöşü]/g, (ch) => FOLD[ch])
    .normalize('NFD')
    .replace(/\p{M}+/gu, '') // strip remaining diacritics (é → e, i̇ → i)
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim();
}

export function tokenize(input) {
  const normalized = normalizeText(input);
  return normalized ? normalized.split(' ') : [];
}
