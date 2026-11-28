# Functional specification

## Purpose and learner

JLPT Bun Dojo helps one self-hosting beginner actively produce Japanese around JLPT
N5 material. The learner receives meaning in Italian or English, writes Japanese
without choices, and sees verifiable local observations separately from model advice.
It is practice software, not an official certification or a complete N5 syllabus.

## User flows

1. **Free practice:** choose prompt language and optional grammar category. Use a
   reviewed local sentence, or request an AI sentence at easy, standard, or challenging
   difficulty. Easy is short/single-clause; standard is natural; challenging combines
   two N5 ideas while remaining in local scope.
   An optional Italian or English goal in new or targeted practice selects a compatible reviewed
   sentence or generates one on demand.
   The browser previews an editable interpretation before starting. A particle goal defaults
   to four or five occurrences in one sentence with repetitions allowed. A distinct-particle
   goal requires a different form for every occurrence. A こ・そ・あ・ど goal requires a
   demonstrative. Learners can combine the two focuses.
2. **Answer:** enter 1–500 Japanese characters. Optionally reveal one to three reference
   translations. After a rejected first verdict, submit one revised answer for feedback.
   Repeating a submission returns the stored verdict for that attempt.
3. **Feedback:** see separate verdicts for translation correctness/naturalness and practice of the target structure, four 0–100 AI dimensions, deterministic findings,
   a priority fragment and minimal edit with a contextual reason, explained valid variants,
   and next review time. Meaning errors restate the intended meaning. Optional style and
   ambiguous source prompts are called out separately.
   Retry the same sentence with the first result visible, or request a different sentence
   with the same grammar point and any confirmed practice goal.
4. **Due review:** receive the earliest sentence whose review is due. A scored attempt
   updates its schedule.
5. **Cram:** receive the earliest scheduled sentence regardless of due time. The attempt
   is recorded but leaves the schedule unchanged.
6. **History:** inspect the latest 100 attempts.
7. **Grammar journal:** inspect unresolved or resolved observations grouped by grammar
   point and mark an entry revisited.
8. **Progress:** view attempts, due count, per-grammar success, source metadata, cached
   MCP evidence, and radar axes for grammar, vocabulary, register, coverage,
   independence, and scheduled-review recall.
9. **Targeted practice:** enable MCP, synchronize, then generate from locally admitted
   Bunpro/WaniKani weaknesses. Empty, unavailable, or out-of-scope results produce an
   explicit recoverable error.
10. **Settings:** select interface/prompt language, category, independent generation and
    evaluation providers/models/temperatures/token limits, compatible endpoint, keys,
    and MCP enablement. Blank key inputs retain existing server-side secrets.

## Behavior and edge cases

- Reviewed prompts can be filtered by category; missing filters/reviews return no exercise.
- A missing IT/EN translation is generated from the stored Japanese reference.
- AI generation is valid only for free or targeted modes. Targeted mode without a goal always generates.
- Every reference in focused practice must satisfy the confirmed goal. Synchronized,
  compatible N5 weaknesses are optional in focused practice. Feedback reports whether the
  answer met the goal separately from translation acceptance.
- A practice session remains active as the learner requests another sentence and after
  reload in the same tab. Ending the session or successfully starting practice with a
  different goal saves the previous summary. The tab retains summaries across reload
  and clears them on sign-out.
- The first-try score counts each sentence ID once, when it receives its first valid
  verdict. Skips and provider failures contribute no verdict. The percentage rounds to
  the nearest whole number. The summary tracks final correctness and target use
  independently, using the revision verdict when available for the exercise that
  supplied the first verdict. It also counts evaluated sentences with a revealed hint,
  correct sentences without hints, and recoveries on the second attempt. A recurring
  example requires the same deterministic error on first answers to at least two
  distinct sentences. Pre-existing summaries retain their original counters.
- Wrong prompt language, out-of-scope references, or absent required weakness targets are retried;
  final failure saves no generated exercise.
- A deterministic error can reject an answer the model accepted. Scope observations cannot.
- Revealing a hint caps scheduling quality at 2, even if the client omits that fact later.
- Translating a review prompt preserves its original sentence and schedule.
- Browser operations are serialized; failed requests preserve the current draft.
  An accepted first answer or an evaluated revision stays read-only until the next exercise.
- MCP synchronization saves edited settings first and reports partial source failures.
- Failed provider evaluation saves no attempt. A completed answer is idempotent.
- Correction attempts are recorded separately in history. The first answer determines the
  review schedule, journal entry, progress totals, and focused-session answer counts.
- Password authentication is optional. Public demo mode exposes practice while blocking
  settings mutation, MCP sync, history, journal, and aggregate statistics.

## Non-functional requirements

- Local-first and offline-capable with a local model after installation; no runtime
  dictionary service, telemetry, CDN, or remote font.
- One trusted learner and one worker/replica; not multi-tenant.
- SQLite persistence, additive migrations, idempotent seed/import, and preserved history.
- Bounded input/provider/MCP data, fail-closed structured AI output, same-origin browser
  access, secret redaction, and hardened container deployment. See [security](../SECURITY.md).
- Italian and English UI/prompt parity; keyboard-visible focus and Japanese text input.
- Attributed, locally stored corpus data. See [data sources](../DATA_SOURCES.md).

## Non-goals

- Official JLPT certification, exhaustive N5 coverage, or proof that an absent term is wrong.
- Multi-user accounts, tenant isolation, distributed sessions, or horizontal scaling.
- Autonomous dictionary downloads, model tool use, or AI-authored deterministic errors.
- Grammar parsing comprehensive enough to certify arbitrary Japanese.

## To confirm

- No product roadmap or required browser support matrix is documented.
- The intended policy for pruning generated exercises and expired sessions is undocumented.
