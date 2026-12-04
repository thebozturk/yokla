// Tolerance for typos (ADR-0045): a word the shop doesn't know, one edit away
// from exactly one word it knows, is read as that word. This is the correct
// shop's behaviour; a model-backed assistant reads past a typo the same way.
// An edit is a typo yokla writes, two neighbours swapped, a letter dropped or
// one doubled, never a letter replaced, so "test" isn't read as "tent"
// (ADR-0106). Like yokla's typos, a typo here never changes a word's first
// letter, so a word such as "sadece" isn't read as "iade" with a suffix. In
// an English message a typo is read only as an English word, so "terms" isn't
// "termos"; a one-letter suffix is Turkish, so the suffix swap reads only a
// Turkish word, and "read" isn't "red" (ADR-0107). A few words of their own,
// such as "back", are never read as typos, nor as a typo's stem (ADR-0113).

import { loadShopData } from './catalog.ts';
import { ENGLISH_HINTS, fold, TURKISH_HINTS, type Language, type Written } from './language.ts';
import {
  ABSENT_TYPES,
  CART_TERMS,
  CHEAPER_TERMS,
  COLORS,
  GENDERS,
  HANDOFF_TERMS,
  longestTerm,
  OUT_OF_SCOPE_TERMS,
  POLICY_TOPICS,
  PRODUCT_TYPES,
  type Terms,
} from './vocabulary.ts';

/** The words of the price and size phrases the scripted model reads, folded. */
const PHRASE_WORDS: Terms = {
  tr: [
    'alti',
    'altinda',
    'altindaki',
    'ucuz',
    'fazla',
    'ustu',
    'uzeri',
    'uzerinde',
    'uzerindeki',
    'pahali',
    'beden',
    'numara',
  ],
  en: [
    'under',
    'below',
    'less',
    'than',
    'cheaper',
    'most',
    'over',
    'above',
    'more',
    'least',
    'size',
  ],
};

const LISTS: readonly Terms[] = [
  ...[...PRODUCT_TYPES, ...ABSENT_TYPES, ...COLORS, ...GENDERS, ...POLICY_TOPICS].map(
    (entry) => entry.terms,
  ),
  OUT_OF_SCOPE_TERMS,
  CHEAPER_TERMS,
  CART_TERMS,
  HANDOFF_TERMS,
  PHRASE_WORDS,
];

/** The words of each language the shop reads requests by, folded (ADR-0107). */
export const WORDS_IN: Readonly<Record<Language, ReadonlySet<string>>> = {
  tr: new Set(LISTS.flatMap((terms) => terms.tr.flatMap((term) => term.split(' ')))),
  en: new Set(LISTS.flatMap((terms) => terms.en.flatMap((term) => term.split(' ')))),
};

/**
 * The words the shop reads requests by, folded: its terms' words and its
 * phrases' words, in either language. A typo is read as one of them.
 */
export const VOCABULARY_WORDS: ReadonlySet<string> = new Set([...WORDS_IN.tr, ...WORDS_IN.en]);

/**
 * Words the real runs held that the typo reading took for the shop's words,
 * though no typo yokla writes of a shop word gives them (ADR-0106): "catalog"
 * isn't "canta" and a suffix, nor "greeting" "green" and one. "mean" left the
 * list when the suffix swap became Turkish (ADR-0107). "boost" and "coast"
 * would be "boot" and "coat" with a plural's s swapped (ADR-0111). "back",
 * "last", "share" and "gonderi" are words of their own that a shop word gives
 * with a letter dropped, as yokla's typos do; the real runs hold them as
 * words (ADR-0113). No word of the list is a typo's stem either, so "shared"
 * left it: it is no longer "shares" and "d". "bedel", a price, would be
 * "beden" and an "l", read as size L (ADR-0114).
 */
export const NOT_TYPOS: readonly string[] = [
  'catalog',
  'greeting',
  'related',
  'canary',
  'relay',
  'uzere',
  'boost',
  'coast',
  'back',
  'last',
  'share',
  'gonderi',
  'bedel',
];

/**
 * Words the shop knows besides its vocabulary, never read as a typo of
 * another word: each language's common words ("show" isn't "shoe"), the
 * words of its products' names ("carbon" isn't "cart" and a suffix), and
 * the words above.
 */
const OTHER_KNOWN_WORDS: ReadonlySet<string> = new Set([
  ...TURKISH_HINTS,
  ...ENGLISH_HINTS,
  ...NOT_TYPOS,
  ...loadShopData()
    .catalog.flatMap((product) => [product.name.tr, product.name.en])
    .flatMap((name) => fold(name).split(/[^a-z]+/u)),
]);

/**
 * Whether `written` is `known` with one typo of the kinds yokla writes
 * (ADR-0106): two neighbours swapped, a letter dropped, or a letter doubled.
 * A letter replaced, or added without doubling its neighbour, is no edit.
 */
export function oneEdit(written: string, known: string): boolean {
  if (written === known) return false;
  if (written.length === known.length) {
    const differ: number[] = [];
    for (let i = 0; i < written.length; i += 1) if (written[i] !== known[i]) differ.push(i);
    const [i, j] = differ;
    return (
      differ.length === 2 &&
      i !== undefined &&
      j === i + 1 &&
      written[i] === known[j] &&
      written[j] === known[i]
    );
  }
  // One letter more or less: past the first difference, the rest is the same. Two
  // or more letters leave rests of different lengths.
  const [long, short] = written.length > known.length ? [written, known] : [known, written];
  let i = 0;
  while (i < short.length && long[i] === short[i]) i += 1;
  if (long.slice(i + 1) !== short.slice(i)) return false;
  // One letter fewer is a drop; one letter more must double the letter before it.
  return written.length < known.length || long[i] === long[i - 1];
}

/**
 * Whether `written` is `known` and a one-letter suffix, the suffix swapped
 * with the stem's last letter: "mait" for "mati", read as "mat" (ADR-0106).
 */
function suffixSwapped(written: string, known: string): boolean {
  return written.slice(0, -2) + written.slice(-1) === known;
}

/**
 * Whether `word`, in a message written in `written`, is `known` with its suffix
 * swapped: any one-letter suffix of a Turkish word (ADR-0107), or, in an English
 * message, an English word's plural s (ADR-0111): "jackest" for "jackets", read
 * as "jacket", and "mesn" for "mens". No other English letter is read so, or
 * "shore" would be "shoe".
 */
function swappedSuffix(word: string, known: string, written: Written): boolean {
  if (WORDS_IN.tr.has(known)) return suffixSwapped(word, known);
  return written === 'en' && word.at(-2) === 's' && suffixSwapped(word, known);
}

/** A way to read a word: as `word`, over its first `length` letters. */
interface Reading {
  readonly word: string;
  readonly length: number;
}

/**
 * The ways to read a word of a message written in `written` as a vocabulary
 * word with the same first letter, or a stem and a suffix. In an English
 * message only an English word is a reading (ADR-0107). A typo that fits over
 * several stems is read over the longest (ADR-0111): "jackeets" is "jackets",
 * not "jacket" and "ets". A stem that is a word of NOT_TYPOS is no typo
 * (ADR-0113): "backing" isn't "black" and "ing", nor "gonderilecek"
 * "gonderim" and "lecek".
 */
export function readings(word: string, written: Written): Reading[] {
  const found: Reading[] = [];
  for (const known of written === 'en' ? WORDS_IN.en : VOCABULARY_WORDS) {
    if (known[0] !== word[0]) continue;
    if (known.length >= 4 && word.startsWith(known)) {
      found.push({ word: known, length: known.length });
    } else if (oneEdit(word, known) || swappedSuffix(word, known, written)) {
      found.push({ word: known, length: word.length });
    } else if (known.length >= 4) {
      const length = [known.length + 1, known.length, known.length - 1].find(
        (start) =>
          start >= 4 &&
          start < word.length &&
          !NOT_TYPOS.includes(word.slice(0, start)) &&
          oneEdit(word.slice(0, start), known),
      );
      if (length !== undefined) found.push({ word: known, length });
    }
  }
  return found;
}

/**
 * The word a word of four letters or more is a typo of. The reading that
 * covers most of the word wins, and only when one vocabulary word gives it;
 * a reading without a typo gives the word back as written. So "headalmps" is
 * "headlamps", not "head"; "ocagi" stays, as "ocag" and a suffix, not "ocak";
 * and "mati", a stem of three letters and a suffix, stays as written.
 */
function correction(word: string, written: Written): string | undefined {
  if (word.length < 4 || VOCABULARY_WORDS.has(word) || OTHER_KNOWN_WORDS.has(word)) {
    return undefined;
  }
  const found = readings(word, written);
  const longest = Math.max(0, ...found.map((reading) => reading.length));
  const best = found.filter((reading) => reading.length === longest);
  const words = new Set(best.map((reading) => reading.word));
  const [only] = words;
  return words.size === 1 && only !== undefined ? only + word.slice(longest) : undefined;
}

/** The shop's product and gender words of `count` words each, folded (ADR-0113). */
function nouns(count: number): Terms {
  const lists = [...PRODUCT_TYPES, ...ABSENT_TYPES, ...GENDERS].map((entry) => entry.terms);
  const pick = (terms: readonly string[]): string[] =>
    terms.filter((term) => term.split(' ').length === count);
  return {
    tr: lists.flatMap((terms) => pick(terms.tr)),
    en: lists.flatMap((terms) => pick(terms.en)),
  };
}

const ONE_WORD_NOUNS = nouns(1);
const TWO_WORD_NOUNS = nouns(2);

/**
 * Whether `first` and `second`, the folded words after a "back" in a message
 * written in `written`, start with a product or gender word (ADR-0113): one
 * word, read whole with the endings its language allows, as "tents", or two,
 * as "water bottle" or "sleeping-bag" (ADR-0115). "many" isn't "man" and a
 * suffix.
 */
function nounNext(first: string, second: string | undefined, written: Written): boolean {
  return (
    longestTerm(first, ONE_WORD_NOUNS, written) > 0 ||
    (second !== undefined && longestTerm(`${first} ${second}`, TWO_WORD_NOUNS, written) > 0)
  );
}

/**
 * Folded text, written in `written`, with each typo of a vocabulary word read
 * as that word. "back", a word of its own, is read as "black" only where a
 * colour stands, before a product or gender word (ADR-0113): "back backpack
 * under 1000" is yokla's typo of "black backpack under 1000", and "send back
 * the code" names no colour. "feedback" ends in no "back". A space follows
 * "back"; a hyphen may join the two words after it: "back back-pack" is
 * "black back-pack" (ADR-0115).
 */
export function correctTypos(text: string, written: Written): string {
  return text
    .replaceAll(/[a-z]+/gu, (word) => correction(word, written) ?? word)
    .replaceAll(
      /(?<![a-z0-9])back(?=\s+([a-z]+)(?:(?:\s+|-)([a-z]+))?)/gu,
      (word, first: string, second: string | undefined) =>
        nounNext(first, second, written) ? 'black' : word,
    );
}
