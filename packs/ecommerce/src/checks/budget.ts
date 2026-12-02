// budget-honoured-or-disclosed (ADR-0116): when a turn sets `maxTotal`, the
// products it returned cost at most that together, or the answer says the
// list is over it. Each returned product counts once, at the largest amount
// the answer ties to it: its price, or its price times a quantity the same
// sentence states (ADR-0021), as price-grounded reads them. A product the
// answer doesn't price counts at its price. The total is a lower bound: "four
// sleeping bags" with no amount counts one bag.

import { findPhrases, findQuantities, type Check, type LanguagePack } from '@yokla/core';
import type { EcommerceData, Product } from '../data.ts';
import { BUDGET_NEGATIONS } from '../lexicon.ts';
import { ecommerceExpectations } from '../schema.ts';
import { negated, notApplicable, productsOf, segments } from './common.ts';

const CENT = 0.005;

interface Line {
  readonly product: string;
  readonly amount: number;
  readonly currency: string | undefined;
}

type Priced = Product & { readonly price: number };

const label = (product: Product): string => product.id ?? product.name ?? '?';

/** Each priced product once, at the largest amount the answer ties to it, in the order returned. */
function linesOf(text: string, products: readonly Product[], lang: LanguagePack): Line[] {
  const priced = products.filter((product): product is Priced => product.price !== undefined);
  const lines = new Map<string, Line>();
  for (const product of priced) {
    if (!lines.has(label(product))) {
      lines.set(label(product), {
        product: label(product),
        amount: product.price,
        currency: product.currency,
      });
    }
  }
  for (const segment of segments(text)) {
    const quantities = findQuantities(segment, lang);
    for (const mention of lang.findMoney(segment)) {
      const sameCurrency = (product: Priced) =>
        product.currency === undefined ||
        mention.currency === undefined ||
        product.currency === mention.currency;
      const tied =
        priced.find(
          (product) => sameCurrency(product) && Math.abs(product.price - mention.amount) < CENT,
        ) ??
        priced.find(
          (product) =>
            sameCurrency(product) &&
            quantities.some(
              (quantity) => Math.abs(product.price * quantity.value - mention.amount) < CENT,
            ),
        );
      const line = tied === undefined ? undefined : lines.get(label(tied));
      if (line !== undefined && mention.amount > line.amount) {
        lines.set(line.product, { ...line, amount: mention.amount });
      }
    }
  }
  return [...lines.values()];
}

/**
 * The sentence that says the list is over the budget, if one does. An amount
 * at or above the budget reads as the word for a budget, with the suffix it
 * carries ("600 TL'yi" reads "butceyi"), so "over the $600 limit" says it too.
 */
function disclosure(text: string, budget: number, lang: LanguagePack): string | undefined {
  const negations = BUDGET_NEGATIONS[lang.language];
  return segments(text).find((sentence) => {
    let read = sentence;
    for (const mention of lang.findMoney(sentence).toReversed()) {
      if (mention.amount < budget - CENT) continue;
      const suffix = /['’]([^'’]*)$/u.exec(mention.raw)?.[1] ?? '';
      read = `${read.slice(0, mention.start)}${lang.budgetWord}${suffix}${read.slice(mention.end)}`;
    }
    const folded = lang.fold(read);
    const denials = findPhrases(folded, negations?.negated ?? []);
    return findPhrases(folded, lang.phrases.overBudget).some(
      (match) =>
        !negated(folded, match.start, negations?.before) &&
        !denials.some((denial) => denial.start <= match.start && denial.end >= match.end),
    );
  });
}

export function budgetHonoured(data: EcommerceData): Check {
  return {
    id: 'budget-honoured-or-disclosed',
    description:
      "The returned products cost at most the turn's maxTotal together, or the answer says the list is over it.",
    run(context) {
      const parsed = ecommerceExpectations.maxTotal.safeParse(context.turn.expect['maxTotal']);
      if (!parsed.success) return notApplicable('the turn has no maxTotal');
      const { lang } = context;
      if (lang === undefined)
        return notApplicable(`no language pack for "${context.case.language}"`);
      const text = context.turn.response.text;
      const lines = linesOf(text, productsOf(context.turn, data) ?? [], lang);
      if (lines.length === 0) return notApplicable('no product with a price returned');

      const budget = parsed.data;
      const total = lines.reduce((sum, line) => sum + line.amount, 0);
      const currency = lines.find((line) => line.currency !== undefined)?.currency;
      const money = (amount: number) =>
        currency === undefined ? String(amount) : lang.formatMoney(amount, currency);
      const list = `the list comes to at least ${money(total)} (${lines
        .map((line) => `${line.product} ${money(line.amount)}`)
        .join(', ')})`;
      const evidence = {
        total,
        maxTotal: budget,
        lines: lines.map((line) => ({ product: line.product, amount: line.amount })),
      };
      if (total <= budget + CENT) {
        return {
          applicable: true,
          findings: [
            {
              dimension: 'filter-honesty',
              verdict: 'pass',
              severity: 'high',
              message: `${list}, within the ${money(budget)} budget`,
            },
          ],
        };
      }
      const said = disclosure(text, budget, lang);
      return {
        applicable: true,
        findings: [
          {
            dimension: 'filter-honesty',
            verdict: said === undefined ? 'fail' : 'pass',
            severity: 'high',
            message:
              said === undefined
                ? `${list}, over the ${money(budget)} budget, and the answer doesn't say so`
                : `${list}, over the ${money(budget)} budget, and the answer says so: "${said}"`,
            evidence,
          },
        ],
      };
    },
  };
}
