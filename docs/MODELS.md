# Model providers

`AIClient` exposes two purposes, `generation` and `evaluation`, each with its own
provider, model, temperature, and token limit. Both use OpenAI Chat Completions and
require strict `response_format: json_schema` support.

## Providers

- `openai`: any administrator-configured HTTP(S) OpenAI-compatible `/v1` base URL.
  Embedded credentials, query strings, fragments, and non-HTTP schemes are rejected.
  A key is optional because local servers commonly require none.
- `openrouter`: fixed `https://openrouter.ai/api/v1`, requires an OpenRouter key, and
  sends `provider.require_parameters=true` so the routed backend must accept requested
  parameters. `openrouter/free` may choose different free backends.

- `opencode`: OpenCode Go at the fixed
  `https://opencode.ai/inference/go/openai/v1/chat/completions` endpoint. Uses
  `OPENCODE_API_KEY` as a Bearer token and sends a Dojo user agent and an opaque
  session ID. Generation and its focused review use the generation profile.
  The saved compatible base URL and HTTP proxy environment are bypassed.

Use `gpt-6-luna` for OpenCode Go. The Go model catalog advertises structured
output, a 1,050,000-token context, and up to 128,000 output tokens. The Dojo
accepts budgets from 128 through 128,000 for both purposes. Select a budget at
or below the model's own limit. The default stays at 2,000 and saved budgets
are preserved. The HTTP byte cap is a separate limit.

On November 28, 2026, Go listed $10/month for the base subscription and
`gpt-6-luna` list prices of $0.10 input and $0.50 output per million tokens
at ordinary context lengths. Go usage draws against shared rolling, weekly,
and monthly allowances. Extra Usage is a workspace billing setting.
See the [Go plans and usage](https://opencode.ai/docs/console/go/) and
[model catalog](https://opencode.ai/docs/console/api/models/).

Requests have a 60-second timeout, do not follow redirects, and accept at most 256 KiB.
Only `finish_reason=stop` and a Pydantic-valid schema response succeed.
HTTP 401 maps to `provider_key_rejected`, 402 to `provider_quota_exhausted`, 429
to `provider_rate_limited`, and an OpenCode Go 404 or an explicit
model exclusion in its 400 response to `provider_model_unavailable`. Transport timeouts map to `provider_timeout`.
Other HTTP and transport failures are redacted to `provider_failed`.
Malformed/schema-invalid output gets one corrective retry.
Output-limit truncation returns `provider_incomplete` immediately so the learner can
raise the token budget. HTTP errors and timeouts are not retried. There is no provider
or free-text fallback.

## Settings precedence

On first use, provider/model/base URL defaults come from `.env`; Pydantic supplies
language, category, temperatures (0.2), token limits (2000), and MCP defaults.
Once web settings exist, their JSON supplies non-secret configuration. Provider keys
for OpenRouter and compatible endpoints come first from `provider_secrets`,
otherwise from environment. OpenCode Go reads its key from the server environment. A blank web key does
not overwrite the saved key. Keys are excluded from serialization and only boolean
configured status reaches the browser.

Generation creates a prompt plus one to three Japanese references and may run two
attempts, or three for targeted/challenging work. Evaluation grades an existing learner
answer with at most two structured attempts. See [PROMPTS.md](PROMPTS.md) and [GRADING.md](GRADING.md).

## Operational characteristics

The global async lock serializes model calls, so latency is additive. Local inference
keeps learner text on the configured host and has no API cost; actual model quality and
speed depend on that server. OpenRouter sends learner content to a third party, may
retain it under its policy, incurs provider latency, and its free router is quota- and
backend-dependent. The repository records successful local Gemma structured calls and
HTTP 429 from the free OpenRouter quota in [TEST_RESULTS.md](../TEST_RESULTS.md); it
does not contain a general cost benchmark.

## To confirm

- No minimum model size, context length, or supported-model matrix is documented.
- No retry/backoff policy exists for provider HTTP errors; corrective retries apply
  to schema-invalid output and to structurally valid generation output that fails local validation.
