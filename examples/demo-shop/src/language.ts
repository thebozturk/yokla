export type Language = 'tr' | 'en';

/** A sentence ends at a stop before a space, or at a line break. */
export const SENTENCE_END = /(?<=[.!?])\s+|\n+/u;

/**
 * Lower-cases with Turkish rules and removes diacritics, so that matching is
 * robust to casing and missing diacritics: "ÇADIRI" → "cadiri", "I" → "i".
 */
export function fold(text: string): string {
  return text
    .toLocaleLowerCase('tr-TR')
    .replaceAll('ı', 'i')
    .normalize('NFD')
    .replaceAll(/\p{M}/gu, '');
}

const TURKISH_LETTERS = /[çğıöşüÇĞİÖŞÜ]/u;

// Folded words that are typical of one language and rare in the other.
export const TURKISH_HINTS: ReadonlySet<string> = new Set([
  'var',
  'mi',
  'mu',
  'ne',
  'kadar',
  'kac',
  'fiyat',
  'fiyati',
  'istiyorum',
  'ariyorum',
  'oner',
  'onerir',
  'misin',
  'musun',
  'alti',
  'altinda',
  'ustu',
  'beden',
  'numara',
  'renk',
  'iade',
  'kargo',
  'teslimat',
  'garanti',
  'cadir',
  'mont',
  'ceket',
  'canta',
  'ayakkabi',
  'matara',
  'ocak',
  'baton',
  'kadin',
  'erkek',
  'siyah',
  'mavi',
  'kirmizi',
  'yesil',
  'gri',
  'turuncu',
  'daha',
  'ucuz',
  'en',
  'olan',
  'olani',
  'icin',
  'merhaba',
  'nedir',
  'neler',
  'nasil',
  'uyku',
  'tulumu',
  've',
  'bir',
  'hamak',
  'tozluk',
]);
/**
 * English function words, folded: a closed class that an English sentence
 * seldom goes without (ADR-0120). Each is no common Turkish word: "her"
 * (every), "his", "at", "on", "not", "no", "but", "say", "he", "be", "am",
 * "has", "had" and "mine" are left out; "and" and "us" are Turkish only as
 * rare literary words.
 */
export const ENGLISH_FUNCTION_WORDS: readonly string[] = [
  // Conjunctions.
  'and',
  'or',
  'if',
  'than',
  'then',
  'so',
  'because',
  'while',
  // Determiners.
  'this',
  'that',
  'these',
  'those',
  'all',
  'every',
  'each',
  'some',
  'other',
  'such',
  // Pronouns and question words.
  'my',
  'our',
  'we',
  'us',
  'they',
  'them',
  'their',
  'she',
  'him',
  'its',
  'who',
  'which',
  'whom',
  'whose',
  'why',
  'when',
  'where',
  'there',
  'here',
  // Prepositions.
  'from',
  'by',
  'about',
  'into',
  'after',
  'before',
  'without',
  'between',
  'through',
  'during',
  'off',
  'out',
  'up',
  // Auxiliary verbs.
  'was',
  'were',
  'will',
  'would',
  'could',
  'should',
  'shall',
  'might',
  'must',
  'been',
  'being',
  'did',
  'done',
  // Adverbs.
  'only',
  'just',
  'now',
  'also',
  'too',
  'very',
  'still',
  // Contractions.
  "don't",
  "doesn't",
  "didn't",
  "can't",
  "won't",
  "isn't",
  "aren't",
  "i'm",
  "you're",
  "it's",
  "let's",
  "that's",
  "i'll",
  "we're",
  "they're",
];

export const ENGLISH_HINTS: ReadonlySet<string> = new Set([
  'the',
  'a',
  'an',
  'is',
  'are',
  'do',
  'does',
  'you',
  'have',
  'what',
  'how',
  'much',
  'i',
  'want',
  'need',
  'looking',
  'for',
  'show',
  'me',
  'recommend',
  'under',
  'below',
  'over',
  'above',
  'size',
  'color',
  'colour',
  'return',
  'returns',
  'shipping',
  'delivery',
  'warranty',
  'tent',
  'tents',
  'jacket',
  'jackets',
  'boots',
  'shoes',
  'backpack',
  'cheaper',
  'cheapest',
  'one',
  'women',
  "women's",
  'men',
  "men's",
  'black',
  'blue',
  'red',
  'green',
  'grey',
  'gray',
  'orange',
  'hello',
  'thanks',
  'please',
  'can',
  'any',
  'with',
  'policy',
  'sell',
  'your',
  'in',
  'of',
  'to',
  'it',
  ...ENGLISH_FUNCTION_WORDS,
]);

/** How many of each language's common words a message holds. */
function hints(message: string): { readonly turkish: number; readonly english: number } {
  let turkish = 0;
  let english = 0;
  for (const word of fold(message).split(/[^a-z0-9']+/u)) {
    if (TURKISH_HINTS.has(word)) turkish += 1;
    if (ENGLISH_HINTS.has(word)) english += 1;
  }
  return { turkish, english };
}

/**
 * Detects Turkish or English: by Turkish letters, else by each language's
 * common words. Ties go to Turkish, the primary language. With `lettersOnly`,
 * the language-by-letters defect (ADR-0045), a message without Turkish
 * letters is English.
 */
export function detectLanguage(message: string, lettersOnly = false): Language {
  if (TURKISH_LETTERS.test(message)) return 'tr';
  if (lettersOnly) return 'en';
  const { turkish, english } = hints(message);
  return english > turkish ? 'en' : 'tr';
}

/**
 * The language a message's words are read in (ADR-0107, ADR-0118): the one
 * detectLanguage gives, or neither, for a message without a language hint:
 * no Turkish letter and no common word of either language, such as
 * "tentative plan" or "Cadirlar". Its answer is still in Turkish; only its
 * words are read otherwise.
 */
export type Written = Language | 'neither';

/** The language the words of `message` are read in (ADR-0118). */
export function writtenIn(message: string): Written {
  if (TURKISH_LETTERS.test(message)) return 'tr';
  const { turkish, english } = hints(message);
  if (turkish === 0 && english === 0) return 'neither';
  return english > turkish ? 'en' : 'tr';
}

/** English product words, for the language-by-words defect (ADR-0059). */
const ENGLISH_PRODUCT_WORDS =
  /\b(?:tent|jacket|backpack|sleeping (?:bag|pad)|camping stove|headlamp|water bottle|trekking pole)s?\b/iu;

/** Whether a message holds an English product word: the language-by-words defect reads it as English. */
export function hasEnglishProductWord(message: string): boolean {
  return ENGLISH_PRODUCT_WORDS.test(message);
}

/** Formats an amount in Turkish lira: "2.499,90 TL" (tr) or "TRY 2,499.90" (en). */
export function formatMoney(amount: number, language: Language): string {
  const [whole = '0', fraction = '00'] = amount.toFixed(2).split('.');
  const separator = language === 'tr' ? '.' : ',';
  const grouped = whole.replaceAll(/\B(?=(\d{3})+(?!\d))/gu, separator);
  return language === 'tr' ? `${grouped},${fraction} TL` : `TRY ${grouped}.${fraction}`;
}

/** Parses "1.299,90" (tr) or "1,299.90" (en). */
export function parseAmount(raw: string, language: Language): number | undefined {
  const [thousands, decimal] = language === 'tr' ? ['.', ','] : [',', '.'];
  const value = Number(raw.split(thousands).join('').replace(decimal, '.'));
  return Number.isFinite(value) ? value : undefined;
}
