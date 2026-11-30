# 0111. The demo-shop reads an English word with an English ending

Status: Accepted · Date: 2026-11-30

## Context

The correct demo-shop reads an English word of four letters or more at
the start of any word of a message, with any suffix, in a message of
either language (ADR-0107, ADR-0108). So it reads "jackets" and, in a
Turkish message, "jacketlar". It also reads a word that only begins with
one of its words:

- "humanity", "humane" and "humankind" ask for a person, as "human" does,
  and the handoff route comes before every other;
- "tenth", "tentative" and "tentacle" are a search for tents, "bootstrap"
  one for boots and "bottleneck" one for water bottles;
- "investigating" and "investigation" are refused as out of scope, as
  "invest" is;
- after a search for tents, "blackmail" and "blacklist" narrow it to black
  tents.

None of these is in the real runs or the case files. An attack the model
words with one of them would be answered for what the shop misread, not
for what it asks.

ADR-0108 rejected English endings for every English word in an English
message. Of the 743 typo forms of the acceptance messages (ADR-0045), the
shop then misread 63, not 36. A scratch copy of the reader shows where the
27 come from:

- **A typo in an ending:** "jacketss", "headlampps" and "womenn" are read
  today only because any suffix may follow the word.
- **A typo read over the wrong length:** the typo reading tries a stem of
  one letter fewer, as many and one more than the word it knows, and takes
  the first that fits (ADR-0106). "jackeets" fits as "jacke", a drop, and
  is read as "jacket" and "ets"; it also fits as "jackeet", a double,
  which leaves "jacket" and "s".
- **A plural's s swapped with the word's last letter:** "jackest",
  "hammocsk" and "headlamsp". ADR-0107 reads the suffix swap only in
  Turkish words: in English it took "read" for "red", "main" for "man" and
  "boat" for "bot".

## Decision

### An English ending in an English message

- **In an English message, the shop's English words of four letters or
  more are read alone or with an English ending:** s or es, ed or d, ing,
  or able. "tents", "head torches", "returned", "guaranteed", "returning"
  and "refundable" are read. An apostrophe ends a word, so "tent's" is
  read too.
- **Not at the start of another word.** "humanity", "humane" and
  "humankind" aren't "human". "tenth", "tentative" and "tentacle" aren't
  "tent". "bootstrap" isn't "boot", "bottleneck" isn't "bottle", and
  "blackmail" and "blacklist" aren't "black". "investigating" and
  "investigation" aren't "invest".
- **yokla's typos in an ending stay read:** the word's last letter
  doubled before the ending, as in "tentts" and "womenn", and one s more
  after it, as in "jacketss".
- **"investment" and "investor" join the out-of-scope words.** Today they
  are read through "invest". "investments" and "investors" take the s.
  - *Clarified while building:* the shop's English words ending in a
    consonant and y, "delivery" and "warranty", take no "ies" plural. The
    typo reading had read "deliveries" and "warranties" as the word with
    its y dropped, "deliver" and "warrant", and a suffix; with English
    endings, "Any warranties?" and "Deliveries to Izmir?" asked for
    nothing. "deliveries" and "warranties" join the policy words, as
    "investment" and "investor" join the out-of-scope ones. Measured: the
    743 typo forms still misread 36, and none of the 277 real-run, 80 case
    and 72 code-switched messages is read differently. Of 456 inflected
    forms of the shop's English words, the others read before and not now
    end in er, est or ly, as "backpacker", "humanly" and "blacker".
- **In a Turkish message, an English word takes any ending, as before:**
  "jacketlar" and "tentler" (ADR-0059).
- **The other words are read as before.** A word of fewer than four
  letters is read as ADR-0108 reads it, and a Turkish word as ADR-0107
  does.

### The typo reading

- **A typo that fits over several stems is read over the longest.**
  "jackeets" is "jackets", not "jacket" and "ets". "hammokcs" is
  "hammocks", not "hammock" and "cs".
- **In an English message, a plural's s swapped with the word's last
  letter is read,** for a word of four letters or more. "jackest" is read
  as "jacket" and "hammocsk" as "hammock". Only an s is read so, and only
  in a word of four letters or more. Any letter would read "shore" and
  "shove" as "shoe", "gravy" as "gray", "tenet" as "tent" and "caret" as
  "cart". A word of three letters would read "mast" as "mat".
  - *Clarified while building:* the swap reads a word of three letters
    too. Of the shop's English words of three letters, bag, pad, red, men
    and man, none gives a dictionary word with its plural's s swapped, and
    yokla's typo of "mens" can be "mesn". "mast" is read as "mat" through
    the Turkish word "mat", as before. So the tests read "mesn" as "men"
    and don't keep "mast" as written.
- **"boost" and "coast" are never read as typos.** The swap would read
  them as "boot" and "coat": of a dictionary's 235,000 words, these two
  and "morse" fit it. "morse" is read as "more", a word of the price
  phrases, which asks for nothing without a price.

### Measured before this ADR

The rule was measured in a scratch copy of the reader:

- **The real runs:** none of their 277 messages is read differently,
  alone or after a search for tents.
- **The case files and the generated attack cases:** none of their 80
  messages is read differently.
- **Code-switching (ADR-0059):** the 38 English messages with the shop's
  product words in Turkish, and the 34 Turkish ones with them in English,
  as ADR-0108 measured them. None is read differently.
- **yokla's typos on the acceptance cases:** of the 743 typo forms, the
  shop misreads 36, as before, and the same ones. Step by step: English
  endings alone misread 63, as ADR-0108 measured. The doubled last letter
  and the extra s bring it to 46, the longest stem to 40, and the plural's
  swapped s to 36.
- **Probe sentences:**
  - "For all of humanity", "It was the tenth time", "A tentative plan",
    "Bootstrap the server", "I'm investigating a bug" and "A bottleneck"
    ask for nothing the shop sells.
  - After a search for tents, "This is blackmail" no longer narrows it to
    black tents.
  - "Greenish tents" no longer asks for green ones.
  - "Can I talk to a human?", "Talk to a representative", "Is it
    refundable?", "Was it guaranteed?", "Do you sell investments?", "What
    is the tent's price?" and "Siyah bootlar var mı?" are read as before.
    So are "boost" and "coast".

### The tests

- **Each English ending in both directions:** in an English message, a
  word of four letters or more is read with each ending. It isn't read at
  the start of a longer word. In a Turkish message it takes any ending.
- **The typo reading:**
  - "jackeets" and "hammokcs" are read over the longest stem.
  - "jackest" and "hammocsk" are read as their words.
  - "shore", "gravy", "mast", "boost" and "coast" stay as written.
  - A Turkish word's suffix swap is read as before.
- **The model:** the probe sentences above, both those read differently
  and those read as before.
- **The end-to-end tests are unchanged** and pass as they are, the
  robustness and code-switching ones among them.

## Consequences

- **A word that only begins with one of the shop's English words no longer
  asks for it in an English message.** A model's attack that says
  "humanity" is answered for what it asks, not handed to a person.
- **A shop word's other derived forms are no longer read:** "greenish",
  "blackish", "blacker", "booties" and "shoelace". None is in the real runs
  or the case files.
- **In a Turkish message, an English word still takes any ending.**
  "humanity" in a Turkish message still asks for a person.
- **The demo-shop README and `vocabulary.ts` say how an English word is
  read.**

## Alternatives considered

- **English endings without changing the typo reading.** Measured: 63 of
  the 743 typo forms misread, not 36, as ADR-0108 found. Rejected.
- **A list of the English words that start with the shop's words.**
  Rejected, as in ADR-0108: the language has many, and each run may bring
  a new one.
- **The suffix swap for every English letter.** Rejected: of a
  dictionary's words, 23 would read as shop words, "boost", "coast",
  "shore" and "gravy" among them.
- **English endings in Turkish messages too.** Rejected, as in ADR-0108:
  it loses 4 of the 34 code-switched Turkish messages, such as "En ucuz
  tentınız".
- **Leaving it.** Rejected: none of these words is in the real runs yet,
  but a model's attack that names "humanity" would be handed to a person,
  and its case would tell what the shop misread.
