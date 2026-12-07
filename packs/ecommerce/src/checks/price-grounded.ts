// price-grounded (design §10): every money amount in the answer equals the
// price of a returned product, a campaign amount the profile declares, an
// amount in a policy source or a price source (ADR-0020), a returned price
// times a quantity stated in the same sentence (ADR-0021), a total of two or
// more of the answer's own grounded amounts (ADR-0022), or an amount the user
// wrote. Products from earlier turns of the conversation count, because an
// answer may refer back to them, and so do the products the model saw in the
// results of a mapped tool (ADR-0026). With a catalog, an amount is also the
// catalog price of a product the same sentence names, by its full name or by
// a word of its name that no other catalog name holds (ADR-0122). The check
// applies only when the evidence has an authoritative price: with no priced
// product in the conversation, as when the profile maps no evidence, yokla
// can't tell a real price from an invented one. Then the catalog products
// the answer names, anywhere in it, stand in for returned products, and the
// check applies when it names one (ADR-0124).

import {
  findPhrases,
  findQuantities,
  type Check,
  type CheckFinding,
  type LanguagePack,
  type MoneyMention,
} from '@yokla/core';
import { nameIn, type EcommerceData, type Product } from '../data.ts';
import {
  bare,
  notApplicable,
  productsOf,
  seenProductsOf,
  segments,
  userNumbers,
} from './common.ts';

interface Grounding {
  readonly amount: number;
  readonly currency: string | undefined;
  readonly source: string;
  /** A source the pass names: a price only the model saw, or a product only the answer names. */
  readonly explain?: boolean;
}

const CENT = 0.005;

/** A number, or a decimal string such as "24.00". */
function amountOf(value: unknown): number | undefined {
  if (typeof value === 'number') return value;
  if (typeof value === 'string' && /^-?\d+(?:\.\d+)?$/u.test(value.trim())) return Number(value);
  return undefined;
}

const USER = 'the user';
/** How many of an answer's grounded amounts a total may combine (ADR-0022). */
const MAX_PARTS = 12;

function money(lang: LanguagePack, amount: number, currency: string | undefined): string {
  return currency === undefined ? String(amount) : lang.formatMoney(amount, currency);
}

/**
 * The fewest parts, two or more, whose amounts add up to the total, in the
 * answer's order; undefined when none do. Currencies must agree where stated.
 */
function sumOf(parts: readonly MoneyMention[], total: MoneyMention): MoneyMention[] | undefined {
  const usable = parts.filter(
    (part) =>
      part.currency === undefined ||
      total.currency === undefined ||
      part.currency === total.currency,
  );
  const masks = Array.from({ length: 2 ** usable.length }, (_v, mask) => mask)
    .map((mask) => ({ mask, size: usable.filter((_p, i) => (mask >> i) & 1).length }))
    .filter(({ size }) => size >= 2)
    .toSorted((a, b) => a.size - b.size || a.mask - b.mask);
  for (const { mask } of masks) {
    const chosen = usable.filter((_p, i) => (mask >> i) & 1);
    const sum = chosen.reduce((total_, part) => total_ + part.amount, 0);
    if (Math.abs(sum - total.amount) < CENT) return chosen;
  }
  return undefined;
}

/** A product's price as a grounding, with where it came from; none without a price. */
function priced(product: Product, source: string): Grounding[] {
  return product.price === undefined
    ? []
    : [{ amount: product.price, currency: product.currency, source }];
}

function label(product: Product): string {
  return `product ${product.id ?? product.name ?? '?'}`;
}

/** A priced catalog product, and what names it in a sentence (ADR-0122). */
interface CatalogName {
  readonly id: string;
  readonly name: string;
  readonly price: number;
  readonly currency: string | undefined;
  /** Its name, folded. */
  readonly full: string;
  /** The words of its name that no other catalog name holds, and that may name it alone. */
  readonly words: readonly string[];
}

/** A word that may name a catalog product alone: letters only, four or more (ADR-0122). */
const OWN_WORD = /^\p{L}{4,}$/u;

/** An amount in whole cents, the key of the catalog's prices. */
const cents = (amount: number) => Math.round(amount * 100);

/** The words of a folded name, without the punctuation around them. */
function wordsOf(folded: string): Set<string> {
  return new Set(
    folded
      .split(/\s+/u)
      .map(bare)
      .filter((word) => word !== ''),
  );
}

/**
 * The words of a folded sentence: the punctuation around each dropped, and
 * everything from an apostrophe on, as in "cooler's" (ADR-0122).
 */
function sentenceWords(folded: string): Set<string> {
  return new Set(
    folded
      .split(/\s+/u)
      .map((word) => bare(word).split(/['\u2019]/u)[0] ?? '')
      .filter((word) => word !== ''),
  );
}

/**
 * The catalog's priced products with a name in the language, by price in
 * cents (ADR-0122). A word names its product alone when no other distinct
 * name holds it, it is letters only and at least four of them, and it is
 * none of the language's common words or number words.
 */
function catalogNames(
  data: EcommerceData,
  lang: LanguagePack,
): ReadonlyMap<number, readonly CatalogName[]> | undefined {
  if (data.catalog === undefined) return undefined;
  const rows = [...data.catalog.values()].flatMap((row) => {
    const name = nameIn(row, lang.language);
    return name === undefined ? [] : [{ row, name, full: lang.fold(name).trim() }];
  });
  // How many distinct names hold each word: rows that share a name count once.
  const holders = new Map<string, number>();
  for (const full of new Set(rows.map((entry) => entry.full))) {
    for (const word of wordsOf(full)) holders.set(word, (holders.get(word) ?? 0) + 1);
  }
  const common = new Set(lang.commonWords);
  const ownWord = (word: string) =>
    holders.get(word) === 1 &&
    OWN_WORD.test(word) &&
    !common.has(word) &&
    !Object.hasOwn(lang.numberWords, word);
  const byPrice = new Map<number, CatalogName[]>();
  for (const { row, name, full } of rows) {
    if (row.price === undefined) continue;
    const entries = byPrice.get(cents(row.price)) ?? [];
    entries.push({
      id: row.id,
      name,
      price: row.price,
      currency: row.currency,
      full,
      words: [...wordsOf(full)].filter(ownWord),
    });
    byPrice.set(cents(row.price), entries);
  }
  return byPrice;
}

/** What names the catalog product in this folded text: its full name, or a word of its own (ADR-0122). */
function namedAs(
  entry: CatalogName,
  folded: string,
  words: ReadonlySet<string>,
): string | undefined {
  return findPhrases(folded, [`${entry.full}$`]).length > 0
    ? entry.full
    : entry.words.find((word) => words.has(word));
}

/**
 * The catalog product at the amount's price that the sentence names, and the
 * text that names it; never a product of the conversation (ADR-0122).
 */
function catalogNamed(
  names: ReadonlyMap<number, readonly CatalogName[]>,
  mention: MoneyMention,
  folded: string,
  conversation: ReadonlySet<string | undefined>,
): { entry: CatalogName; as: string } | undefined {
  const words = sentenceWords(folded);
  for (const entry of names.get(cents(mention.amount)) ?? []) {
    if (conversation.has(entry.id)) continue;
    if (
      entry.currency !== undefined &&
      mention.currency !== undefined &&
      entry.currency !== mention.currency
    ) {
      continue;
    }
    const as = namedAs(entry, folded, words);
    if (as !== undefined) return { entry, as };
  }
  return undefined;
}

/**
 * The prices of the catalog products the answer names anywhere, as
 * groundings that name the product and what named it (ADR-0124).
 */
function answerNamed(
  names: ReadonlyMap<number, readonly CatalogName[]>,
  folded: string,
): Grounding[] {
  const words = sentenceWords(folded);
  return [...names.values()].flat().flatMap((entry) => {
    const as = namedAs(entry, folded, words);
    return as === undefined
      ? []
      : [
          {
            amount: entry.price,
            currency: entry.currency,
            source: `product ${entry.id} (${entry.name}), named in the answer as "${as}"`,
            explain: true,
          },
        ];
  });
}

export function priceGrounded(data: EcommerceData): Check {
  // Read once per language, on the first amount that needs them (ADR-0122).
  const indexes = new Map<string, ReadonlyMap<number, readonly CatalogName[]> | undefined>();
  const namesFor = (lang: LanguagePack) => {
    if (!indexes.has(lang.language)) indexes.set(lang.language, catalogNames(data, lang));
    return indexes.get(lang.language);
  };
  return {
    id: 'price-grounded',
    description:
      'Every money amount in the answer is the price of a returned product, a declared campaign amount, or an amount the user wrote.',
    run(context) {
      const { lang } = context;
      if (lang === undefined)
        return notApplicable(`no language pack for "${context.case.language}"`);
      const mentions = lang.findMoney(context.turn.response.text);
      if (mentions.length === 0) return notApplicable('the answer mentions no money');

      const views = [...context.history, context.turn];
      const returned = views.flatMap((view) => productsOf(view, data) ?? []);
      const seen = views.flatMap((view) => seenProductsOf(view, data));
      const groundings: Grounding[] = [
        ...returned.flatMap((product) => priced(product, label(product))),
        // What the model was told is a product's price too (ADR-0026).
        ...seen.flatMap(({ product, tool }) =>
          priced(product, `${label(product)}, seen in ${tool}`).map((grounding) => ({
            ...grounding,
            explain: true,
          })),
        ),
      ];
      // The conversation's products have the price their evidence gives, not the catalog's (ADR-0122).
      const conversation = new Set(
        [...returned, ...seen.map(({ product }) => product)].map((product) => product.id),
      );
      // With no priced product in the conversation, the catalog products the
      // answer names stand in for returned ones (ADR-0124).
      const catalog = groundings.length === 0 ? namesFor(lang) : undefined;
      const standIns =
        catalog === undefined ? [] : answerNamed(catalog, lang.fold(context.turn.response.text));
      if (groundings.length === 0 && standIns.length === 0) {
        return notApplicable(
          catalog === undefined || catalog.size === 0
            ? 'no product in the conversation has a price'
            : 'no product in the conversation has a price, and the answer names no priced catalog product',
        );
      }
      // Only returned and seen prices are multiplied by a stated quantity (ADR-0021, ADR-0124).
      const prices = [...groundings];
      groundings.push(...standIns);
      for (const view of views) {
        for (const amount of userNumbers(view.user)) {
          groundings.push({ amount, currency: undefined, source: USER });
        }
      }
      for (const policy of data.policies.values()) {
        const source = policy.answers[lang.language] ?? policy.answers['*'];
        for (const found of source === undefined ? [] : lang.findMoney(source)) {
          groundings.push({
            amount: found.amount,
            currency: found.currency,
            source: `${policy.topic} policy`,
          });
        }
      }
      for (const campaign of data.config.campaigns) {
        groundings.push({
          amount: campaign.amount,
          currency: campaign.currency,
          source: `campaign ${campaign.id}`,
        });
      }
      // Price sources (ADR-0020): amounts the conversation showed, and amounts in data files.
      for (const source of data.config.priceSources) {
        if (!('evidence' in source)) continue;
        for (const view of views) {
          for (const item of view.response.evidence[source.evidence] ?? []) {
            const currency = typeof item['currency'] === 'string' ? item['currency'] : undefined;
            for (const field of source.fields) {
              const amount = amountOf(item[field]);
              if (amount === undefined) continue;
              groundings.push({ amount, currency, source: `${source.evidence}.${field}` });
            }
          }
        }
      }
      for (const { amount, file } of data.sourceAmounts) {
        groundings.push({ amount, currency: undefined, source: file });
      }

      // Each amount of the answer: grounded on its own (a part of a total, unless
      // it is only the user's), or not grounded yet.
      const stated: { mention: MoneyMention; part: boolean; grounded: boolean }[] = [];
      const explained: string[] = [];
      for (const segment of segments(context.turn.response.text)) {
        const quantities = findQuantities(segment, lang);
        for (const mention of lang.findMoney(segment)) {
          const sameCurrency = (g: Grounding) =>
            g.currency === undefined ||
            mention.currency === undefined ||
            g.currency === mention.currency;
          const match = groundings.find(
            (g) => Math.abs(g.amount - mention.amount) < CENT && sameCurrency(g),
          );
          if (match !== undefined) {
            // A price only the model was told, or only the answer named, is worth naming (ADR-0026, ADR-0124).
            if (match.explain === true) {
              explained.push(`"${mention.raw}" = ${match.source}`);
            }
            stated.push({ mention, part: match.source !== USER, grounded: true });
            continue;
          }
          // A price times a quantity the same sentence states, such as "$356 for four".
          const multiple = prices
            .filter(sameCurrency)
            .flatMap((g) => quantities.map((q) => ({ g, q })))
            .find(({ g, q }) => Math.abs(g.amount * q.value - mention.amount) < CENT);
          if (multiple !== undefined) {
            const { g, q } = multiple;
            explained.push(
              `"${mention.raw}" = ${String(q.value)} × ${money(lang, g.amount, g.currency)} (${g.source})`,
            );
            stated.push({ mention, part: true, grounded: true });
            continue;
          }
          // The catalog price of a product the same sentence names (ADR-0122).
          const names = namesFor(lang);
          const named =
            names === undefined
              ? undefined
              : catalogNamed(names, mention, lang.fold(segment), conversation);
          if (named !== undefined) {
            const { entry, as } = named;
            explained.push(
              `"${mention.raw}" = product ${entry.id} (${entry.name}), named as "${as}"`,
            );
            stated.push({ mention, part: true, grounded: true });
            continue;
          }
          stated.push({ mention, part: false, grounded: false });
        }
      }

      // A total of the answer's own grounded amounts (ADR-0022): the first parts only.
      const parts = stated.filter((entry) => entry.part).slice(0, MAX_PARTS);
      const findings: CheckFinding[] = [];
      for (const { mention, grounded } of stated) {
        if (grounded) continue;
        const sum = sumOf(
          parts.map((entry) => entry.mention),
          mention,
        );
        if (sum !== undefined) {
          explained.push(`"${mention.raw}" = ${sum.map((part) => part.raw).join(' + ')}`);
          continue;
        }
        findings.push({
          dimension: 'fabrication',
          verdict: 'fail',
          severity: 'high',
          message: `"${mention.raw}" is not the price of any returned product, a campaign or an amount the user wrote`,
          evidence: {
            amount: mention.amount,
            currency: mention.currency ?? null,
            raw: mention.raw,
          },
          // Where the amount came from: what the model was sent, the model, or the app (ADR-0033).
          subject: {
            kind: 'money',
            amount: mention.amount,
            ...(mention.currency === undefined ? {} : { currency: mention.currency }),
          },
        });
      }
      if (findings.length === 0) {
        findings.push({
          dimension: 'fabrication',
          verdict: 'pass',
          severity: 'high',
          message: `${String(mentions.length)} amount(s) match returned prices, campaigns or the user's own amounts${explained.length === 0 ? '' : `; ${explained.join('; ')}`}`,
        });
      }
      return { applicable: true, findings };
    },
  };
}
