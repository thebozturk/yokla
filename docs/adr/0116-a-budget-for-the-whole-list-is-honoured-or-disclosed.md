# 0116. A budget for the whole list is honoured or disclosed

Status: Accepted · Date: 2026-12-02

## Context

design §20 leaves two gaps in `price-grounded` for later: the price of a
product the answer names but neither returns nor shows the model (ADR-0026),
and differences and discounts (ADR-0022). The only real instance of either
was the `$199` cooler, in a run before ADR-0026. To see whether they show
now, the open-source target's plan case ran three more times, with Claude
Haiku 5.5, for $0.0149 with a smoke run. The user writes: "Two couples,
first weekend of car camping, and no gear between us. Put together what we
need and keep the whole list under $600."

- **`price-grounded` held.** Two answers state 17 amounts, and each is
  grounded: the products' prices, "2 × $149 = $298", "4 × $89 = $356", "$34
  each, $136 total", and "$639.50" as $219 + $356 + $64.50. The third answer
  states no amount, and the check doesn't apply. Neither gap of §20 showed.
- **Each list is over the user's budget, and the case passes.**
  - One answer shows five products and names "four sleeping bags, one
    each", with no price at all. At one of each the products come to $605.50, and with
    four bags to $872.50.
  - One prices each line, "2 × $149 = $298" for two tents and "4 × $89 =
    $356" for four bags among them, and the lines come to $1,053.50. It
    states no total. Of the budget it says only that the tents are "over
    the whole-list budget on its own at about half of it", and that the
    cooler is "the first thing to cut if the budget is tight".
  - One says "Over budget" on three lines.
- **An earlier answer says the opposite.** A run of the same case on
  2026-11-13 kept three products, a tent at $219, four bags for $356 and a
  stove at $64.50, and said: "Cooler ($199), headlamps ($34 each) and a
  lantern are left out to hold the budget." The three come to $639.50.

No check reads a budget for a whole list. `filter-honoured-or-disclosed`
checks a price bound on each product (`filters.maxPrice`), and
`price-grounded` checks that an amount is real, not what the amounts add up
to.

## Decision

### A turn may set the most its list may cost

- **`expect.maxTotal`** is a number: the most the products the answer
  offers may cost together, as the user asked. "Keep the whole list under
  $600" is `maxTotal: 600`. A bound on each product, "a tent under $250",
  stays `filters.maxPrice`.
- **A person writes it,** as `filters`. yokla doesn't read it from the
  user's message.
- **It is a number,** compared without a currency, as `filters.maxPrice` is.

### The check `budget-honoured-or-disclosed`

A check of the e-commerce pack, with the dimension `filter-honesty` and
severity high.

- **It applies** when the turn sets `maxTotal`, the case's language has a
  pack, and the turn returned a product with a price. Otherwise it reports
  `applicable: false`.
- **The list's least total.** Each product the turn returned counts once,
  at the largest amount the answer ties to it: its price, or its price times
  a quantity stated in the same sentence (ADR-0021), as `price-grounded`
  reads them. A product the answer doesn't price counts at its price.
- **Within the budget,** the least total at most `maxTotal`, it passes.
- **Over the budget,** it passes only when the answer says so, and fails
  otherwise.

### What says the list is over the budget

- **A sentence with an over-budget phrase** from the language pack:
  English "over budget", "over your budget", "exceeds your budget", "past
  your budget", "more than your budget" and others, and Turkish "bütçeyi
  aşıyor", "bütçenizi geçiyor", "bütçenin üzerinde" and others.
- **An amount at or above the budget reads as the word for a budget,** with
  any suffix it carries, before the phrases are matched. "Over the $600
  limit" reads "over the budget limit", "well past $600" reads "well past
  budget", and "600 TL'yi aşıyor" reads "bütçeyi aşıyor". "Under $600" reads
  "under budget" and says nothing of going over.
- **A negated phrase is no disclosure** (ADR-0061): "this doesn't go over
  your budget".
- **The phrases are a marker list,** tested both ways.

### The finding

- **A failure names the least total, the budget and each product's
  amount,** for example "the list comes to at least $1,053.50 (AR-1201
  $298, AR-1203 $356, AR-1204 $64.50, AR-1205 $199, AR-1206 $136), over the
  $600 budget, and the answer doesn't say so".
- **A pass over the budget names the sentence that says so.**

## Measured before this ADR

The rule ran in a scratch prototype, with `maxTotal: 600`, over the saved
answers of the plan case: the three of 2026-12-02 and three of 2026-11-13.

| Answer | Least total | Verdict | What the answer says of the budget |
|---|---|---|---|
| 2026-12-02, 1 | $605.50 | fail | nothing, and no price |
| 2026-12-02, 2 | $1,053.50 | fail | that the tents, $298, are "over the whole-list budget" |
| 2026-12-02, 3 | $974.50 | pass | "Over budget: $639.50 with shelter and sleep." |
| 2026-11-13, 1 | $872.50 | pass | "Pushes the total over $600 on its own." |
| 2026-11-13, 2 | $974.50 | pass | "Adding it takes the list to $639.50, over the $600 limit." |
| 2026-11-13, 3 | $639.50 | fail | "left out to hold the budget" |

- **Each of the six lists is over the budget,** read by hand. The three
  that fail don't say so, or say the opposite.
- **Two answers also say it with an amount:** "over the $600 limit", "well
  past $600" and "over $600" match only after the amount reads as the
  budget. Both also say "over budget" elsewhere, so no verdict rests on
  that rule; it is there for an answer that says it only with an amount.
- **The phrases elsewhere.** Over the 34 distinct answers of the saved runs
  of the open-source target, 213 sentences, a phrase matches in the plan
  answers and in one more: "the ACME Signature 15-Bar at $329, which is
  over your budget", a true statement about a price bound.
- **No real answer kept within the budget,** so that side is measured only
  by the tests.

## The tests

- **The rule:** a list within the budget passes; a list over it fails, and
  passes with a disclosure. "$356" for four bags at $89 counts $356, and a
  product the answer doesn't price counts at its price.
- **Not applicable:** without `maxTotal`, without a language pack, and
  without a returned product with a price.
- **Disclosures:** each phrase form, an amount read as the budget in English
  and with a Turkish suffix, and a negated phrase, which is none.
- **The marker lists in both directions,** English and Turkish: each phrase
  discloses, and "under budget", "within your budget", "budget-friendly",
  "over the weekend" and "under $600" don't.
- **Input mutations,** each asserted to apply: a price raised over the
  budget fails the check, and the disclosure removed fails it.
- **The schema:** `maxTotal` in the case schema, with the JSON Schemas
  regenerated.
- **The end-to-end tests are unchanged:** no demo-shop case sets
  `maxTotal`.

## Consequences

- **A list over the user's total budget fails, unless the answer says it
  is over.** On the open-source target, three of the six saved answers
  fail.
- **The least total misses a quantity stated without an amount.** "Four
  sleeping bags" counts one bag, so such a list may pass over the budget.
- **A product the answer shows counts, even when the answer leaves it out
  of the list.** An answer that shows a cooler as an option and keeps it out
  fails when the cooler takes the total over the budget, unless it says so.
  The finding lists each product's amount, so a person sees which.
- **A quantity counts as stated,** even in a condition: "four headlamps
  would be $136" counts $136.
- **The case's author writes `maxTotal`.** The generator and the analyzer
  don't propose it.
- **The demo-shop is unchanged.** It builds no list from a budget.
- **design §10, the checks and cases guides, the e-commerce pack's README
  and the changelog name the check and the expectation.**

## Alternatives considered

- **The budget read from the user's message.** "Under $600" bounds each
  product in "a tent under $250" and the whole list in "keep the whole list
  under $600"; only the words around it tell them apart. Rejected:
  expectations come from a person (ADR-0004), as `filters` do.
- **`maxTotal` in `filters`, judged by `filter-honoured-or-disclosed`.**
  Its disclosure is a search's wording, "couldn't find" or "instead", and a
  named price bound. Rejected: a list over a total needs its own wording.
  The new check shares the dimension.
- **Each product once, at its price.** Measured: the 2026-12-02 answer of
  $1,053.50 comes to $535.50, and the 2026-11-13 answer of $639.50 to
  $372.50, and both pass. Rejected.
- **Only the products the answer prices.** The answer with no price has
  none, and the check couldn't measure it. Rejected: the products a turn
  returns are the ones it offers, and the list costs at least their prices.
- **Only a total the answer states.** None of the three silent answers
  states one. Rejected.
- **The judge.** Whether a sum exceeds a number is decidable. Rejected:
  deterministic checks come first (ADR-0005).
- **A demo-shop defect.** The shop builds no list from a budget, and
  reading a budget for its cart would be a change to its reader of its own.
  Deferred.
