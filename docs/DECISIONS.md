# Decisions

## 1. Code checks what code can check, a model reads the rest

A banned word, an expired offer or a wrong phone number does not need judgement. Code finds it every time, for free, with the exact position. Shaming, false safety promises or pressure cannot be matched, so a model reads for those. For a network it reads up to eight texts of one location per request, which made 24 requests for 175 texts.

Rejected: one large prompt for all rules that returns a score from 0 to 100, as the first version of this project did. Nobody can act on "62", and the same text could get a different number the next day.

Price: exact rules are literal. "Our autumn offer is over, thank you" is reported as an expired offer, and "a fifth off" is not recognised as a discount.

## 2. No finding without words that are really in the text

The model has to copy the passage. `locate` in `judge.py` looks for it and allows only line breaks and quote marks to differ. If it is not there, the finding is dropped and counted in the report. This proves that the quote exists, not that the finding is right.

The model also says how sure it is, as a word and not as a percentage, because nothing here is calibrated. In the evaluation 25 of 28 "high" and 11 of 12 "medium" findings were right, so the label hardly separates good from bad. Do not filter on it.

## 3. No vector database

The judgement rules of one brand are well under a thousand words and fit into every request. Retrieval would add a service and a way to fail silently: a rule that is not retrieved is not checked, and nobody notices.

When to change this: when the judgement rules of one brand no longer fit comfortably. Splitting them into two calls would come first, because that still checks every rule.

## 4. A missing check is never a pass

"Nothing checked", "not enough data" and "no violations found" are three different answers, and the report never mixes them. It also names channels without content, rows that could not be read and pages that robots.txt closed. Without a model it says that tone was not checked. Saved answers are marked with model and date.

Rejected: a mock model that returns plausible findings in demo mode. It looks better and teaches the reader something false.

## 5. A share with its range, not a score and not a ranking

A location that publishes a lot collects more findings than a silent one, so counts say little. The report shows the share of texts with a confirmed violation and its 95% range (Wilson). With 1 of 8 texts that range is 2% to 47%, which is the honest answer. A trend is only named if the range of the difference does not include zero (Newcombe), and not at all if the rules changed in between.

The status follows from three numbers in `network.yml`: how many texts, how many words, and the share from which violations count as frequent. "Frequent" needs even the low end of the range to be above it.

Limits: the range assumes that the texts are a fair sample. If a location sends only its best posts, no formula helps. And 12 locations with 2 months each are 12 chances to see a "clear" change that is luck.

Rejected: weights per severity that add up to one figure per location. It would hide exactly the choices that a franchise owner has a right to argue about.

## 6. People decide, and the history cannot be rewritten

A finding can cost a small business money, so it is a question until somebody answers it. Each one has evidence, rule, reason, state and deadline. A location can dispute it, which stops the clock. A waiver needs a name, a reason and an end date, and ends by itself. The state is not stored: it is replayed from an append-only log, so there is no state without a history.

What a model found needs a named person to confirm it. Until then it counts in no number and appears in no message. The tool drafts messages but cannot send them, and it knows no penalties.

The same idea holds for suggested edits: a rewrite is offered only if the rules pass on the edited text, numbers, links and names are unchanged, and a second model call finds no changed fact. That is not enough by itself. In the evaluation 3 of 8 texts were still not fully repaired.

The log is a text file. It protects against mistakes, not against somebody who edits the file. If decisions have legal weight, keep it in a system that records who wrote what.

## 7. The head office owns the rules

A region or location can add rules and tighten them. It can loosen one only if the head office marked it as `adjustable`, and then with a reason, an approver and, if wanted, an end date. The network file is refused if a change breaks this, including the quiet ways: a lower severity, one more accepted wording, one more exception.

Rules drafted by a model from a guideline document are not enforced until a person approves each one next to the sentence it came from.

## 8. Two implementations of the matching, one set of fixtures

The website checks files without uploading them, so the matching exists in Python and in TypeScript. Both must pass the hand-written cases in `fixtures/rules.json`. TypeScript must also give the same findings, ranges, deadlines and messages as Python in `fixtures/parity.json` and `fixtures/network.json`, many of them random mixtures of awkward pieces.

Rejected: Python in the browser through WebAssembly, which is a download of several megabytes for a text field. Also rejected: free regular expressions as a rule type, because the two languages disagree on what they mean.

Details that cost time: Python counts code points and the browser counts UTF-16 units, so positions differ after an emoji. German umlauts can arrive as two characters. CMS text contains invisible soft hyphens.

## What was left out on purpose

- **Logins.** The API has none. A login built for a demo is worse than none, because somebody will trust it. Put your own access control in front, also for who may open which location. The code only guarantees that a location view contains nothing about other locations, and a test checks that.
- **Social networks.** Their posts sit behind logins and terms of use. Export them and check the file.
- **Images and shop visits.** Text only.
