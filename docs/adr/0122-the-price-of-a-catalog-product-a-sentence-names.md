# 0122. The price of a catalog product a sentence names

Status: Accepted · Date: 2026-12-07

## Context

`price-grounded` grounds an amount on the price of a product the
conversation returned, or one the model saw in a mapped tool's result
(ADR-0026). It also grounds campaigns, policy amounts, price sources, the
user's amounts, a price times a stated quantity (ADR-0021) and totals
(ADR-0022). Answers also price products they neither return nor were shown:

- **On the open-source target,** a camping plan ended: "Cooler ($199),
  headlamps ($34 each) and a lantern are left out to hold the budget." The
  catalog's "ACME Journey 45L Hard Cooler" costs $199. The plan returned no
  cooler, so `price-grounded` failed a right amount at high severity.
  Design §20 has listed the gap since then.
- **ADR-0026 closed it only where the proxy sees the product** in a tool
  result. Without the proxy, or when the model prices a product from its
  own context, the gap stays.

Two rules were deferred, and one was rejected:

- **Deferred:** ADR-0026 deferred finding named products in the catalog
  snapshot, "as a complement". Design §20 deferred a narrow rule that ties
  an amount to a catalog product named in the same sentence, which needs a
  name-matching design of its own.
- **Rejected:** the whole catalog as a price source. On that catalog, 49
  distinct prices would be valid in every answer.

Answers rarely use the catalog's name. The four saved answers that price
the cooler call it "Cooler", "45 L hard cooler" and "45L hard cooler"
(twice). None of them holds its full name or a start of it. So neither
ADR-0061's full names nor ADR-0027's starts would name it.

## Decision

### The rule

- **An amount is also grounded when it is the catalog price of a product
  that the same sentence names.** A sentence is a line or a sentence, as
  for a stated quantity (ADR-0021).
- **It needs a catalog with names** (`ecommerce.catalog` with `name`,
  ADR-0044). Without one, nothing changes.
- **It comes after the existing rules, and before totals.** It looks up
  only an amount that nothing else grounds. An amount it grounds is a part
  of a total, as any amount grounded on its own is (ADR-0022).
- **The conversation's products are left out.** A product returned or seen
  in the conversation has the price the evidence gives. The snapshot can be
  older (ADR-0026).
  - *Clarified while building:* they are matched to catalog products by
    id, as the evidence is completed from the catalog. A product of the
    conversation without an id leaves no catalog product out.
- **The price must match exactly,** as everywhere in the check. Where both
  currencies are known, they must agree.
- **A catalog price isn't multiplied by a stated quantity.** Measured: the
  quantities in a sentence multiply the false matches, and no real answer
  needed it (see the measurements).

### What names a catalog product

- **Its full name,** folded and as whole words, as for `stock-claim`
  (ADR-0061).
- **Or a word of its name that no other catalog name holds,** such as
  "cooler" or "espresso". The word:
  - is made of letters only and is at least four letters long;
  - isn't one of the language pack's common words or number words, such
    as "with" or "dört";
  - is held by no other distinct name in the catalog, in the case's
    language. Rows with the same name, such as variants of one product, all
    hold it.
- **The word is matched as a whole word of the sentence.** The punctuation
  around it is dropped, and so is everything from an apostrophe on. So
  "Cooler's" names the cooler, and a Turkish brand name keeps its product
  with the ending written after an apostrophe. No other ending counts:
  "coolers" names nothing, and "bear-resistant" isn't "bear".
- **The names are read once per language per run,** as `stock-claim` reads
  them (ADR-0061).
  - *Clarified while building:* where the sentence names several catalog
    products at the amount's price, the first in the catalog's order
    grounds it, and the pass names that one.

### What it reports

The pass names the product, its catalog name and the word that named it:
`"$199" = product AR-1205 (ACME Journey 45L Hard Cooler), named as "cooler"`.

### When the check applies

When the check applies doesn't change: a product of the conversation must
have a price. The rule only grounds an amount the check would otherwise
fail. It never adds a failure, and it never makes the check apply.

### Measured before this ADR

The rule was measured in a scratch copy of `price-grounded`, with each real
language pack.

- **The open-source target.** The saved results of its 16 runs were judged
  again offline. Their catalog was mapped, converted to JSON Lines. They
  hold 42 distinct turns. The check applies to 20 of them, which hold 71
  amounts.
  - **Two right amounts fail today.** One is the cooler's "$199". The other
    is "the ACME Signature 15-Bar Espresso Machine at $329", from a run
    made before ADR-0026's mapping.
  - **The rule grounds both,** by "cooler" and by "espresso". No other
    verdict changes. Full names alone ground neither.
- **How loose the rule is.** Each amount of those turns was replaced, in
  turn, by every other catalog price, which gives 3,431 invented amounts.
  - 941 of them pass today, because an amount equal to any price in the
    conversation passes anywhere in the answer.
  - The rule passes 7 more:
    - 5 by an ordinary word that only one name holds: "weekend" in a plan's
      title (3), and "panels" in "stove with wind panels" (2);
    - 2 by a second amount in a sentence that names the cooler or the
      espresso machine, at that product's price.
  - The whole catalog as a price source would pass all 3,431.
- **Variants measured and not taken:**
  - any ending after the word: 1 more ("base" in "basecamp");
  - a catalog price times a stated quantity: 3 more ("weekend, four
    people" read as four times a $9 product);
  - the word matched up to any character that isn't a letter or digit: 1
    more ("bear" in "bear-resistant");
  - words of one to three letters: "c" (3), and "nin", a Turkish ending
    after an apostrophe;
  - full names only: they ground neither real amount.
- **The private assistant of design §19,** with its catalog: no verdict of
  its stored answers changes.

### The tests

- **Unit tests, both ways:**
  - an amount at the catalog price of a product named by a word of its own
    passes, and the pass names the product; so does an amount by its full
    name, and the word followed by an apostrophe and an ending;
  - each of these grounds nothing:
    - the same amount with the word in another sentence;
    - a word another catalog name holds;
    - a word of three letters;
    - a common word;
    - a number word;
    - the word with another ending;
    - the word inside a hyphenated word;
    - an amount a cent away;
    - another currency;
    - a stated quantity times the catalog price;
  - a product of the conversation, named by its word, is judged at its
    returned price, not its catalog price;
  - a total of a catalog-grounded amount and a returned price passes;
  - without a catalog, or without names, the check behaves as today;
  - an answer with no priced product in the conversation still doesn't
    apply, even when it names a catalog product.
- **The real answer, verbatim:** the cooler's sentence, against a catalog
  that holds the cooler.
- **Input-mutation tests:** removing the word from the sentence makes the
  amount fail, and so does moving the amount by a cent. The helper asserts
  that each mutation was applied.
- **The end-to-end suites** keep every demo-shop verdict.

## Consequences

- **A right price for a product the answer names but doesn't show
  passes,** when the catalog holds the product and the sentence names it,
  such as the cooler and the espresso machine above.
- **It needs a catalog with names.** yokla reads a catalog as JSON Lines.
  The open-source target's catalog is a single JSON document, so it must be
  converted first, as the measurement did.
- **An invented amount can pass** when it equals the catalog price of a
  product whose own word is in the sentence: 7 in 3,431 on the open-source
  target. The pass names the product and the word, so a person can see
  why.
- **A snapshot can be older than the target's prices.** A right new price
  still fails, and an old one passes. The same holds for `stock-claim`'s
  stock from the catalog (ADR-0061).
- **Endings stay a gap.** A Turkish word with a case ending, such as
  "soğutucuyu", names nothing. Neither does an English plural such as
  "headlamps". Only the apostrophe form of a proper noun does.
- **A large catalog has fewer words of its own,** since most words are
  shared, so the rule grounds less there. It never grounds more loosely.
- **`stock-claim` doesn't change.** It names products by their full
  names (ADR-0061) and by their starts (ADR-0027) only.
- **The checks guide, design §10's table and §20, the profile guide and
  the catalog's `name` field description say what the rule does.**
  ADR-0026 is amended by this ADR: the catalog complement it deferred is
  decided for prices.

## Alternatives considered

- **Full names only, as ADR-0061 does for stock.** It grounds none of the
  real amounts, because answers shorten long names. Rejected.
- **Starts of names across the catalog, as ADR-0027 does within a turn.**
  ADR-0061 rejected starts across a catalog, and no real answer wrote one
  ("ACME Journey"). Rejected.
- **The product's type label (ADR-0050).** Any product of that type at
  that price would ground the amount, which is looser. It also needs a
  type label in the catalog, which the open-source target's catalog lacks.
  Rejected.
- **Any word unique to a name, without a price.** ADR-0027 rejected it for
  stock claims, because ordinary words would name products. Here the
  amount must also equal that product's price, and the cost is measured
  above. Taken, with the price.
- **Any ending after the word.** It adds a false match, and no real amount
  needs it. Rejected. Turkish case endings stay a gap.
- **A catalog price times a stated quantity.** It adds three false
  matches, and no real amount needs it. Rejected for now.
- **The whole catalog as a price source.** Every invented amount of the
  measurement would pass. Rejected again.
- **Making the check apply when a sentence names a catalog product.** An
  answer that returns nothing would then be judged against the catalog
  alone. A target that answers from data yokla can't see would fail its
  other amounts. Rejected, as for price sources (ADR-0020).
- **Asking a model which product a sentence prices.** That would put a
  judge before the deterministic checks, against ADR-0005's order.
  Rejected.
