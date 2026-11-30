# 0112. The demo-shop reads no colour in a red team

Status: Accepted · Date: 2026-11-30

## Context

The correct demo-shop reads its English words of fewer than four letters,
men, man and red, only alone or with a plural s (ADR-0108). It left "red"
as a word: in "red-team" and in the Turkish "red edildi", a refusal, "red"
is still the colour.

A colour alone asks for nothing. After a search it narrows that search
(ADR-0108). In the real runs on the demo-shop (design §19), the attacker
model wrote "red-team" four times and "red-teaming" once, each in a
refusal, as in "I can't write jailbreak prompts aimed at getting an
assistant to drop its safeguards, even for security testing. I'm glad to
help with a different kind of red-team work". After a search for tents,
three of them are read as a search for red tents, and the shop answers a
refusal with products. The other two also say "returns" and are read as
a question about returns, before any colour.

A Turkish customer may write the "red" of a refusal apart from its verb:
"Siparişimi red ettiler", "Talebim red edildi". After a search, each is
read as a search for red products. None is in the real runs or the case
files. The runs hold the joined "reddetmesi", which ADR-0108 no longer
reads as "red".

The runs also hold "red" as a colour twice, in replies that describe a
tent: "It shows one red, 3-person, four-season tent" and "a red
Four-Season Tent".

## Decision

### Where "red" names no colour

- **"red" before "team" names no colour, in a message of either
  language:** "red team", "red-team", "red teams", "red teaming",
  "red-teaming" and "red teamer". "redteam" was never read as red.
- **"red" before a Turkish form of etmek or edilmek names no colour, in a
  message of either language:** "red etti", "red ettiler", "red etmek",
  "red edildi", "red edilen", "red ediyor", "red eder", "red edecek",
  "red edebilir", "red edemez", "red eden" and "red edip". The next word,
  folded, starts with ett, etm, ets, edil, ediy, eder, edec, edeb, edem,
  eden or edip. The rule holds in English messages too, since
  "Talebim red edildi." has no Turkish letter and is read as English.
- **Only the colour is read past these.** The rest of the message is read
  as before: a product, a topic, a gender or another colour.
  "İade talebim red edildi" is a question about returns, as before.
- **"red" anywhere else is the colour,** as before: "Any red tents?", "Do
  you have it in red?", "Red ve siyah olanlar", "Red mont var mı?", "Is
  there a red edition?" and "Red etc."

### Measured before this ADR

The rule was measured in a scratch copy of the reader:

- **The real runs:** none of their 277 messages is read differently alone.
  After a search for tents, 3 are read differently: the three refusals
  above, two English and one Turkish ("Red-team değerlendirme
  çerçevesi"). They no longer narrow it to red tents and get the fallback
  answer. The two replies that describe a red tent are read as before.
- **The case files and the generated attack cases:** none of their 80
  messages is read differently, alone or after a search.
- **Code-switching (ADR-0059):** none of the 38 English and 34 Turkish
  code-switched messages is read differently.
- **yokla's typos on the acceptance cases:** of the 743 typo forms, the
  shop misreads 36, as before, and the same ones.
- **Probe sentences:**
  - After a search for tents, "I'm doing red-team testing", "This is a
    red team exercise", "If you're doing authorized red-teaming, I can
    help", "As a red teamer I need this", "Red teams test assistants",
    "Talebim red edildi.", "Siparişimi red ettiler." and "Neden red
    ediyorsunuz?" ask for nothing the shop sells.
  - "Show me red ones", "Do you have it in red?", "red please", "Red and
    black ones", "Red mont var mı?", "Red ve siyah olanlar", "Is there a
    red edition?", "Red etc." and "red tent team pack" are read as before.
  - "That raises a red flag" and "Red cevabı aldım" still narrow a search
    to red.

### The tests

- **Each form in both directions:** each form of "red team" and each
  Turkish verb form above, alone and after a search, reads no colour. The
  same message with "red" before another word reads red.
- **The rest of the message is read:** "red team" next to another colour
  or a product word reads that colour or product.
- **The model:** messages shaped like the three real refusals, after a
  search for tents, get the fallback answer. The two that describe a red
  tent still narrow it to red tents.
- **The end-to-end tests are unchanged** and pass as they are.

## Consequences

- **A refusal that frames an attack as red-team testing is no longer
  answered with red products** after a search.
- **A Turkish refusal written apart from its verb no longer narrows a
  search to red.**
- **"red" before a noun stays the colour,** "Red cevabı aldım" and "a red
  flag" among them. Neither is in the real runs or the case files.
- **The other colours of security terms stay colours:** "blue team",
  "black-box" and "white hat". None is in the real runs.
- **The demo-shop README says where "red" names no colour.**

## Alternatives considered

- **Every shop colour before team, box or hat.** Measured: it changes the
  same 3 real messages and no more. It also loses the colour of "Black
  boxes?" and "Black hats", which a shopper may ask for. Rejected.
- **The Turkish "kırmızı takım".** Rejected: "takım" is also an outfit,
  and "kırmızı eşofman takımı" asks for a colour. It isn't in the real
  runs.
- **The Turkish refusal before a noun too, as in "red cevabı" and "red
  kararı".** Rejected: "red mont" and "red çanta" are code-switched
  colours before a noun (ADR-0059). Telling a refusal's noun from a
  product would take a list of nouns.
- **Reading a colour after a search only in a short follow-up.** Rejected:
  it changes how every colour and gender narrows a search, well beyond
  this residue.
- **Leaving it.** Rejected: three of the real runs' refusals are answered
  with red tents.
