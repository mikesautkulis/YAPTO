const MAX_CUSTOM_DICTIONARY_WORDS = 2000;

export function normalizeSpellApostrophes(word: string): string {
  return word.replace(/[’‘`]/g, "'");
}

export function normalizeSpellDictionaryWord(raw: string): string {
  const cleaned = normalizeSpellApostrophes(raw)
    .trim()
    .replace(/^[^A-Za-z]+|[^A-Za-z']+$/g, '')
    .replace(/'+$/g, '');
  if (!cleaned || !/[A-Za-z]/.test(cleaned)) return '';
  return cleaned;
}

export function normalizeCustomSpellDictionary(raw?: unknown): string[] {
  if (!Array.isArray(raw)) return [];
  const seenLower = new Set<string>();
  const out: string[] = [];
  for (const entry of raw) {
    if (typeof entry !== 'string') continue;
    const normalized = normalizeSpellDictionaryWord(entry);
    if (!normalized) continue;
    const lower = normalized.toLowerCase();
    if (seenLower.has(lower)) continue;
    seenLower.add(lower);
    out.push(normalized);
    if (out.length >= MAX_CUSTOM_DICTIONARY_WORDS) break;
  }
  return out;
}

export function buildLowercaseWordSet(words?: readonly string[]): Set<string> {
  const set = new Set<string>();
  if (!words) return set;
  for (const w of words) {
    const normalized = normalizeSpellDictionaryWord(w);
    if (normalized) {
      set.add(normalized.toLowerCase());
    }
  }
  return set;
}
