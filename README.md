# Brandcheck

For head offices with many franchise locations that want to know whether each one follows the brand rules. It checks the texts a location publishes, points to the exact words and the rule, and says when there is too little to judge. People decide, not the tool. German and English.

![Overview of twelve fictional locations with the share of texts that had a violation and its range](docs/screenshot.png)

## Quick start

You need [uv](https://docs.astral.sh/uv/getting-started/installation/). It fetches Python 3.12 if necessary.

```bash
git clone https://github.com/jayAInth/brandcheck.git
cd brandcheck
uv sync
uv run brandcheck network demo
```

This needs no key. It shows a fictional network with synthetic texts and saved model answers, and says so.

The website does the same in the browser, without a server. It also opens your own CSV and checks it there (Node 24):

```bash
cd web && npm ci && npm run dev
```

## Check your own network

1. Copy `networks/wendelrad/network.yml` and `brands/wendelrad.yml` and change them. The network file holds locations, offers with their dates, and local exceptions. The brand file holds the rules, each with a reason.
2. Export what the locations published as CSV or JSONL, with the columns `location, channel, date, text` and, if you have them, `id, url, lang`.
3. Check a month. The run is saved, and the next one is compared with it.

```bash
uv run brandcheck network check my-network -c november.csv
uv run brandcheck network show my-network --location kiel
uv run brandcheck network decide my-network 1a2b3c4d5e6f dispute --by "Kim" --reason "Quote of a guest"
uv run brandcheck network message my-network kiel       # a draft, never sent
```

Tone and framing need a model. Any OpenAI-compatible endpoint with `json_schema` output works. Texts are then sent to that endpoint:

```bash
export LLM_BASE_URL=https://api.openai.com/v1 LLM_API_KEY=... LLM_MODEL=...
uv run brandcheck network check my-network -c november.csv --judge
```

If you list public web pages under a location (`pages:`), `uv run brandcheck network fetch my-network -o pages.jsonl` reads them. It respects robots.txt, waits between requests and never opens private addresses. It does not read social networks.

## What it checks

- **Offers and prices** against the head office's list: expired, not released for this location, wrong price or discount.
- **Contact details** against the location record: phone, email, street number, postcode.
- **Required notes and imprint details** that are missing.
- **Names, banned words, form of address, sentence length.**
- **Tone and framing**, by a model. A person has to confirm each of these findings before it counts.

## How it works

```mermaid
flowchart LR
  B[(Brand rules)] --> N[Rules for one location on one day]
  L[(Locations, offers, exceptions)] --> N
  T[Published texts] --> C[Matched by code]
  T --> M[Read by a model]
  N --> C
  N --> M
  M --> Q{Quote is in the text?}
  Q -- no --> X[Dropped and counted]
  Q -- yes --> P[Waits for a person]
  C --> F[Finding: open, with a deadline]
  P -- confirmed --> F
  F --> D[Accepted, disputed, fixed, waived, withdrawn]
  F --> S[Share of texts with a violation, and its range]
```

## Measured results

**The network.** 175 synthetic texts, 103 of them different, from 12 fictional locations in two months. The texts and their known mistakes were written before the network rules. Two small rule changes after the first run did not change these numbers.

| | Found | False alarms |
|---|---|---|
| Rules matched by code | 31 of 32 | 3 |
| Tone and framing, claude-haiku-5-5, 2026-12-30 | 5 of 5 | 0 |

All three false alarms are traps with a legitimate use: a finished offer, a former shop name, a partner's phone number. The miss is a discount written in words. The clean location, the silent one and the one with a valid exception came out right. The author of the rules also wrote the texts, and 5 is a very small number, so expect less on real texts.

**Single texts.** 64 synthetic texts for two brands, half of them held out. On the held-out half, code found 19 of 20 with 3 false alarms, and the model found 12 of 12 with 3 false alarms. Suggested rewrites repaired 5 of 8 held-out texts fully and lost none of 16 listed facts. claude-sonnet-5-6 judged the rewrites, not a person.

```bash
uv run python evals/network.py       # both replay saved answers, no key, also run in CI
uv run python evals/run.py
```

Every mistake is listed in [`evals/network_results.json`](evals/network_results.json) and [`evals/results.json`](evals/results.json).

## Limits

- Text only. Logos, photos, colours and shop visits are out of scope.
- **The API has no login.** It is for local or internal use behind your company's own access control. A location view contains only that location's data, but nothing here checks who is asking.
- It judges what it is given. A location that sends only its best posts looks good.
- Prices only count in sentences with one of your `price_words`. Required notes must appear word for word.
- Posts can contain personal data, and saved runs contain the posts. Decide how long you keep them.
- Findings are hints for people, not legal advice. The notes in the example brands are invented.

## Also in here

| | |
|---|---|
| One text | `uv run brandcheck check text.md --brand wendelrad`, and `review` to accept or reject suggested edits |
| Rules from a document | `uv run brandcheck import guideline.md --id acme --name Acme --out acme.yml`, then `approve`. [Example](examples/brotzeile.draft.yml), made by claude-haiku-5-5 on 2026-12-30 |
| Pull requests | GitHub Action `jayAInth/brandcheck@main` with `files` and `brand`, or the pre-commit hook `brandcheck` |
| HTTP | `BRANDCHECK_NETWORK=my-network uv run brandcheck serve`, docs at `/docs` |
| MCP | `uv run brandcheck mcp`. A writing assistant can check a draft for one location and day before it is published |

[`docs/DECISIONS.md`](docs/DECISIONS.md) explains the main choices, such as why there is no score, no ranking and no vector database.

## Development

```bash
uv run pytest && uv run ruff check && uv run mypy
uv run python scripts/export_web.py      # after changing rules, networks or results
cd web && npm test && npm run build
```

The site is static. For AWS Amplify, set the root directory to `web`. The rest is in `web/amplify.jsonc`.

## Licence

MIT, see [LICENSE](LICENSE).
