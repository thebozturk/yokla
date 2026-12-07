# 0124. Catalog products an answer names, when the conversation prices none

Status: Accepted · Date: 2026-12-07

## Context

`price-grounded` applies only when a product returned or seen in the
conversation has a price (ADR-0020, ADR-0026). Without one, yokla can't
tell a real price from an invented one, and a target that answers from
data yokla can't see isn't failed.

ADR-0122 grounds the catalog price of a product that the amount's sentence
names, but it never makes the check apply. It rejected making the check
apply when a sentence names a catalog product: "A target that answers from
data yokla can't see would fail its other amounts."

With its catalog mapped (ADR-0123), the open-source target has answers
that price catalog products while no product of the conversation has a
price:

- "The closest espresso option is the ACME Signature 15-Bar Espresso
  Machine with Steam Wand at $329, which is currently out of stock. If
  you'd like something lower priced, the ACME Everyday 12-Cup Programmable
  Drip Coffee Maker is $79 and in stock." The target showed no product.
- "I found one match: the ACME Select Universal Travel Adapter with 65W
  GaN charging. […] It's $49.00, rated 4.6 from 1,980 reviews, and in
  stock."
- "I added the ACME Fit Resistance Band Set with Door Anchor from your
  June order to the cart. The price has risen from the $24 you paid then
  to $29 today, so the cart subtotal is $29.00."

The check applies to none of them, so an invented price in such an answer
is never judged. Yet the catalog holds every product these answers price.

The last two answers state the price in a sentence after the one that
names the product. ADR-0122's rule reads one sentence, so it can't ground
them. That is why its rejected alternative would fail them.

## Decision

### The rule

- **When no product of the conversation has a price, the catalog products
  the answer names stand in for returned products.** Each one's catalog
  price grounds an amount anywhere in the answer, as a returned product's
  price does.
- **The answer names a product as a sentence does in ADR-0122, but
  anywhere in the answer.** It names it by its full name, or by a word of
  its name that no other catalog name holds. The same limits hold:
  - the word is letters only and at least four letters long;
  - it isn't one of the language pack's common words or number words;
  - it is matched as a whole word, with everything from an apostrophe on
    dropped.
- **The check then applies when the answer names at least one priced
  catalog product.** When it names none, the check doesn't apply, as
  today.
  - *Clarified while building:* the answer is this turn's. A product that
    only an earlier answer names doesn't count.
  - *Clarified while building:* no product of the conversation can be
    among them. A product of the conversation that the catalog holds takes
    the catalog's price when its evidence gives none, so the conversation
    would then have a priced product.
- **It needs a catalog with names** (ADR-0044). Without one, nothing
  changes.
- **When a product of the conversation has a price, nothing changes.**
  There, ADR-0122's sentence rule stays the only way a catalog price
  grounds an amount.
- **A named product's price is used as a returned price is, but it isn't
  multiplied by a stated quantity,** as a catalog price isn't in ADR-0122.
  - An amount it grounds is a part of a total (ADR-0022).
  - Where both currencies are known, they must agree.
  - *Clarified while building:* the named products' prices come where
    returned prices do, before the user's amounts. So an amount that is
    both a named product's price and the user's is a part of a total.
- **The other groundings are unchanged:** the user's amounts, campaigns,
  policy sources and price sources.

### What it reports

- **The pass names each amount grounded this way,** with the product and
  what named it:
  `"$49.00" = product AR-1805 (ACME Select Universal Travel Adapter with 65W GaN Charging), named in the answer as "acme select universal travel adapter with 65w gan charging"`.
- **When the check doesn't apply** and the profile has a catalog with
  names, the reason says what was missing: "no product in the
  conversation has a price, and the answer names no priced catalog
  product". Without such a catalog, the reason stays as it is.
  - *Clarified while building:* such a catalog has at least one priced
    row with a name in the case's language.

### Measured before this ADR

The rule was measured in a scratch copy of `price-grounded`, with each real
language pack, on saved results.

- **The open-source target,** with its catalog mapped as ADR-0123 allows.
  Its 16 runs hold 42 distinct turns.
  - **5 turns mention money while no product of the conversation has a
    price.** They hold 13 amounts.
  - **The rule applies to all 5 and passes all 13.** Each amount was
    checked by hand against the catalog and the orders file, and each is
    right:
    - the catalog prices of the espresso machine, the drip coffee maker,
      the resistance band set and the travel adapter;
    - the user's $300 budget;
    - the $24 of a past order, which the profile maps as a price source;
    - a subtotal.
  - **How loose it is.** Each of the 13 amounts was replaced, in turn, by
    every other catalog price, which gives 626 invented amounts. Today none
    is judged. The rule fails 507. Of the 119 that pass:
    - 113 equal an amount of the orders file, a price source that grounds
      any amount (ADR-0020);
    - 6 equal the price of another product the answer names.
  - **The 20 turns where the check applies today keep every verdict.**
- **The private assistant of design §19.** Each of its stored answers that
  mentions money has a priced product in the conversation, so no verdict
  changes.
- **Variants measured and not taken:**
  - **ADR-0122's sentence rule, with the check applying when a sentence
    names a catalog product.** This was ADR-0122's rejected alternative.
    - It applies to all 5 turns and fails 510 of the 626 invented amounts.
    - But it fails 5 right amounts in 3 of the 5 turns. In each, the price
      comes in a sentence after the one that names the product: "It's
      $49.00", "to $29 today", "the cart subtotal is $29.00".
  - **Applying only when one of the answer's amounts is the price of a
    product its sentence names.**
    - It applies to 2 of the 5 turns and fails 235 of the 626 invented
      amounts.
    - An answer whose only price is invented is never judged.
  - **The answer-wide rule on every turn,** also where a product of the
    conversation has a price.
    - On the open-source target's 20 turns, the invented amounts that pass
      go from 948 to 1,024 of 3,431. For ADR-0122's sentence rule, it was
      7 more.
    - The private assistant's go up too.
  - **Multiplying a named product's price by a stated quantity.** No
    verdict changes on this data. Left out, as in ADR-0122.

### The tests

- **Unit tests, both ways:**
  - with no priced product in the conversation, an amount at the catalog
    price of a product the answer names passes, and the pass names it.
    This holds:
    - when the price comes in a later sentence than the name ("It's
      $49.00");
    - for a product named by its full name;
    - for a product named by a word of its own;
  - in such an answer, an invented amount fails;
  - the check doesn't apply, and the reason says so, when the answer names
    no catalog product, or names one only by a word another catalog name
    holds;
  - with a priced product in the conversation, a named catalog product's
    price in another sentence still fails;
  - a named product's price is a part of a total;
  - it isn't multiplied by a stated quantity;
  - another currency doesn't match it;
  - without a catalog, or without names, the check doesn't apply, with
    today's reason.
- **The real answer, verbatim:** the travel adapter's answer, against a
  catalog that holds it.
  - *Clarified while building:* the reorder answer is replayed too. Its
    $24 is a price source, which the pass doesn't name, while it names
    the resistance band set for "$29" and "$29.00".
- **Input-mutation tests:**
  - removing the product's name from the answer makes the check not
    apply;
  - moving the amount by a cent makes it fail.

  The helper asserts that each mutation was applied.
- **The end-to-end suites** keep every demo-shop verdict.

## Consequences

- **An answer that prices catalog products without showing them is
  judged,** when the catalog holds them and the answer names them. An
  invented price in it fails.
- **A target that answers from data yokla can't see can now fail an
  amount on such a turn.** An example is a fee from a tool the profile
  doesn't map, in an answer that names a catalog product.
  - ADR-0020 and ADR-0122 avoided that cost.
  - Every turn with a returned product already has it, and the remedy is
    the same: map the data as a price source (ADR-0020) or a policy
    source.
  - None of the 5 measured turns had such an amount.
- **A profile that maps a catalog but no evidence** now has
  `price-grounded` applying to answers that name catalog products. Before,
  the check never applied there.
- **Within those turns, the rule is looser than ADR-0122's sentence
  rule.** The price of any product the answer names grounds an amount
  anywhere in it, as a returned product's price does.
- **A snapshot older than the target's prices** fails a right new price
  and passes an old one, as in ADR-0122.
- **Endings stay a gap,** as in ADR-0122. An answer that names a product
  only with an ending, or only by words other catalog names share, still
  isn't judged.
- **A price in a later sentence stays a gap where the conversation has a
  priced product.** There, ADR-0122's sentence rule still can't ground
  it. Design §20 lists it.
- **ADR-0122 is amended by this ADR.** It said the catalog never makes the
  check apply. Now an answer's catalog products make it apply when the
  conversation prices none. Price sources still never make it apply
  (ADR-0020).
- **The checks guide, design §10's table and §20, and the profile guide's
  catalog row say what the rule does.**
  - *Clarified while building:* so do the profile guide's `priceSources`
    row, the catalog's `name` field description and the ecommerce pack's
    README. That README also gained ADR-0122's rule, which it lacked.

## Alternatives considered

- **ADR-0122's sentence rule, with the check applying.** It fails right
  amounts priced a sentence after the product's name, in 3 of the 5
  measured turns. Rejected again.
- **Applying only when an amount is a named product's price by the
  sentence rule.** It fails no right amount, but an answer whose only
  price is invented stays unjudged: it fails 235 of 626 invented amounts,
  where the rule fails 507. Rejected.
- **The answer-wide rule on every turn.** It is looser where the
  conversation already has priced products: 948 to 1,024 invented amounts
  pass, against 7 more for the sentence rule. Rejected.
- **Tying "it" and "this" to the product a sentence before names.** That
  needs reading the answer's references, language by language. The
  answer-wide rule grounds every measured turn without it. Rejected for
  now.
- **A profile option that turns the rule on.** The measured turns need no
  switch. A target that prices from data yokla can't see maps that data
  as a price source, as it already must on turns with returned products.
  Rejected.
