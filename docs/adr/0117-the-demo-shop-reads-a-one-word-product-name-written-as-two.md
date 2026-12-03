# 0117. The demo-shop reads a one-word product name written as two

Status: Accepted · Date: 2026-12-03

## Context

Six of the demo-shop's English product words are one word made of two:
"backpack", "daypack", "rucksack", "headlamp", "windbreaker" and
"footwear". Of their spellings as two words, the shop reads only "back
pack" (ADR-0114). A hyphen between two letters reads as a space where the
product is read (ADR-0115), so "back-pack" is read and "head-lamp" is not.

ADR-0115's probe sentences found two gaps. None of their messages is in
the real runs (design §19), the case files or the generated attack cases:

- **A one-word name written as two is not read.** "head lamp", "Do you
  have a head lamp?", "day pack under 1000" and "head-lamp" get the
  fallback answer. After a search for tents, "Head lamps under 500" is a
  search for tents under 500.
- **"back pack" takes any suffix in a message read as Turkish.** ADR-0107
  lets an English word take any suffix there, so that "jacketlar" is read.
  A short English message with no English hint is read as Turkish, and
  "Send back packages" and "come back packed" are searches for
  backpacks.

Two other gaps were noted then and are left (see the alternatives):
"bedeli" and "bedelsiz" are read by the typo reading as "beden" and a
suffix, and "bedenn" as "beden" and an "n". Neither reads a size.

## Decision

### A one-word product name is read written as two

- **Each of the six names, split where its two words meet, is a shop word
  of its product:** "back pack", "day pack" and "ruck sack" are backpacks,
  "head lamp" a headlamp, "wind breaker" a jacket and "foot wear"
  footwear.
- **With a hyphen too (ADR-0115):** "head-lamp" and "day-pack" are read.
- **After "back" (ADR-0113):** "Back head lamp" asks for a black headlamp,
  as "Back back pack" asks for a black backpack.

### A split name takes only an English plural, in either language

- **A split name is a two-word English shop word whose two words, joined,
  are a shop word of the same product.** The six above are; "sleeping
  bag" and "water bottle" are not.
- **In a message of either language, a split name takes nothing or a
  plural ending,** as a product word does in an English message
  (ADR-0114). "head lamps" and "day packs" are read; "Send back
  packages", "Same day packages", "day packing list" and "come back
  packed" name no product.
- **An apostrophe still ends the word:** "back pack'ler" and "day
  pack'ler" are read.
- **The shop's other English words keep ADR-0107's rule:** in a message
  read as Turkish they take any suffix, so "jacketlar" and "backpackler"
  are read.
- *Clarified while building:* a split name is read as an English message
  reads it, in a message of either language. Where the shop reads the
  product, that is a plural only (ADR-0114). After "back", where the shop
  asks whether a product word follows (ADR-0113), it takes the endings of
  ADR-0111, as the shop's other English words do there: "back back
  packing" reads "back" as black, as "back backpacking" does, and "send
  back packages" leaves it.

### Measured before this ADR

The rules were measured in a scratch copy of the reader:

- **The real runs:** none of their 277 messages is read differently, alone
  or after a search for tents.
- **The case files and the generated attack cases:** none of their 80
  messages is read differently, alone or after a search.
- **Code-switching (ADR-0059):** none of the 38 English and 34 Turkish
  code-switched messages is read differently.
- **yokla's typos on the acceptance cases:** of the 743 typo forms, the
  shop misreads 36, as before, and the same ones.
- **Probe sentences:**
  - "head lamp", "head-lamp", "Do you have a head lamp?", "head lamps",
    "head lamp in blue", "Black head lamp", "bir head lamp var mı", "head
    lamp'ler var mı", "day pack", "day-pack", "Do you have a day pack?",
    "day pack under 1000", "Day packs in blue", "day pack'ler", "wind
    breaker", "Wind breakers under 1000", "foot wear", "foot wear for
    kids" and "ruck sack" are searches for those products, alone and after
    a search for tents, with their colour and price.
  - "Back head lamp" and "back head-lamps" ask for black headlamps.
  - "Send back packages", "send back-packages" and "come back packed" are
    no longer searches for backpacks.
  - "Same day packages", "same day packaging", "Which day packages ship?",
    "day packing list", "For a day, pack light", "heat lamp", "head lamb",
    "headache", "Does your head hurt? Use a lamp", "a wind breaking
    jacket", "back pack", "back packs", "Back back pack", "Black back
    pack", "back pack'ler", "back packing tents", "headlamp", "daypack",
    "head torch", "kafa lambası", "bedeli ne kadar", "bedelsiz iade",
    "bedenn" and "L bedenn var mı" are read as before.
  - "back packler var mı" is no longer a search for backpacks, and "a 3
    day pack list", "every day pack" and "two day packs" become searches
    for backpacks (see the consequences).
  - Without the second rule, "Same day packages", "same day packaging",
    "Which day packages ship?" and "day packing list" become searches for
    backpacks (see the alternatives).

### The tests

- **Each split name, in both languages:** alone, with a hyphen, with a
  plural, after an apostrophe, and after a search for tents, it names its
  product. Its joined form is read as before.
- **Only a plural:** "Send back packages", "Same day packages", "day
  packing list" and "come back packed" get the fallback answer; an English
  word that is not a split name still takes any suffix in a message read
  as Turkish, as "backpackler".
- **After "back":** "back head lamp" is read as "black head lamp".
- **The marker list both ways:** every split name's joined form is a shop
  word of its product, and no other two-word English shop word's is.
- **The end-to-end tests are unchanged** and pass as they are.

## Consequences

- **"head lamp" and "day pack" are read.** After a search for tents,
  "Head lamps under 500" asks for headlamps under 500.
- **A short English message with no English hint no longer names a
  backpack through "back pack" and a suffix:** "Send back packages" gets
  the fallback answer.
- **A Turkish suffix written straight onto a split name is no longer
  read:** "back packler var mı" was a search for backpacks (ADR-0114) and
  gets the fallback answer. With an apostrophe, "back pack'ler", it is
  read.
- **"a 3 day pack list", "every day pack" and "two day packs" are searches
  for backpacks.** A packing list for three days reads as day packs.
- **English text read as Turkish still gives an English word any
  suffix:** "tentative plan" is a search for tents, "bottleneck" for water
  bottles and "coating" for jackets, as before (ADR-0107).
- **The demo-shop README names the split spellings.**

## Alternatives considered

- **The split names without the plural rule.** Measured: "Same day
  packages", "same day packaging", "Which day packages ship?" and "day
  packing list" have no English hint, are read as Turkish, and become
  searches for backpacks. Rejected.
- **Only "head lamp" and "day pack",** the two the probes found. Rejected:
  the other three split names measure the same, and the rule that tells a
  split name from other two-word words covers all six.
- **A list of split names beside the shop words.** Rejected: whether a
  two-word word is a split name follows from the shop words, so a split
  spelling added later needs no second entry.
- **Reading English text with no English hint as English.** It would
  cover "tentative plan" and "bottleneck" as well. Not taken here: it
  changes how every short message is read, no message of the real runs
  needs it, and it would be measured on its own.
- **Reading "bedeli", "bedelsiz" and "bedenn" differently.** Not taken:
  none of them reads a size, and "bedenn" is "beden".
- **Leaving it.** Rejected: "head lamp" is a common spelling, and after a
  search for tents the shop answers "Head lamps under 500" with tents.
