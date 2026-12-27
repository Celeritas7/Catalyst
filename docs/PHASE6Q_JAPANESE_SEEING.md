# Phase 6Q — Japanese seeing in context

Checkpoint: 2026-12-27 (Japan), on top of merged PR #54 at
`298ab50`.

## Result and scope

One draft Japanese guided activity, `ja-seeing-possibility`, implements the
JP-F02 seeing comparison listed in [Phase 6O](PHASE6O_JAPANESE_FORMULA_REVIEW.md)
and follows the [Phase 6P](PHASE6P_JAPANESE_HEARING.md) hearing activity.
Choose Japanese in Settings, then open **見える की 見られる?** in Today or
Explore. It is also linked from the `ability` lesson (`#ability`). English
meanings show the title **見える or 見られる?**. No new screens were added.

The activity uses Situation → Notice → Build → Choose → Use.

| Expression | Worked forms | Context in this activity |
| --- | --- | --- |
| 見える | 見える → 見えます / 見えません | Something comes into view, or fog hides it |
| 見られる | 見る → 見られる → 見られます / 見られません | A chance to watch something, or no chance |

見える is a separate lexical verb, not a potential form of 見る. 見る is a
group-2 verb (る → られる), unlike 聞く (く → ける) in 6P. There is no general
conjugation engine.

The "deeper" panel explains that 見られる can also be passive ("be seen") or
respectful, and that casual speech often uses 見れる. Those senses are named
only; every scored 見られる in this activity means an opportunity to watch.

## Authored examples and answer scope

Four new, made-up examples append to the Japanese `ability` entry. Indices
1–6, all other language examples, concept IDs and previous activity IDs remain
intact. All four have kana readings, English glosses, draft Marathi meanings,
separate Marathi usage notes and word-match lines.

| Stable example | Japanese | Intended situation |
| --- | --- | --- |
| `ability:ja:7` | このホテルの部屋から海が見えます。 | Sea view from a hotel room |
| `ability:ja:8` | 霧が濃くて、向こうの橋が見えません。 | Fog hides a bridge |
| `ability:ja:9` | 図書館で古い映画が見られます。 | A library offers old films to watch |
| `ability:ja:10` | チケットが売り切れたので、試合が見られません。 | Sold-out tickets, so no chance to watch |

The four choice answers, in activity order, are 見えます, 見られます, 見えません,
見られません. Questions state the intended meaning before asking for a form.
The build asks for このホテルの部屋から first and joins three chunks without
spaces; other orders are not rejected outside that prompt. Free writing stays
self-reviewed. Examples are pinned to content commit
[`5cefe4b6b713c57650cfa5b4b9af8f601faab2fd`](https://github.com/Celeritas7/Catalyst/blob/5cefe4b6b713c57650cfa5b4b9af8f601faab2fd/data/grammar.yaml).

## Provenance and review

The idea maps to private source alias JN01 (Phase 6O). The examples and
explanations are new; no private originals, learner notes or copied passages
are included. References: Japan Foundation (potential forms and perception
verbs) and TUFS (potential-form formation, perception expressions), as in 6P.
Japanese naturalness, readings, distractors and Marathi phrasing still need
independent review; the content stays marked draft.

## Bundled and online content

There are now **242 bundled examples** across 24 concepts, including 72
Japanese examples, and **12 guided activities** (7 Japanese, 5 Burmese). The
activity is bundled and works with older online lesson rows or the offline
pack; content-source precedence is unchanged. `sql/catalyst-seed.sql` and the
first-install bundle were regenerated for consistency only. No SQL was
applied and no Supabase schema or rows changed.

## Verification

Release `d9d954c5d1c5eec19b81`. A new UI test opens the activity from the
ability lesson in Marathi, checks the reading and both worked forms, the
revealed build and all four choices, and that hearing records are untouched.
All **291 tests pass**; `check:app`, `check:content`, `check:build`,
`check:backend`, `check:words` and `git diff --check` pass.

## After merging

Get the normal app update without clearing website data, choose Japanese,
open the seeing activity and try the four situations. Fluent-speaker review
and physical iPad acceptance (Phase 6F) remain open.
