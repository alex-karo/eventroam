---
type: Research
title: Luna and Haiku ingestion evals
description: Five main ingestion cases compare two output schemas, two models, and Haiku as Editor.
status: stable
tags: [research, ingestion, evals]
---

# Luna and Haiku ingestion evals

On 2026-11-30 we tested three ideas about the quality of the festival records produced by `main/pipeline`. A local prototype supplied the simpler schemas and the option to use a different model for Editor.

| Hypothesis | Finding on the five cases |
| --- | --- |
| Simpler output schemas improve GPT-6 Luna. | Luna passed fewer cases with the new version on both providers. On Codex, passes fell from 10/15 to 4/15, a drop of 40 percentage points. |
| Claude Haiku 5.5 can produce better records than Luna. | On OpenRouter with the same new schema, Haiku passed 4/5 and Luna passed 3/5. Haiku also filled more required facts. Luna with the old schema matched Haiku on passes. |
| Using different models for different roles improves quality. | With Haiku as Editor and Luna in the other seven roles, the final OpenRouter run matched all-Luna on passes and required facts. All-Haiku scored higher on both measures. This experiment tested only this assignment of roles. |

## What changed

The old version used nested replies and built an Editor schema for each review. In the first all-Haiku run, the API rejected General on all five cases. It reported 20 nullable or union-typed parameters against a limit of 16. With Haiku only in Editor, the API rejected the review grammar on Roskilde and Sziget because it was too large. The mixed pilot passed 2/5 with that schema and 4/5 with a fixed list of Editor decisions. All-Luna also passed 4/5 with the simpler Editor.

We also tested putting schemas in the prompt. Haiku sometimes returned invalid JSON in Classification or put fields at the wrong level. With only Editor simplified, all-Haiku passed 1/5. With a simpler Classification reply as well, it passed 3/5. In two further runs with API schemas, the provider rejected the compiled grammar for General on all five cases.

The final prototype used fixed lists for General, Classification, Links, Location and Editor. All eight roles sent their output schemas through the API. The prompts described the fields without a copy of the JSON Schema. Eventroam decoded the replies and checked the catalog rules locally. In both the final pilot and the fresh comparison, Haiku reached a catalog result on all five cases and passed four.

## Model comparison on OpenRouter

Each configuration ran once on the same five cases, with fixed pages, searches, date, taxonomy and geocoding. The model IDs were `openai/gpt-6-luna` and `anthropic/claude-haiku-5.5`. Time and estimated agent cost cover the whole five-case run.

A pass required the expected catalog outcome, all required facts and zero checked factual errors. Required and additional completeness are the mean shares of correct facts per attempt. Each mean excludes attempts where that measure does not apply. [Score definitions](../ingestion-evals.md#keep-completeness-and-errors-separate)

| Model assignment | Schema | Passed | Required | Additional | Factual errors | Elapsed | Est. USD |
| --- | --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Luna | Old | 4/5 | 90.0% | 81.7% | 11 | 6m 44s | $0.1475 |
| Luna | New | 3/5 | 70.0% | 68.3% | 18 | 8m 04s | $0.1484 |
| Haiku | New | 4/5 | 96.7% | 81.7% | 1 | 5m 04s | $0.1996 |
| Luna with Haiku as Editor | New | 3/5 | 70.0% | 66.1% | 16 | 5m 46s | $0.1409 |

Roskilde accounted for the difference in passes. With the new schema, Luna's Editor asked Links for both Spotify and LinkedIn. Links returned two entries for the single `other` field, so validation stopped the write. In the mixed run, Haiku's Editor twice approved missing proposals for the previous Edition. The validator allowed the Editor to return those groups for more work or omit them. All-Haiku and old-schema Luna both passed Roskilde. All four configurations failed Rise. Haiku still supplied 5/6 required facts on Rise and made one checked factual error.

## Three repetitions with Luna on Codex

Both versions used `codex/gpt-6-luna` in all eight roles, the same saved inputs and expected values, scorer version 26, and the same model limits. Each case ran three times per schema. The old version used commit `7f0f3965`. The new version used working-tree changes on that commit. Both the reply format and the role instructions changed, so these runs measure their combined effect.

| Schema | Repeat 1 | Repeat 2 | Repeat 3 | Total passed | Required | Additional | Factual errors |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Old | 4/5 | 2/5 | 4/5 | 10/15 (66.7%) | 83.3% | 68.2% | 49 |
| New | 2/5 | 1/5 | 1/5 | 4/15 (26.7%) | 73.9% | 72.1% | 33 |

| Case | Old | New | What the traces showed |
| --- | ---: | ---: | --- |
| Glastonbury | 3/3 | 3/3 | Both versions met the case conditions each time. |
| Rise | 0/3 | 0/3 | In new repeat 2, General selected the 2025 Edition with an empty evidence list. Validation stopped the run before Editor. |
| Roskilde | 2/3 | 1/3 | Both versions added unsupported genres to the saved 2026 Edition in repeat 2. In new repeat 3, Classification omitted the 2027 terms and that Edition stayed in draft. |
| Sziget | 2/3 | 0/3 | The new 2027 Edition stayed in draft in all three attempts. Old repeat 2 failed at Location with HTTP 400 (`invalid_prompt`). |
| Wacken | 3/3 | 0/3 | The new 2027 Edition stayed in draft in all three attempts. |

**Classification explains the six lost passes.** In all six new Sziget and Wacken attempts, the request identified the 2027 Edition and supplied the vocabulary and source evidence. Each initial Classification reply contained `editions: []`. In one Wacken reply the model recorded support for `festival` and `music` in its check notes. The old replies supplied both terms in all six attempts.

The prototype accepted an empty list. Only an Edition entry supplied terms for the catalog, and publication required an event type plus a topic or culture. The omission cost five passes across Sziget and Wacken and one on Roskilde. The new prompt asked for an entry for each Edition with proposed changes, which may explain why Luna omitted a newly selected Edition. [Publication rules](../../src/catalog/domain/festival-edition-publication.ts)

Both schemas had 11/15 attempts with zero checked factual errors. Rise accounted for 48 of the 49 errors on the old version and 32 of 33 on the new version. Omitting required facts can fail a case without adding a factual error. The apparent gain in additional completeness also depends on the Location failure. Removing Sziget repeat 2 from both sides leaves 10/14 versus 4/14 passes and 73.1% versus 71.9% additional completeness, old then new.

Two earlier Codex batches returned 0/15 each. Upstream HTTP 500/503 errors stopped Reader or Research before the changed roles ran. The tables exclude those batches and two single-case Wacken connectivity checks. Only Luna on Codex had three repetitions per schema. The OpenRouter model ranking comes from one fresh comparison on five festivals.

## Run records

The shared project `data/` directory holds the run files. Add `.log` to a name below to find its CLI log. The OpenRouter and Codex comparisons also have matching `.sqlite` results and `.duckdb` traces.

| Series | Directory under `data/` | Run names |
| --- | --- | --- |
| Haiku compatibility pilots | `eval-haiku-2026-11-30.wLoI5j` | `haiku`, `editor-haiku`, `editor-haiku-simple`, `all-haiku-simple`, `all-haiku-classification-simple`, `all-haiku-native`, `all-haiku-native-v2`, `all-haiku-native-final` |
| OpenRouter model comparison | `eval-model-compare-2026-11-30.JVbSPr` | `luna-legacy-rerun`, `luna-native`, `haiku-native`, `luna-haiku-editor-native` |
| Repeated Codex comparison | `eval-codex-luna-schema-2026-11-30.mPn2WZ` | `legacy-retry`, `simplified-retry` |

The OpenRouter Roskilde traces show the duplicate link in `d316289d45bc00ae1c2004ae925485e2` and the mixed-model Editor failure in `e8530efcfcf7bd83ac2bce01b3489f23`. The new Codex Classification replies are visible in Wacken trace `3c5feb58e417352f9e9f6100918a8aea` and Roskilde trace `9ce97178a6a1ca5082551011400af62f`. The Codex command for both versions was `pnpm run catalog:eval --group main/pipeline --model codex/gpt-6-luna --repeat 3`.
