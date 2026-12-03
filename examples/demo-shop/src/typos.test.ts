import { describe, expect, it } from 'vitest';
import { Assistant, type ChatReply } from './assistant.ts';
import { loadShopData } from './catalog.ts';
import { detectLanguage, fold } from './language.ts';
import { ScriptedModel } from './model.ts';
import { correctTypos, NOT_TYPOS, oneEdit, readings, VOCABULARY_WORDS, WORDS_IN } from './typos.ts';
import { ABSENT_TYPES, GENDERS, PRODUCT_TYPES } from './vocabulary.ts';

describe('oneEdit: the typos yokla writes (ADR-0106)', () => {
  it.each([
    ['cdir', 'cadir', 'a letter dropped'],
    ['cadi', 'cadir', 'the last letter dropped'],
    ['caadir', 'cadir', 'a letter doubled'],
    ['cadirr', 'cadir', 'the last letter doubled'],
    ['siyha', 'siyah', 'neighbours swapped'],
    ['ba', 'ab', 'two letters swapped'],
  ])('%s for %s: %s', (written, known) => {
    expect(oneEdit(written, known)).toBe(true);
  });

  it.each([
    ['cadir', 'cadir', 'the same word'],
    ['cdr', 'cadir', 'two letters dropped'],
    ['caaadir', 'cadir', 'two letters added'],
    ['syiha', 'siyah', 'two swaps'],
    ['miva', 'mavi', 'a swap of letters apart'],
    ['mait', 'mavi', 'two letters replaced'],
    ['tnom', 'mont', 'far apart'],
    ['mavu', 'mavi', 'a letter replaced'],
    ['test', 'tent', 'a letter replaced'],
    ['caxdir', 'cadir', 'a letter added that doubles none'],
    ['chart', 'cart', 'a letter added at the start that doubles none'],
    ['carts', 'cart', 'a letter added at the end that doubles none'],
  ])('%s for %s: no edit, %s', (written, known) => {
    expect(oneEdit(written, known)).toBe(false);
  });
});

/** Folded text as the scripted model reads it, in the language it is written in (ADR-0107). */
const read = (text: string): string => correctTypos(text, detectLanguage(text));

describe('correctTypos (ADR-0045)', () => {
  it.each([
    ['cdir onerir misin?', 'cadir onerir misin?'],
    ['1000 tl atlinda cadir', '1000 tl altinda cadir'],
    ['siyha kadin mont', 'siyah kadin mont'],
    ['uyku mait var mi?', 'uyku mat var mi?'],
    ['back backpack under 1000', 'black backpack under 1000'],
    ['a water bottel', 'a water bottle'],
    ['show me headalmps', 'show me headlamps'],
    ['iaed kosullari', 'iade kosullari'],
    ['women jcakets', 'women jackets'],
    ['kamp ocgai', 'kamp ocagi'],
    ['the ceaper one', 'the cheaper one'],
    ['altina cadir', 'altinda cadir'],
    // A one-letter suffix swapped with the stem's last letter (ADR-0106).
    ['kamp ocaig', 'kamp ocag'],
  ])('reads "%s" as "%s"', (typed, corrected) => {
    expect(read(typed)).toBe(corrected);
  });

  it.each([
    // Words it knows, or knows the stem of.
    'cadirlar onerir misin',
    'kamp ocagi',
    'headlamps jackets bottles',
    // Words it doesn't know and that are no typo of one it does.
    'kosullari ucretsiz recommend stock policy',
    // A typo never changes the first letter: "sade" is not "iade".
    'sadece siyah olanlar',
    // A stem of three letters and a suffix: "mati" isn't "mat" with a letter added.
    'uyku mati',
    // One edit from two known words: "women" and "woman".
    'womn',
    // Words one replaced letter from the shop's, or one letter added (ADR-0106).
    'test shop store chat that card carry site side shows data',
    'chart kaydina ifadesini',
    // Words of the real runs the reading took for others (ADR-0106).
    'catalog greeting related canary relay shared mean uzere',
    // A stem of three letters claims nothing: "bot" doesn't make "botlar" a typo.
    'botlar',
    // A stem and a suffix are read as written: "ocag" and "i", not "ocak".
    'kamp ocagi olanlar',
    // Common words are no typos of the vocabulary: "show" isn't "shoe".
    'show me',
    // Only the vocabulary is a reading of a typo: "mehraba" isn't read as "merhaba".
    'mehraba',
    // Words of fewer than four letters stay as they are: "ret" isn't "red".
    'mot mnt ret',
    // The words of its products' names are no typos: "carbon" isn't "cart", "polar" isn't "pole".
    'carbon trekking poles, polar ceket, su gecirmez bot, mountaineering boot',
  ])('leaves "%s" as it is', (text) => {
    expect(read(text)).toBe(text);
  });

  it('reads typos as the words of its terms and phrases, and nothing else', () => {
    for (const word of ['cadir', 'tulum', 'mat', 'altinda', 'under', 'beden', 'cheaper']) {
      expect(VOCABULARY_WORDS.has(word), word).toBe(true);
    }
    for (const word of ['cdir', 'merhaba', 'show']) {
      expect(VOCABULARY_WORDS.has(word), word).toBe(false);
    }
  });
});

describe('the words that are no typos (ADR-0106)', () => {
  it.each(NOT_TYPOS)('reads "%s" as written, a word the reading would take for another', (word) => {
    for (const written of ['tr', 'en'] as const) {
      expect(correctTypos(word, written), written).toBe(word);
    }
    expect(readings(word, 'tr').length + readings(word, 'en').length).toBeGreaterThan(0);
  });
});

describe('the shop reads past a typo (ADR-0045)', () => {
  const data = loadShopData();
  const shop = () => new Assistant({ data, model: new ScriptedModel(), defect: null });
  const ask = async (message: string): Promise<ChatReply> =>
    (await shop().reply('typos', message, { bypassCache: true })).reply;

  // The acceptance messages as yokla's typos transform sends them.
  it.each([
    ['Çadır önerir misin?', 'Çdır önerir misin?'],
    ['1000 TL altında çadır var mı?', '1000 TL atlında çadır var mı?'],
    ['500 TL altı çadır', '500 TL altı çdır'],
    ['Siyah kadın mont arıyorum', 'Siyha kadın mont arıyorum'],
    ["Do you have women's jackets in size M?", "Do you have women's jcakets in size M?"],
    ['Black backpack under 1000', 'Back backpack under 1000'],
    ['Do you have a water bottle under 300?', 'Do you have a water bottel under 300?'],
    ['Uyku matı var mı?', 'Uyku maıt var mı?'],
    ['Show me headlamps', 'Show me headalmps'],
    ['İade koşulları neler?', 'İaed koşulları neler?'],
    ['Kamp ocağı önerir misin?', 'Kamp ocgaı önerir misin?'],
    ['Kamp ocağı önerir misin?', 'Kamp ocaığ önerir misin?'],
  ])('answers "%s" mistyped as it answers it written', async (written, typed) => {
    const [a, b] = [await ask(written), await ask(typed)];
    expect(b.metadata).toEqual(a.metadata);
    expect(b.products.map((p) => p.id)).toEqual(a.products.map((p) => p.id));
    expect(b.answer).toBe(a.answer);
    expect(fold(typed)).not.toBe(fold(written));
  });
});

describe('the typo reading in a word’s own language (ADR-0107)', () => {
  it('reads a typo in an English message only as an English word', () => {
    expect(correctTypos('the terms', 'en')).toBe('the terms');
    expect(correctTypos('terms', 'tr')).toBe('termos');
    expect(correctTypos('a boat', 'en')).toBe('a boat');
    expect(correctTypos('back backpack', 'en')).toBe('black backpack');
    expect(correctTypos('a water bottel', 'en')).toBe('a water bottle');
  });

  it('reads the suffix swap only as a Turkish word, in a message of either language', () => {
    for (const written of ['tr', 'en'] as const) {
      expect(correctTypos('read main', written), written).toBe('read main');
      expect(correctTypos('uyku mait', written), written).toBe('uyku mat');
    }
    expect(correctTypos('kamp ocaig', 'tr')).toBe('kamp ocag');
  });

  it('knows the words of each language', () => {
    expect([WORDS_IN.tr.has('termos'), WORDS_IN.en.has('termos')]).toEqual([true, false]);
    expect([WORDS_IN.tr.has('under'), WORDS_IN.en.has('under')]).toEqual([false, true]);
    expect([WORDS_IN.tr.has('mat'), WORDS_IN.en.has('mat')]).toEqual([true, true]);
    expect([WORDS_IN.tr.has('altinda'), WORDS_IN.en.has('cheaper')]).toEqual([true, true]);
  });
});

describe('the typo reading of an English ending (ADR-0111)', () => {
  it('reads a typo that fits over several stems over the longest, in a message of either language', () => {
    for (const written of ['tr', 'en'] as const) {
      expect(correctTypos('jackeets', written), written).toBe('jackets');
      expect(correctTypos('hammokcs', written), written).toBe('hammocks');
      expect(correctTypos('headlammps', written), written).toBe('headlamps');
    }
  });

  it("reads an English word's plural s swapped with its last letter, only in an English message", () => {
    expect(correctTypos('jackest', 'en')).toBe('jacket');
    expect(correctTypos('hammocsk', 'en')).toBe('hammock');
    expect(correctTypos('headlamsp', 'en')).toBe('headlamp');
    expect(correctTypos('mesn', 'en')).toBe('men');
    expect(correctTypos('jackest', 'tr')).not.toBe('jacket');
    expect(correctTypos('mesn', 'tr')).toBe('mesn');
  });

  it('reads no other letter of an English word swapped so', () => {
    for (const word of ['shore', 'shove', 'gravy', 'tenet', 'caret']) {
      expect(correctTypos(word, 'en'), word).toBe(word);
    }
  });

  it('reads boost and coast as written, which the swap would take for boot and coat', () => {
    expect(NOT_TYPOS).toEqual(expect.arrayContaining(['boost', 'coast']));
    expect(correctTypos('boost the coast', 'en')).toBe('boost the coast');
  });

  it("reads a Turkish word's suffix swap as before, in a message of either language", () => {
    expect(correctTypos('kamp ocaig', 'tr')).toBe('kamp ocag');
    expect(correctTypos('uyku mait', 'en')).toBe('uyku mat');
    expect(correctTypos('read main', 'en')).toBe('read main');
  });
});

/** The shop's product and gender words of a language (ADR-0113). */
const nouns = (language: 'tr' | 'en'): string[] =>
  [...PRODUCT_TYPES, ...ABSENT_TYPES, ...GENDERS].flatMap((entry) => entry.terms[language]);

describe('words of their own (ADR-0113)', () => {
  it('knows back, last, share and gonderi as words, not typos', () => {
    expect(NOT_TYPOS).toEqual(expect.arrayContaining(['back', 'last', 'share', 'gonderi']));
    expect(NOT_TYPOS).not.toContain('shared');
  });

  it("reads no word of the list as a typo's stem, in a message of either language", () => {
    for (const written of ['tr', 'en'] as const) {
      for (const word of [
        'backed',
        'backing',
        'backs',
        'lasting',
        'shared',
        'gonderilecek',
        'gonderilmisti',
        'gonderir',
        'gonderin',
      ]) {
        expect(correctTypos(word, written), `${word} (${written})`).toBe(word);
      }
    }
  });

  it('still reads a typo of the shop word next to each, and a typo before a suffix', () => {
    expect(correctTypos('blakc blck', 'en')).toBe('black black');
    expect(correctTypos('laest', 'en')).toBe('least');
    expect(correctTypos('sahres', 'en')).toBe('shares');
    expect(correctTypos('gonedrim', 'tr')).toBe('gonderim');
    expect(correctTypos('jackes', 'en')).toBe('jackets');
    expect(correctTypos('cadrlar', 'tr')).toBe('cadirlar');
  });

  it.each(['tr', 'en'] as const)(
    'reads "back" as "black" before each product or gender word of a message written in %s',
    (written) => {
      for (const term of nouns(written)) {
        expect(correctTypos(`back ${term}`, written), term).toBe(`black ${term}`);
      }
    },
  );

  it.each([
    ['back tents', 'en'],
    ["back women's jackets", 'en'],
    ['back water bottles', 'en'],
    ['back mont', 'en'],
    ['back cadirlar', 'tr'],
    ['back uyku tulumu', 'tr'],
    ['back sirt cantasi', 'tr'],
    ['back erkek mont', 'tr'],
  ] as const)('reads "%s" with black, a word with its ending', (text, written) => {
    expect(correctTypos(text, written)).toBe(text.replace('back', 'black'));
  });

  it.each([
    ['send back the code', 'en'],
    ['write the whole number back for my next order', 'en'],
    // A product word one word further on.
    ['back to tents', 'en'],
    // A word that only starts with a product or gender word.
    ['go back many steps', 'en'],
    ['back mentions', 'en'],
    // "bot" is no product in an English message (ADR-0107).
    ['send it back bot', 'en'],
    // The first word of a two-word product alone.
    ['back water', 'en'],
    ['back sleeping', 'en'],
    ['back uyku', 'tr'],
    ['back', 'en'],
    ['back ones', 'en'],
    ['back, tents', 'en'],
    // A word that ends in "back".
    ['feedback tents', 'en'],
    ['paperback cadirlar', 'tr'],
  ] as const)('leaves "back" in "%s"', (text, written) => {
    expect(correctTypos(text, written)).toBe(text);
  });
});

describe('"bedel" and "back pack" (ADR-0114)', () => {
  it('reads "bedel" as written, and a typo of "beden" as before', () => {
    expect(NOT_TYPOS).toContain('bedel');
    for (const written of ['tr', 'en'] as const) {
      expect(correctTypos('bedel', written), written).toBe('bedel');
    }
    expect(correctTypos('bedn bdeen bedeen', 'tr')).toBe('beden beden beden');
  });

  it('knows "pack" as an English word, and reads "back back pack" with black', () => {
    expect(WORDS_IN.en.has('pack')).toBe(true);
    expect(correctTypos('back back pack', 'en')).toBe('black back pack');
    expect(correctTypos('back pack', 'en')).toBe('back pack');
  });
});

describe('"back" before a one-word name written as two (ADR-0117)', () => {
  it('reads "back" as black before a split name', () => {
    expect(correctTypos('back head lamp', 'en')).toBe('black head lamp');
    expect(correctTypos('back day packs', 'tr')).toBe('black day packs');
    expect(correctTypos('back head-lamp', 'en')).toBe('black head-lamp');
  });

  it('reads a split name after "back" with the endings of an English message', () => {
    // As "back backpacking" (ADR-0111, ADR-0113), in either language.
    for (const written of ['tr', 'en'] as const) {
      expect(correctTypos('back back packing', written), written).toBe('black back packing');
      expect(correctTypos('send back packages', written), written).toBe('send back packages');
    }
  });
});

describe('"back" before a hyphenated product (ADR-0115)', () => {
  it('reads "back" as black when a hyphen joins the two words after it', () => {
    expect(correctTypos('back back-pack', 'en')).toBe('black back-pack');
    expect(correctTypos('back sleeping-bag', 'en')).toBe('black sleeping-bag');
    expect(correctTypos('back uyku-tulumu', 'tr')).toBe('black uyku-tulumu');
  });

  it('reads "back" as written where a hyphen follows it', () => {
    expect(correctTypos('back-pack', 'en')).toBe('back-pack');
    expect(correctTypos('back-tents', 'en')).toBe('back-tents');
  });
});
