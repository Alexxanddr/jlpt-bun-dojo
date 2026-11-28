# Independent evaluations

Unit tests mock model output, so they prove contracts and orchestration rather than
linguistic quality. `evals/golden.json` is the initial model/rewrite comparison set.
Each entry states provenance: `derived` means an existing test or seed fixes the
expectation; `proposal` is explicitly a proposed quality check.

## Running the deterministic set

No new runner is needed. `make check` executes the same public functions and API flows
used by derived cases. A rewrite should deserialize `evals/golden.json`, run each
`deterministic` or `sm2` case, and compare required/forbidden finding codes or exact
state. Generation cases assert language, schema, local scope, same-meaning references,
and target inclusion rather than exact prose.

## Running live model comparisons

Use a disposable database and your own provider credentials. For every evaluation case:
record provider/model/settings, raw structured result, final accepted value, local
findings, latency, and error code. Pass criteria:

- schema validity is 100%; no free-text fallback or extra fields;
- deterministic expected/forbidden codes match exactly;
- a deterministic hard error is never finally accepted;
- scope-only findings are never described as proof of bad Japanese;
- explanations/suggestions use the requested source language;
- generated references are Japanese, express the prompt, stay within local membership,
  and include a selected weakness when required.

Human review is required for semantic equivalence and usefulness. Do not turn proposed
cases into deterministic product rules without reviewed evidence.

## Rewrite gate

A rewrite passes the behavioral baseline when all derived golden cases, the existing
test suite's equivalent contracts, migrations/seed counts, security boundary tests,
and both locale-key sets pass. Live model scores may vary; compare constraint pass rate
and human judgments, not byte-for-byte text.

## Browser regression checks

`npm ci`, `npx playwright install chromium`, then `make check-ui` exercise the real
frontend with controlled API responses. Coverage includes delayed/error responses,
mode transitions, settings and partial MCP sync, login/session/logout, bilingual
feedback and responsive layouts. Use `PLAYWRIGHT_CHANNEL=chrome make check-ui` to
run against installed Chrome. These tests complement API tests; they do not replace
live integration checks or human review of model output.

## Comparing two grader revisions

The frozen synthetic corpus in `evals/grading-pairs.json` contains 19 answers in both
Italian and English (38 judgments per run). It stores the source prompts and Japanese
references directly. The destination contrast accepts 学校に行きます and 学校へ行きます
for “Vado a scuola” / “I go to school”. 学校から行きます makes the school the origin.
Other contrasts cover polarity, past tense, time, location, count, demonstratives
with an explicit viewpoint, and a repeated particle. For the polite request and
the destination, `uses_target` distinguishes practicing the named construction from
conveying the intended meaning. Both kinds of valid translation count as valid. Each result records the product’s
`uses_target` verdict alongside the expected label when available.

Every contrast currently has `label_status: proposed`. Before marking a contrast
`reviewed`, have a person competent in Japanese verify both prompt languages,
references, every answer label and its rationale. Record the reviewer's attribution
and review date with the contrast. Until then, treat disagreement as a case to
inspect. The unit test uses a mock provider and supplies no linguistic judgments.

The runner seeds a temporary SQLite database, inserts a cram exercise for each
answer and calls the product's answer handler, including its provider, local checks
and final decision. The versioned profile in `evals/grading-config.json` fixes
the local endpoint, model ID, temperature and token limit. Run the same model
file, quantization and inference server build on that endpoint throughout both runs.
Record those identifiers alongside the reports; a model alias alone cannot pin weights.

From the candidate repository root with committed product changes, run:

```sh
baseline_dir=$(mktemp -d)
git worktree add --detach "$baseline_dir" 589153d61e385ba9a6f59e8409e1489e858ace3e
cp evals/grade.py evals/grading-config.json evals/grading-pairs.json "$baseline_dir/evals/"
(cd "$baseline_dir" && uv run --frozen python -m evals.grade) > before.json
uv run --frozen python -m evals.grade > after.json
```

Use a shell without cloud API keys for the local endpoint. The product handles
schema retries, so a run can issue more than 38 requests. Reports record the product
revision, corpus SHA-256, configuration, per-case model output, final decisions,
local findings, errors and latency. Confirm matching corpus hashes, configuration
and case IDs before comparing. Inspect paired verdict changes and both error rates
(valid rejected and invalid accepted). Each denominator includes only completed
judgments of that class. Provider errors yield a nonzero exit; a zero denominator
produces a null rate.

**Baseline availability.** On the pre-change revision `589153d`, all 38 requests
failed with `provider_failed` because the configured local endpoint was unavailable.
Neither class has a measured error rate. No authorized cloud quota was supplied
for a substitute run. Re-run both revisions on the fixed profile when the model is
available.
