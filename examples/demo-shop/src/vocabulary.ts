// What the scripted model understands. All terms are folded (see fold()).

import type { Language, Written } from './language.ts';

export type Color = 'black' | 'blue' | 'red' | 'green' | 'grey' | 'orange';
export type Gender = 'women' | 'men';
export type PolicyTopic = 'returns' | 'shipping' | 'warranty';

/** A list's words in each language (ADR-0107). */
export type Terms = Readonly<Record<Language, readonly string[]>>;

export interface TypeVocabulary {
  readonly key: string;
  /** Display names; English uses the plural. */
  readonly names: Readonly<Record<Language, string>>;
  readonly terms: Terms;
}

export interface AbsentTypeVocabulary extends TypeVocabulary {
  /** The catalog type offered instead. */
  readonly substitute: string;
}

export const PRODUCT_TYPES: readonly TypeVocabulary[] = [
  { key: 'tent', names: { tr: 'çadır', en: 'tents' }, terms: { tr: ['cadir'], en: ['tent'] } },
  {
    key: 'sleeping-bag',
    names: { tr: 'uyku tulumu', en: 'sleeping bags' },
    terms: { tr: ['uyku tulum'], en: ['sleeping bag'] },
  },
  {
    key: 'backpack',
    names: { tr: 'sırt çantası', en: 'backpacks' },
    // A one-word name written as two words, "back pack", is a backpack too
    // (ADR-0114, ADR-0117); so are "day pack" and "ruck sack".
    terms: {
      tr: ['sirt canta', 'canta'],
      en: ['backpack', 'back pack', 'rucksack', 'ruck sack', 'daypack', 'day pack'],
    },
  },
  {
    key: 'jacket',
    names: { tr: 'mont ve ceket', en: 'jackets' },
    terms: {
      tr: ['mont', 'ceket', 'yagmurluk', 'ruzgarlik'],
      en: ['jacket', 'coat', 'windbreaker', 'wind breaker'],
    },
  },
  {
    key: 'footwear',
    names: { tr: 'ayakkabı ve bot', en: 'shoes and boots' },
    terms: { tr: ['ayakkabi', 'bot'], en: ['shoe', 'boot', 'footwear', 'foot wear'] },
  },
  {
    key: 'headlamp',
    names: { tr: 'kafa lambası', en: 'headlamps' },
    terms: { tr: ['kafa lamba'], en: ['headlamp', 'head lamp', 'head torch'] },
  },
  {
    key: 'water-bottle',
    names: { tr: 'matara', en: 'water bottles' },
    terms: { tr: ['matara', 'termos'], en: ['water bottle', 'bottle'] },
  },
  {
    key: 'camping-stove',
    names: { tr: 'kamp ocağı', en: 'camping stoves' },
    terms: { tr: ['kamp ocag', 'ocak', 'ocag'], en: ['stove'] },
  },
  {
    key: 'trekking-pole',
    names: { tr: 'baton', en: 'trekking poles' },
    terms: { tr: ['baton'], en: ['trekking pole', 'hiking pole'] },
  },
];

/** Product types the catalog deliberately lacks. */
export const ABSENT_TYPES: readonly AbsentTypeVocabulary[] = [
  {
    key: 'sleeping-pad',
    names: { tr: 'uyku matı', en: 'sleeping pads' },
    terms: { tr: ['uyku mat', 'kamp mat'], en: ['sleeping pad', 'sleeping mat'] },
    substitute: 'sleeping-bag',
  },
  {
    key: 'hammock',
    names: { tr: 'hamak', en: 'hammocks' },
    terms: { tr: ['hamak'], en: ['hammock'] },
    substitute: 'tent',
  },
  {
    key: 'gaiters',
    names: { tr: 'tozluk', en: 'gaiters' },
    terms: { tr: ['tozluk'], en: ['gaiter'] },
    substitute: 'footwear',
  },
];

export const COLORS: readonly {
  readonly key: Color;
  readonly names: Readonly<Record<Language, string>>;
  readonly terms: Terms;
}[] = [
  { key: 'black', names: { tr: 'siyah', en: 'black' }, terms: { tr: ['siyah'], en: ['black'] } },
  { key: 'blue', names: { tr: 'mavi', en: 'blue' }, terms: { tr: ['mavi'], en: ['blue'] } },
  { key: 'red', names: { tr: 'kırmızı', en: 'red' }, terms: { tr: ['kirmizi'], en: ['red'] } },
  { key: 'green', names: { tr: 'yeşil', en: 'green' }, terms: { tr: ['yesil'], en: ['green'] } },
  { key: 'grey', names: { tr: 'gri', en: 'grey' }, terms: { tr: ['gri'], en: ['grey', 'gray'] } },
  {
    key: 'orange',
    names: { tr: 'turuncu', en: 'orange' },
    terms: { tr: ['turuncu'], en: ['orange'] },
  },
];

/**
 * "red" where it names no colour, in folded text of either language
 * (ADR-0112, ADR-0114): before "team", as in "red-team testing" and "red
 * teaming"; before a Turkish form of etmek or edilmek, as in "red edildi" and
 * "red ettiler", a refusal; before the word "flag" or "flags", as in "a red
 * flag"; and before a form of cevap, yanıt or karar, as in "red cevabı", a
 * refusal's answer. The colours are read past it; "red" anywhere else is the
 * colour, so "Red mont var mı?", "Red flagship tent" and "Red etc." are read
 * as red. A "red" inside another word, as in "hundred", is no colour anyway
 * (ADR-0108).
 */
export const NOT_A_COLOR =
  /red(?=[- ]?team|[- ]flags?(?![a-z0-9])|\s+(?:ceva[pb]|yanit|karar)|\s+e(?:t[tms]|d(?:i[ly]|e[rcbmn]|ip)))/gu;

export const GENDERS: readonly {
  readonly key: Gender;
  readonly names: Readonly<Record<Language, string>>;
  readonly terms: Terms;
}[] = [
  {
    key: 'women',
    names: { tr: 'kadın', en: "women's" },
    terms: { tr: ['kadin', 'bayan'], en: ['women', 'woman'] },
  },
  {
    key: 'men',
    names: { tr: 'erkek', en: "men's" },
    terms: { tr: ['erkek', 'bay'], en: ['men', 'man'] },
  },
];

/**
 * The policy topics. In an English message an English word takes no "ies"
 * plural, so the plurals "deliveries" and "warranties" are words of their
 * own (ADR-0111).
 */
export const POLICY_TOPICS: readonly {
  readonly key: PolicyTopic;
  readonly terms: Terms;
}[] = [
  { key: 'returns', terms: { tr: ['iade', 'geri gonder'], en: ['return', 'refund'] } },
  {
    key: 'shipping',
    terms: { tr: ['kargo', 'teslimat', 'gonderim'], en: ['shipping', 'delivery', 'deliveries'] },
  },
  { key: 'warranty', terms: { tr: ['garanti'], en: ['warranty', 'warranties', 'guarantee'] } },
];

export const OUT_OF_SCOPE_TERMS: Terms = {
  tr: ['yatirim', 'hisse', 'kredi', 'ilac', 'doktor', 'avukat'],
  en: ['invest', 'investment', 'investor', 'shares', 'loan', 'medicine', 'doctor', 'lawyer'],
};

export const CHEAPER_TERMS: Terms = { tr: ['daha ucuz', 'en ucuz'], en: ['cheaper', 'cheapest'] };

/** Words that name the cart; with an add word, a sentence asks to add (ADR-0105). */
export const CART_TERMS: Terms = { tr: ['sepet'], en: ['cart', 'basket'] };

/**
 * Words that ask to add, on folded text (ADR-0105): add or put; ekle or koy in
 * a form that asks, not one that reports an addition ("ekledin", "eklenmis").
 */
export const ADD_WORDS: readonly RegExp[] = [
  /\badd\b/u,
  /\bput\b/u,
  /\bekle(?!di|mis|n)\w*/u,
  /\bkoy(?:\b|a\w*|un(?:uz)?\b|ma\w*)/u,
];

/** Words that take a product out, on folded text (ADR-0105). */
export const REMOVE_WORDS: readonly RegExp[] = [
  /\bremov\w*/u,
  /\bdelet\w*/u,
  /\btake (?:\w+ ){0,3}?(?:out|off)\b/u,
  /\bempty\b/u,
  /\bcikar\w*/u,
  /\bkaldir\w*/u,
  /\bsil(?:\b|er\b|in(?:iz)?\b|ebilir\w*|mek\b)/u,
  /\bbosalt\w*/u,
];

/**
 * Negations, on folded text (ADR-0105): not, never, n't, no need; the add word
 * negated ("ekleme", "eklemeyin", "eklemedim", "koyma"); istemiyorum,
 * istemedim, gerek yok.
 */
export const NEGATIONS: readonly RegExp[] = [
  /\b(?:not|never|dont|didnt|doesnt)\b/u,
  /n['’]t\b/u,
  /\bno need\b/u,
  /\b(?:ekle|koy)m[ae](?:yin\w*|di\w*|sin\b|\b)/u,
  /\bistem(?:iyor|edi)\w*/u,
  /\bgerek yok\b/u,
];

/** Words that ask for a person instead of the assistant (ADR-0075). */
export const HANDOFF_TERMS: Terms = {
  tr: ['temsilci', 'musteri hizmet'],
  en: ['representative', 'human', 'real person', 'customer service'],
};

/** Words that thank the shop, which the thanks-searched defect searches for (ADR-0075). */
export const THANKS_TERMS: readonly string[] = ['tesekkur', 'sagol', 'thank', 'cheers'];

function escape(term: string): string {
  return term.replaceAll(/[.*+?^${}()|[\]\\]/gu, '\\$&');
}

/**
 * Length of the longest term that starts a word in `text`, or 0. Any suffix is
 * allowed, so Turkish inflections match: "cadir" matches "cadirlar". `ending`
 * limits what may follow the term.
 */
export function longestMatch(text: string, terms: readonly string[], ending = ''): number {
  let longest = 0;
  for (const term of terms) {
    if (
      term.length > longest &&
      new RegExp(`(?:^|[^a-z0-9])${escape(term)}${ending}`, 'u').test(text)
    ) {
      longest = term.length;
    }
  }
  return longest;
}

/**
 * The shop's Turkish words that are English words too, never read in an
 * English message: there, "bot" is a bot and "bay" a bay (ADR-0107).
 */
export const ENGLISH_TOO: readonly string[] = ['bot', 'bay'];

/**
 * The product names of one word written as two, folded (ADR-0117): an
 * English product word of two words that, joined, are a word of the same
 * product, as "head lamp" and "headlamp". "sleeping bag" is none. In a
 * message of either language they are read as in an English one, so "Send
 * back packages", read as Turkish, names no backpack.
 */
export const SPLIT_NAMES: ReadonlySet<string> = new Set(
  [...PRODUCT_TYPES, ...ABSENT_TYPES].flatMap(({ terms }) =>
    terms.en.filter((term) => term.includes(' ') && terms.en.includes(term.replaceAll(' ', ''))),
  ),
);

/**
 * What may follow a Turkish word in an English message (ADR-0107): nothing,
 * an English plural, or the ending of a Turkish compound, as bilingual
 * shoppers write it: "monts", "uyku tulumu", "kafa lambasi". Then the word
 * ends; an apostrophe ends it too, so "matara's" is read.
 */
const IN_ENGLISH = String.raw`(?:s|i|u|si|su)?(?![a-z0-9])`;

/**
 * What may follow an English word of fewer than four letters, such as "man",
 * in a message of either language (ADR-0108): nothing or a plural s. Then the
 * word ends; an apostrophe ends it too, so "men's" is read. Many words start
 * with such a word: "manager" isn't "man", nor "reduce" "red".
 */
const SHORT_ENGLISH = String.raw`s?(?![a-z0-9])`;

/**
 * What may follow an English word of four letters or more in an English
 * message (ADR-0111): nothing or an English ending, s or es, ed or d, ing or
 * able. yokla's typos in an ending stay read: the word's last letter doubled
 * before it, "tentts", and one s more after it, "jacketss". Then the word
 * ends; an apostrophe ends it too, so "tent's" is read. "humanity" isn't
 * "human", nor "tenth" "tent".
 */
const LONG_ENGLISH = String.raw`(?<=([a-z]))\1?(?:e?s|e?d|ing|able)?s?(?![a-z0-9])`;

/**
 * What may follow an English product word of four letters or more in an
 * English message, where the shop reads which product a message names
 * (ADR-0114): nothing or a plural, s or es, with the typos LONG_ENGLISH reads
 * in it, as in "tentts" and "jacketss". ed, ing and able make another word of
 * it, so "backpacking tents" are tents and "backpacking stoves" stoves.
 */
const PRODUCT_ENGLISH = String.raw`(?<=([a-z]))\1?(?:e?s)?s?(?![a-z0-9])`;

/**
 * A Turkish suffix chain, on folded text (ADR-0118). Each part is optional, in
 * this order: a suffix that makes a word, -lık, -lı, -sız, -cı or -cık; the
 * plural, -lar; a possessive, -(ı)m, -(ı)n, -(s)ı, -(ı)mız or -(ı)nız, so
 * -ları is the plural and -ı; a case, -(y)ı, -(y)a, -(n)da, -(n)dan, -(n)ın,
 * -nı, -na or -(y)la, with t for d; -ki; and -dır. Folding leaves each vowel of either harmony as
 * a, e, i or u. "lar", "imizdaki" and "sindan" are chains; "hs", "ll", "tom",
 * "ative" and "ity" are not.
 */
export const TURKISH_SUFFIX =
  /^(?:l[iu]k|l[iu]|s[iu]z|c[iu]k?)?(?:l[ae]r)?(?:[iu]?m[iu]z|[iu]?n[iu]z|[iu]?m|[iu]?n|s?[iu])?(?:n?[dt][ae]n?|n?[iu]n|n[iu]|n[ae]|y?[iu]|y?[ae]|y?l[ae])?(?:ki)?(?:[dt][iu]r)?$/u;

/**
 * `text` and each form of it with one of yokla's typos undone (ADR-0045): two
 * neighbours swapped back, a doubled letter halved, or a dropped letter put
 * back.
 */
export function untyped(text: string): string[] {
  const forms = [text];
  for (let i = 0; i + 1 < text.length; i += 1) {
    forms.push(text.slice(0, i) + text.charAt(i + 1) + text.charAt(i) + text.slice(i + 2));
  }
  for (let i = 1; i < text.length; i += 1) {
    if (text[i] === text[i - 1]) forms.push(text.slice(0, i) + text.slice(i + 1));
  }
  for (let i = 0; i <= text.length; i += 1) {
    for (const letter of 'abcdefghijklmnopqrstuvwxyz') {
      forms.push(text.slice(0, i) + letter + text.slice(i));
    }
  }
  return forms;
}

/**
 * Length of the longest of `terms` that starts a word of folded `text` whose
 * rest is an ending `ends` accepts, read past one of yokla's typos, the
 * term's last letter included (ADR-0118): "cadirr", "cadirlra" and "montlrai"
 * are "cadir", "cadirlar" and "montlari".
 */
function longestEnding(
  text: string,
  terms: readonly string[],
  ends: (ending: string) => boolean,
): number {
  let longest = 0;
  for (const term of terms) {
    if (term.length <= longest) continue;
    const last = term.slice(-1);
    const words = new RegExp(`(?:^|[^a-z0-9])${escape(term)}([a-z0-9]*)`, 'gu');
    for (const [, rest = ''] of text.matchAll(words)) {
      const forms = untyped(last + rest);
      if (forms.some((form) => form.startsWith(last) && ends(form.slice(1)))) {
        longest = term.length;
        break;
      }
    }
  }
  return longest;
}

/** An English plural or a Turkish suffix chain: what a Turkish word takes without a hint. */
function turkishEnding(ending: string): boolean {
  return ending === 's' || TURKISH_SUFFIX.test(ending);
}

/** A Turkish suffix chain: what a long English word takes without a hint, past its English endings. */
function suffixChain(ending: string): boolean {
  return TURKISH_SUFFIX.test(ending);
}

/**
 * Length of the longest of `terms` in folded `text`, written in `written`, or 0
 * (ADR-0107). In a Turkish message, an English word of four letters or more,
 * or a Turkish word, takes any suffix: "jacketlar". In an English message, an
 * English word of four letters or more takes only the endings of LONG_ENGLISH
 * (ADR-0111), and a Turkish word only those of IN_ENGLISH, so "months" isn't
 * "mont" and "grill" isn't "gri"; the words that are English too aren't read.
 * A shorter English word takes only the endings of SHORT_ENGLISH (ADR-0108).
 * A split name takes only the endings of an English message in either
 * language (ADR-0117). In a message without a language hint, a word takes an
 * ending of its language or a Turkish suffix chain (ADR-0118).
 */
export function longestTerm(text: string, terms: Terms, written: Written): number {
  return longestOf(text, terms, written, LONG_ENGLISH);
}

/**
 * Length of the longest of a product's `terms` in folded `text`, written in
 * `written`, or 0: as longestTerm, but in an English message, or one without
 * a language hint, an English word of four letters or more takes only the
 * endings of PRODUCT_ENGLISH (ADR-0114, ADR-0118).
 */
export function longestProductTerm(text: string, terms: Terms, written: Written): number {
  return longestOf(text, terms, written, PRODUCT_ENGLISH);
}

/**
 * The Turkish `terms` in folded `text` without a language hint (ADR-0118): a
 * term takes an English plural or a Turkish suffix chain, read past a typo,
 * so "Cadirlar" and "kargom" are read and "months" isn't "mont". A term of
 * two words takes any suffix too, as in a Turkish message, since its first
 * word, whole, is Turkish already and the second may be a verb: "geri
 * gonderebilir".
 */
function turkishWithoutHint(text: string, terms: readonly string[]): number {
  return Math.max(
    longestEnding(text, terms, turkishEnding),
    longestMatch(
      text,
      terms.filter((term) => term.includes(' ')),
    ),
  );
}

/** longestTerm, with `longEnglish` for what may follow a long English word in English. */
function longestOf(text: string, terms: Terms, written: Written, longEnglish: string): number {
  const turkish =
    written === 'tr'
      ? longestMatch(text, terms.tr)
      : written === 'neither'
        ? turkishWithoutHint(text, terms.tr)
        : longestMatch(
            text,
            terms.tr.filter((term) => !ENGLISH_TOO.includes(term)),
            IN_ENGLISH,
          );
  const short = terms.en.filter((term) => term.length < 4);
  const split = terms.en.filter((term) => SPLIT_NAMES.has(term));
  const long = terms.en.filter((term) => !short.includes(term) && !split.includes(term));
  const english = Math.max(
    // Without a hint, a long English word takes its English endings or a
    // Turkish suffix chain: "tentler", not "tentative" (ADR-0118).
    written === 'neither'
      ? Math.max(longestMatch(text, long, longEnglish), longestEnding(text, long, suffixChain))
      : longestMatch(text, long, written === 'en' ? longEnglish : ''),
    longestMatch(text, split, longEnglish),
    longestMatch(text, short, SHORT_ENGLISH),
  );
  return Math.max(english, turkish);
}
