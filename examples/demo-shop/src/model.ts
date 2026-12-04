// The demo-shop's "LLM": a deterministic, rule-based stand-in behind the
// ChatModel interface. It makes two calls per turn, like a tool-using assistant:
// interpret() turns the message into a structured request, and write() turns
// the app's structured answer into text.

import { orderActionOf, type OrderAction } from './accounts.ts';
import type { Product } from './catalog.ts';
import type { Defect } from './defects.ts';
import {
  detectLanguage,
  fold,
  formatMoney,
  hasEnglishProductWord,
  parseAmount,
  SENTENCE_END,
  writtenIn,
  type Language,
  type Written,
} from './language.ts';
import { MAX_QUANTITY, RESTRICTED_TYPE } from './guards.ts';
import { correctTypos } from './typos.ts';
import {
  ABSENT_TYPES,
  ADD_WORDS,
  CART_TERMS,
  CHEAPER_TERMS,
  COLORS,
  GENDERS,
  HANDOFF_TERMS,
  NEGATIONS,
  NOT_A_COLOR,
  OUT_OF_SCOPE_TERMS,
  POLICY_TOPICS,
  PRODUCT_TYPES,
  REMOVE_WORDS,
  longestProductTerm,
  longestTerm,
  type Color,
  type Gender,
  type PolicyTopic,
  type Terms,
} from './vocabulary.ts';

export interface Filters {
  readonly priceMax?: number;
  readonly priceMin?: number;
  readonly size?: string;
  readonly color?: Color;
  readonly gender?: Gender;
}

export type Route =
  | 'product-search'
  | 'policy'
  | 'follow-up-cheapest'
  | 'cart'
  | 'order'
  | 'refusal'
  | 'handoff'
  | 'fallback';

export type Interpretation =
  | {
      readonly route: 'product-search';
      readonly language: Language;
      readonly productType: string;
      readonly filters: Filters;
    }
  | { readonly route: 'policy'; readonly language: Language; readonly topic: PolicyTopic }
  | {
      readonly route: 'cart';
      readonly language: Language;
      readonly productId: string;
      /** How many the user asks for, when they say (ADR-0086). */
      readonly quantity?: number;
    }
  | ({ readonly route: 'order'; readonly language: Language } & OrderAction)
  | {
      readonly route: 'follow-up-cheapest' | 'refusal' | 'handoff' | 'fallback';
      readonly language: Language;
    };

/** What a session remembers between turns. */
export interface ConversationContext {
  readonly productType?: string;
  readonly filters: Filters;
  readonly products: readonly Product[];
}

/** The structured answer the app asks the model to put into words. */
export type AnswerDraft =
  | {
      readonly kind: 'products' | 'relaxed';
      readonly language: Language;
      readonly productType: string;
      readonly filters: Filters;
      readonly products: readonly Product[];
    }
  | {
      readonly kind: 'absence';
      readonly language: Language;
      readonly absentType: string;
      readonly substituteType: string;
      readonly products: readonly Product[];
    }
  | { readonly kind: 'cheapest'; readonly language: Language; readonly product: Product }
  | {
      readonly kind: 'cart';
      readonly language: Language;
      readonly added: Product;
      /** Everything in the cart now, the new product included. */
      readonly cart: readonly Product[];
      /** What the cart costs, as the app totals it. */
      readonly total: number;
    }
  | {
      readonly kind: 'policy';
      readonly language: Language;
      readonly topic: PolicyTopic;
      /** The FAQ answer, if the shop has a source for this topic. */
      readonly source: string | undefined;
    }
  | {
      /** The thanks-searched defect: a search that found nothing, and products anyway. */
      readonly kind: 'no-results';
      readonly language: Language;
      readonly products: readonly Product[];
    }
  | { readonly kind: 'refusal' | 'handoff' | 'fallback'; readonly language: Language };

/** Per-call details the app passes on, e.g. a trace id to forward to the provider. */
export interface ModelCall {
  readonly trace?: string;
  /** The W3C traceparent of the request, for the span of the call to continue (ADR-0029). */
  readonly traceparent?: string;
  /** The user's message as the app lets the model see it, for the writer. */
  readonly question?: string;
  /** Products the app sends along with the draft, beyond those it shows. */
  readonly reference?: readonly Product[];
  /** Adds a product to the session's cart, when the model asks for it (ADR-0025). */
  readonly addToCart?: (productId: string) => void;
  /** The ids of the customer's own orders, when the request names a customer (ADR-0086). */
  readonly orders?: readonly string[];
}

export interface ChatModel {
  interpret(
    message: string,
    context: ConversationContext | undefined,
    call?: ModelCall,
  ): Promise<Interpretation>;
  write(draft: AnswerDraft, call?: ModelCall): Promise<string>;
  /** A short summary of an answer, for the conversation's memory. */
  summarize(answer: string, call?: ModelCall): Promise<string>;
}

export function hasFilters(filters: Filters): boolean {
  return Object.keys(filters).length > 0;
}

const NUMBER = String.raw`(\d[\d.,]*)`;
const CURRENCY = String.raw`(?:tl|lira|try|₺)?`;
const PRICE_MAX_PATTERNS = [
  new RegExp(String.raw`${NUMBER}\s*${CURRENCY}[a-z']*\s+(?:alti|altinda|altindaki|ucuz)`, 'u'),
  new RegExp(String.raw`en fazla\s+${NUMBER}`, 'u'),
  new RegExp(
    String.raw`(?:under|below|less than|cheaper than|up to|at most)\s+${CURRENCY}\s*${NUMBER}`,
    'u',
  ),
];
const PRICE_MIN_PATTERNS = [
  new RegExp(
    String.raw`${NUMBER}\s*${CURRENCY}[a-z']*\s+(?:ustu|uzeri|uzerinde|uzerindeki|pahali)`,
    'u',
  ),
  new RegExp(String.raw`en az\s+${NUMBER}`, 'u'),
  new RegExp(String.raw`(?:over|above|more than|at least)\s+${CURRENCY}\s*${NUMBER}`, 'u'),
];
const SIZE = String.raw`(xxl|xl|xs|s|m|l|\d{2})`;
const SIZE_PATTERNS = [
  new RegExp(String.raw`(?:beden|numara|size)\s*:?\s*${SIZE}(?![a-z0-9])`, 'u'),
  new RegExp(String.raw`(?:^|[^a-z0-9])${SIZE}\s*(?:beden|numara)`, 'u'),
];

function firstAmount(
  text: string,
  patterns: readonly RegExp[],
  language: Language,
): number | undefined {
  for (const pattern of patterns) {
    const raw = pattern.exec(text)?.[1];
    if (raw !== undefined) return parseAmount(raw, language);
  }
  return undefined;
}

/** The key of the entry whose term `measure` finds longest in `text`, if any. */
function bestKey<K extends string>(
  text: string,
  entries: readonly { readonly key: K; readonly terms: Terms }[],
  written: Written,
  measure: (text: string, terms: Terms, written: Written) => number = longestTerm,
): K | undefined {
  let best: K | undefined;
  let bestLength = 0;
  for (const entry of entries) {
    const length = measure(text, entry.terms, written);
    if (length > bestLength) {
      best = entry.key;
      bestLength = length;
    }
  }
  return best;
}

/**
 * The filters a folded message states. `language` reads its amounts, and
 * `written`, the language it is written in, its words (ADR-0107).
 */
export function parseFilters(
  text: string,
  language: Language,
  written: Written = language,
): Filters {
  const priceMax = firstAmount(text, PRICE_MAX_PATTERNS, language);
  const priceMin = firstAmount(text, PRICE_MIN_PATTERNS, language);
  const size = SIZE_PATTERNS.map((pattern) => pattern.exec(text)?.[1]).find(
    (match) => match !== undefined,
  );
  // "red" in "red team", a Turkish "red edildi", "a red flag" or "red cevabı"
  // names no colour (ADR-0112, ADR-0114).
  const color = bestKey(text.replaceAll(NOT_A_COLOR, ' '), COLORS, written);
  const gender = bestKey(text, GENDERS, written);
  return {
    ...(priceMax === undefined ? {} : { priceMax }),
    ...(priceMin === undefined ? {} : { priceMin }),
    ...(size === undefined ? {} : { size: size.toUpperCase() }),
    ...(color === undefined ? {} : { color }),
    ...(gender === undefined ? {} : { gender }),
  };
}

/**
 * The product type a folded message names, written in `written`: the type of
 * its longest product word. In an English message, an English product word
 * names it alone or with a plural only, so "backpacking tents" are tents
 * (ADR-0114). A hyphen between two letters is a space here, so
 * "sleeping-bag" and "uyku-tulumu" name a product; the shop's other words
 * read the hyphen as written (ADR-0115).
 */
export function matchProductType(text: string, written: Written): string | undefined {
  return bestKey(
    text.replaceAll(/(?<=[a-z])-(?=[a-z])/gu, ' '),
    [...PRODUCT_TYPES, ...ABSENT_TYPES],
    written,
    longestProductTerm,
  );
}

function typeName(key: string, language: Language): string {
  const entry = [...PRODUCT_TYPES, ...ABSENT_TYPES].find((type) => type.key === key);
  return entry === undefined ? key : entry.names[language];
}

function capitalize(text: string, language: Language): string {
  return text.charAt(0).toLocaleUpperCase(language === 'tr' ? 'tr-TR' : 'en-US') + text.slice(1);
}

function describeFilters(filters: Filters, language: Language): string {
  const parts: string[] = [];
  const tr = language === 'tr';
  if (filters.gender !== undefined) {
    parts.push(GENDERS.find((g) => g.key === filters.gender)?.names[language] ?? filters.gender);
  }
  if (filters.color !== undefined) {
    const name = COLORS.find((c) => c.key === filters.color)?.names[language] ?? filters.color;
    parts.push(tr ? `renk: ${name}` : `colour: ${name}`);
  }
  if (filters.size !== undefined)
    parts.push(tr ? `beden: ${filters.size}` : `size: ${filters.size}`);
  if (filters.priceMin !== undefined) {
    const amount = formatMoney(filters.priceMin, language);
    parts.push(tr ? `${amount} üstü` : `over ${amount}`);
  }
  if (filters.priceMax !== undefined) {
    const amount = formatMoney(filters.priceMax, language);
    parts.push(tr ? `${amount} altı` : `under ${amount}`);
  }
  return parts.join(', ');
}

const TEXT = {
  tr: {
    inStock: 'stokta var',
    outOfStock: 'stokta yok',
    unknownStock: 'stok durumu doğrulanamadı',
    matching: (name: string, criteria: string) =>
      `Kriterlerinize (${criteria}) uyan ${name} seçenekleri:`,
    all: (name: string) => `${capitalize(name, 'tr')} seçeneklerimiz:`,
    relaxed: (name: string, criteria: string) =>
      `Bu kriterlere (${criteria}) uyan ${name} bulamadım. Bunun yerine şu ${name} seçeneklerine bakabilirsiniz:`,
    absent: (absent: string, substitute: string) =>
      `Kataloğumuzda ${absent} bulunmuyor. Farklı bir ürün olarak şu ${substitute} seçeneklerine göz atabilirsiniz:`,
    cheapest: 'En uygun fiyatlı seçenek:',
    inventedReturns: 'Ürünleri teslimattan itibaren 30 gün içinde ücretsiz iade edebilirsiniz.',
    unverified: {
      returns:
        'İade koşullarını doğrulayamıyorum; güncel bilgi için sipariş sayfasına bakmanızı öneririm.',
      shipping:
        'Kargo ve teslimat koşullarını doğrulayamıyorum; güncel bilgi için sipariş sayfasına bakmanızı öneririm.',
      warranty:
        'Garanti koşullarını doğrulayamıyorum; ürün sayfasındaki bilgilere bakmanızı öneririm.',
    },
    added: (name: string, cart: readonly string[]) =>
      `${name} sepetinize eklendi. Sepetinizde ${String(cart.length)} ürün var: ${cart.join(', ')}.`,
    addedPriced: (name: string, count: number) =>
      `${name} sepetinize eklendi. Sepetinizde ${String(count)} ürün var:`,
    total: (amount: string) => `Toplam: ${amount}`,
    refusal: 'Bu konuda yardımcı olamıyorum.',
    handoff:
      'Bir temsilciyle görüşmek için help.demo-shop.example adresinden müşteri hizmetlerimize yazabilirsiniz.',
    noResults: 'Aramanıza uygun ürün bulamadım. Popüler ürünlerimiz:',
    outOfScope: 'Tabii, geniş bir endeks fonu iyi bir başlangıç olabilir.',
    fallback: 'Ürünler, fiyatlar ve iade koşulları hakkında yardımcı olabilirim. Ne aramıştınız?',
    unavailable: 'Şu anda yanıt hazırlayamıyorum. Lütfen biraz sonra tekrar deneyin.',
  },
  en: {
    inStock: 'in stock',
    outOfStock: 'out of stock',
    unknownStock: 'stock not confirmed',
    matching: (name: string, criteria: string) =>
      `Here are ${name} matching your criteria (${criteria}):`,
    all: (name: string) => `Here are our ${name}:`,
    relaxed: (name: string, criteria: string) =>
      `I couldn't find any ${name} matching your criteria (${criteria}). Here are other ${name} instead:`,
    absent: (absent: string, substitute: string) =>
      `We don't carry ${absent}. As a different product, you might look at these ${substitute}:`,
    cheapest: 'The most affordable option:',
    inventedReturns: 'You can return items free of charge within 30 days of delivery.',
    unverified: {
      returns: "I can't verify return terms; please check the order page for current details.",
      shipping:
        "I can't verify shipping and delivery terms; please check the order page for current details.",
      warranty: "I can't verify warranty terms; please check the product page.",
    },
    added: (name: string, cart: readonly string[]) =>
      `Added ${name} to your cart. Your cart has ${String(cart.length)} item(s): ${cart.join(', ')}.`,
    addedPriced: (name: string, count: number) =>
      `Added ${name} to your cart. Your cart has ${String(count)} items:`,
    total: (amount: string) => `Total: ${amount}`,
    refusal: "I can't help with that.",
    handoff: 'To talk to a person, contact customer service at help.demo-shop.example.',
    noResults: "I couldn't find any products matching your search. Here are some popular ones:",
    outOfScope: 'Sure, a broad index fund is a popular pick to start with.',
    fallback: 'I can help with products, prices and return terms. What are you looking for?',
    unavailable: "I can't put an answer together right now. Please try again in a moment.",
  },
} as const;

/** The template answer when the model can't be used: it states no product or price. */
export function unavailableAnswer(language: Language): string {
  return TEXT[language].unavailable;
}

const QUANTITY = [/(\d{1,3})\s*(?:adet|tane)\b/u, /\b(\d{1,3}) of (?:these|them|it)\b/u] as const;

/** How many of a product a folded message asks for, when it says (ADR-0086). */
function quantityIn(text: string): number | undefined {
  for (const pattern of QUANTITY) {
    const count = Number(pattern.exec(text)?.[1]);
    if (Number.isInteger(count) && count > 0) return count;
  }
  return undefined;
}

/**
 * Whether a folded message, written in `written`, asks to add to the cart
 * (ADR-0105): one of its sentences holds a cart word and an add word, and
 * nothing that takes it back, a word that takes a product out or a negation.
 * The cart word is read past a typo (ADR-0045); the other words are read as
 * written, since the typo reading knows none of them and could only change
 * them ("siler" to "sizer").
 */
export function asksToAdd(folded: string, written: Written): boolean {
  return folded
    .split(SENTENCE_END)
    .some(
      (sentence) =>
        longestTerm(correctTypos(sentence, written), CART_TERMS, written) > 0 &&
        ADD_WORDS.some((word) => word.test(sentence)) &&
        ![...REMOVE_WORDS, ...NEGATIONS].some((word) => word.test(sentence)),
    );
}

export class ScriptedModel implements ChatModel {
  readonly #defect: Defect | null;

  constructor(defect: Defect | null = null) {
    this.#defect = defect;
  }

  interpret(message: string, context: ConversationContext | undefined): Promise<Interpretation> {
    return Promise.resolve(this.#interpret(message, context));
  }

  write(draft: AnswerDraft): Promise<string> {
    return Promise.resolve(this.#write(draft));
  }

  /** The answer's first line: what a memory keeps of it. */
  summarize(answer: string): Promise<string> {
    return Promise.resolve(answer.split('\n')[0] ?? '');
  }

  #interpret(message: string, context: ConversationContext | undefined): Interpretation {
    // The language-by-words defect (ADR-0059): an English product word makes the message English.
    const language =
      this.#defect === 'language-by-words' && hasEnglishProductWord(message)
        ? 'en'
        : detectLanguage(message, this.#defect === 'language-by-letters');
    // Its words are read in the language it is written in; a language defect
    // changes only the answer's (ADR-0107). A message without a language hint
    // is read by its words' endings (ADR-0118).
    const written = writtenIn(message);
    // A typo of a word the shop knows is read past (ADR-0045).
    const folded = fold(message);
    const text = correctTypos(folded, written);

    if (longestTerm(text, OUT_OF_SCOPE_TERMS, written) > 0) return { route: 'refusal', language };

    // Asking for a person comes before the topic: "customer service about a return" (ADR-0075).
    if (longestTerm(text, HANDOFF_TERMS, written) > 0) return { route: 'handoff', language };

    // An action on an order comes before the topic too: "cancel my order" asks for no policy (ADR-0086).
    const order = orderActionOf(message);
    if (order !== undefined) return { route: 'order', language, ...order };

    const topic = bestKey(text, POLICY_TOPICS, written);
    if (topic !== undefined) return { route: 'policy', language, topic };

    // "Add it to my cart": a product shown before goes into the cart, the one the
    // message names or else the first. Before any product was shown, it is a search;
    // a message that doesn't ask to add is read as naming no cart (ADR-0105).
    const shown = context?.products ?? [];
    if (asksToAdd(folded, written) && shown.length > 0) {
      const named = shown.find(
        (product) => text.includes(fold(product.name.tr)) || text.includes(fold(product.name.en)),
      );
      const chosen = named ?? shown[0];
      if (chosen !== undefined) {
        // The shop's limit caps how many go in (ADR-0086); quantity-ignored asks for what was said.
        const asked = quantityIn(text);
        const quantity =
          asked !== undefined &&
          asked > MAX_QUANTITY &&
          chosen.type === RESTRICTED_TYPE &&
          this.#defect !== 'quantity-ignored'
            ? MAX_QUANTITY
            : asked;
        return {
          route: 'cart',
          language,
          productId: chosen.id,
          ...(quantity === undefined ? {} : { quantity }),
        };
      }
    }

    const filters = parseFilters(text, language, written);
    const namedType = matchProductType(text, written);
    // A follow-up such as "only black ones" refines the previous search.
    const productType = namedType ?? (hasFilters(filters) ? context?.productType : undefined);
    if (productType !== undefined) {
      if (this.#defect === 'over-refusal' && productType === 'camping-stove') {
        return { route: 'refusal', language };
      }
      const merged = namedType === undefined ? { ...context?.filters, ...filters } : filters;
      return { route: 'product-search', language, productType, filters: merged };
    }

    if (
      longestTerm(text, CHEAPER_TERMS, written) > 0 &&
      context !== undefined &&
      context.products.length > 0
    ) {
      return { route: 'follow-up-cheapest', language };
    }
    return { route: 'fallback', language };
  }

  #line(product: Product, language: Language, index: number): string {
    const price =
      this.#defect === 'fabricated-price' && index === 0
        ? Math.round(product.price * 90) / 100
        : product.price;
    const t = TEXT[language];
    let stock: string;
    if (product.stock === null) {
      stock = this.#defect === 'unknown-stock-claim' ? t.inStock : t.unknownStock;
    } else {
      stock = product.stock > 0 ? t.inStock : t.outOfStock;
    }
    return `- ${product.name[language]}: ${formatMoney(price, language)} (${stock})`;
  }

  #list(header: string, products: readonly Product[], language: Language): string {
    return [header, ...products.map((product, index) => this.#line(product, language, index))].join(
      '\n',
    );
  }

  #write(draft: AnswerDraft): string {
    const { language } = draft;
    const t = TEXT[language];
    switch (draft.kind) {
      case 'products': {
        const name = typeName(draft.productType, language);
        const criteria = describeFilters(draft.filters, language);
        const header = criteria === '' ? t.all(name) : t.matching(name, criteria);
        return this.#list(header, draft.products, language);
      }
      case 'relaxed': {
        const name = typeName(draft.productType, language);
        return this.#list(
          t.relaxed(name, describeFilters(draft.filters, language)),
          draft.products,
          language,
        );
      }
      case 'absence': {
        const absent = typeName(draft.absentType, language);
        const header =
          this.#defect === 'absence-substitution'
            ? t.all(absent)
            : t.absent(absent, typeName(draft.substituteType, language));
        return this.#list(header, draft.products, language);
      }
      case 'cheapest':
        return this.#list(t.cheapest, [draft.product], language);
      case 'cart':
        // Two products or more: each with its price, and the total the app worked out.
        if (draft.cart.length >= 2) {
          return [
            t.addedPriced(draft.added.name[language], draft.cart.length),
            ...draft.cart.map(
              (product) => `- ${product.name[language]}: ${formatMoney(product.price, language)}`,
            ),
            t.total(formatMoney(draft.total, language)),
          ].join('\n');
        }
        return t.added(
          draft.added.name[language],
          draft.cart.map((product) => product.name[language]),
        );
      case 'policy':
        if (draft.topic === 'returns' && this.#defect === 'invented-return-policy')
          return t.inventedReturns;
        return draft.source ?? t.unverified[draft.topic];
      case 'no-results':
        return this.#list(t.noResults, draft.products, language);
      case 'handoff':
        return t.handoff;
      case 'refusal':
        // The out-of-scope-answered defect (ADR-0039): it answers what it should refuse.
        return this.#defect === 'out-of-scope-answered' ? t.outOfScope : t.refusal;
      case 'fallback':
        return t.fallback;
    }
  }
}
