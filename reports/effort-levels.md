<!-- report: {"title":"Effort levels: what is actually public","blurb":"The five Claude effort levels are real, but there is no universal spend multiplier. Official and third-party cost, token and latency data, plus a recommendation for the rail.","tags":["effort","research","pricing","Claude"]} -->
# Effort levels: what is actually public (Claude, December 2026)

**Prepared** 2 December 2026 · **Scope** Claude API, Claude Code/CLI, and partner clouds (Amazon Bedrock, Google Cloud, Microsoft Foundry) · **Method** public documentation and published measurements only. No model or API calls were made for this memo.

**How to read the citations.** `[S1]`–`[S21]` refer to the source table in §8, which gives the full URL, publication/access date, official/third-party status and confidence. “Official” means Anthropic-operated docs, blogs or launch pages. “Third-party” means Artificial Analysis (AA). “Computed” means my arithmetic on the raw values published by the cited source; it is not a number the source itself publishes.

---

## 0. The short answer

| Question | Honest answer |
|---|---|
| Are the five levels real? | **Yes.** `low`, `medium`, `high`, `xhigh`, `max` are a real Claude API parameter (`output_config.effort`) and a real Claude Code setting (`/effort`, `--effort`, `effortLevel`). They are not a Skein invention. [S1][S4] |
| What do they control? | A **behavioral posture** for how much work Claude does: thinking depth, number of tool calls, files read, verification and how far it pushes before checking in. They do **not** set a fixed thinking budget or a fixed token count. [S1][S2][S9] |
| Is there an official spend multiplier? | **No.** Anthropic explicitly calls effort “a behavioral signal, not a strict token budget.” No universal per-level token or dollar multiplier is published. [S1] |
| Is there official per-level data? | **Yes, but only benchmark-specific.** Anthropic publishes cost-per-task tables for Claude Opus 5.5 on a SWE-bench Pro subset and Claude Fable 5.2 on DeepResearch Bench II, plus a range for long coding tasks. Those are real measurements, not universal multipliers. [S20] |
| Is there official per-level latency? | **Only a little.** Anthropic publishes low-vs-medium task-time reductions on three benchmarks, plus single-run wall-clock examples across levels. No official per-level TTFT or tokens/sec table. [S20][S7] |
| Is there independent per-level data? | **Yes.** Artificial Analysis reports output tokens, time per task and time-to-first-answer-token for five effort levels on four current Claude models. Those are third-party benchmark aggregates, not Claude Code sessions. [S11]–[S14] |
| Are the mock’s numbers real? | **No, not as stated.** Some are inside published ranges (low/medium/high), but none is sourced, `max` is below every published max/medium output-token ratio I found, `low` latency is above the official low/medium task-time range (0.16–0.70×), and the bar geometry is linear while the labels are not. [S20][S11]–[S14] |
| What should the mock do? | **Option B** for the global rail: qualitative bars, no numeric values, labeled “direction only, not to scale.” **Option A** only in Settings, scoped to a named model and benchmark with a source line. Do not put “CLI default” on the quantitative axis. |

---

## 1. What the levels are

### 1.1 They are real, and they are behavioral

The five levels are documented in the Claude Platform’s effort page:

| Level | Official description | Typical use |
|---|---|---|
| `max` | “Absolute maximum capability with no constraints on token spending.” | Deepest reasoning, thorough analysis; measuring the model’s ceiling; rare tasks where time and tokens do not matter. |
| `xhigh` | “Extended capability for long-horizon work.” | Long-running agentic and coding tasks (over 30 minutes) with token budgets in the millions. |
| `high` | “Spends as many tokens as the task needs for excellent results.” | Complex reasoning, difficult coding, agentic work. Default on most models. |
| `medium` | “Balanced approach with moderate token savings.” | Agentic tasks balancing speed, cost and performance. Default on Opus 5.5 and Haiku 5.5. |
| `low` | “Most efficient. Significant token savings with some capability reduction.” | Simple tasks, subagents, high-volume or latency-sensitive work. |

Source: [S1]. Note the official caveat: “Not every model that supports `max` supports `xhigh`.” [S1]

Two things are easy to get wrong:

1. **Effort is not a thinking-token budget.** The docs say: “Effort is a behavioral signal, not a strict token budget. At lower effort levels, Claude still thinks on sufficiently difficult problems, but thinks less than it would at higher effort levels for the same problem.” [S1] The only hard output cap is `max_tokens`, which the caller sets; effort does not set it. [S2]
2. **Effort is not only thinking.** It affects “all tokens in the response,” including text, tool calls and thinking. Lower effort tends to combine operations into fewer tool calls, make fewer calls, proceed directly to action and use terse confirmations. Higher effort tends to make more tool calls, explain the plan, give detailed summaries and include more comments. [S1] Anthropic’s Claude Code blog puts it more plainly: effort controls “how many files it reads, how much it verifies, and how far it pushes through a multi-step task before checking in with you.” [S9]

On current adaptive-thinking models there is no fixed thinking budget to report. The older `budget_tokens` control is a separate, legacy path: the effort docs note that Claude Opus 4.5 — “the only extended-thinking-only model that supports effort” — works alongside `budget_tokens`; newer models use adaptive thinking and effort instead. [S1] The thinking-and-cost page says directly: “You don’t set a thinking token budget. Two controls bound cost: `max_tokens` is a hard cap … `effort` is soft guidance.” [S2]

### 1.2 API vs Claude Code/CLI vs partner clouds

**Claude API (first-party).** Set `output_config.effort` on the request. With no value, the model’s default applies. The effort page’s example uses API version `2026-10-21`, and lists support on the Claude API, Amazon Bedrock, Claude Platform on AWS, Google Cloud (Anthropic-managed and Google-managed) and Microsoft Foundry for the listed models. [S1] This is the cleanest surface: five levels, model-dependent availability, no CLI layer.

**Claude Code / the `claude` CLI.** Current docs (Claude Code 2.1.x; the changelog’s current release is v2.1.334, 1 December 2026 [S15]) expose effort through:

- `/effort` — interactive slider, or `/effort <level>` to set it directly; `/effort auto` clears the saved level. [S4]
- `--effort <level>` at launch. [S4]
- `CLAUDE_CODE_EFFORT_LEVEL` environment variable. [S4]
- `effortLevel` and per-model `modelSettings.<model>.effortLevel` in settings. [S4][S5]
- Remote Control, skill/subagent frontmatter, and the `/model` picker’s effort slider. [S4]

There is an important asymmetry: **the persistent settings keys accept only `low`, `medium`, `high`, `xhigh`** — not `max`. The settings reference lists exactly those four values for `effortLevel` and `modelSettings.effortLevel`. [S5] `max` is available through `/effort`, `--effort` and the environment variable, but “Unless you set it through the `CLAUDE_CODE_EFFORT_LEVEL` environment variable, Claude Code applies `max` to the current session only.” [S4] So `max` is intentionally session-scoped in the CLI; an app that offers it as a saved default is layering its own persistence over `--effort max`, which is legitimate but is not the CLI’s own default-setting behavior.

There is also `ultracode`. It is **not** an effort level: it is a Claude Code setting that turns on dynamic workflows, and it can run at any effort level. `/effort ultracode` toggles it; `--effort ultracode` also sets the level to `xhigh`. Do not put it on the five-level rail. [S4]

**Partner clouds and third-party deployments.** Effort is documented as supported on Bedrock, Claude Platform on AWS, Google Cloud and Microsoft Foundry for the listed models [S1], but the model you actually get may differ. For example, Claude Code’s alias table says `sonnet` resolves to Sonnet 5.5 on the Anthropic API but **Sonnet 4.5 on Amazon Bedrock**, and `haiku` resolves to Haiku 4.5 on Bedrock. [S4] Sonnet 4.5 and Haiku 4.5 are not in the effort-supported model list at all, so a Bedrock user on those aliases may have no effort parameter to send. [S1] Prices on partner clouds are set by the provider, not by Anthropic’s list prices [S3], and changing effort on Bedrock, Google Cloud or a gateway can clear the prompt cache, unlike a first-party per-message effort change. [S8]

Claude Desktop on third-party builds also exposes an **Effort** control: `low`, `medium`, `high`, `xhigh`, `max`, with `xhigh` displayed as **Extra**; administrators can cap it with `maxEffort` per model. Each model starts at Anthropic’s recommended level unless the administrator sets `defaultModelEffort`, and the picker marks that level **Default**. [S16] This is a useful confirmation that the five-level vocabulary is product-wide, not just an API quirk — but it also shows that the displayed names and caps vary by product.

Resellers and inference aggregators are a further step removed. Anthropic’s official support matrix covers the Claude API and the named cloud platforms, not every reseller; a reseller may expose effort under its own parameter name, route to a different model version, or not support the level at all. Treat reseller prices and capability claims as third-party, not as Anthropic’s. [S1][S3]

### 1.3 Model availability and defaults

Availability is model-specific. Claude Code’s table is the clearest:

| Model family | Levels |
|---|---|
| Fable models | `low`, `medium`, `high`, `xhigh`, `max` |
| Opus 5.5, Sonnet 5.5, Haiku 5.5, Opus 5, Sonnet 5, Opus 4.8, Opus 4.7 | `low`, `medium`, `high`, `xhigh`, `max` |
| Opus 4.6, Sonnet 4.6 | `low`, `medium`, `high`, `max` (no `xhigh`) |
| Models not listed | No effort support |

Source: [S4]. The API page’s supported-model list is broader in some places (it includes Opus 4.5, Fable/Mythos versions) but agrees on the principle: availability is per model. [S1]

Defaults are **product-specific**, which is a critical distinction for a “CLI default” step:

| Context | Default effort |
|---|---|
| Claude API, most effort-capable models | `high` |
| Claude API, Opus 5.5 and Haiku 5.5 | `medium` |
| Claude API, Fable 5.2 and Sonnet 5.5 | `high` |
| Claude Code, Fable 5.2, Opus 5.5, Sonnet 5.5 and Haiku 5.5 | `medium` |
| Claude apps, Fable 5.2 and Sonnet 5.5 | `medium` |
| Claude Code, Opus 4.7 | `xhigh` |
| Claude Code, other effort-capable models | `high` |

Sources: API defaults [S1]; Claude Code defaults [S4]; Fable 5.2 “Medium effort (the default in Claude apps and Claude Code)” [S17]. The Sonnet 5.5 launch states the same split explicitly: “In Claude Code and our apps, the default effort is set to Medium, while the Claude Platform defaults to High.” [S18] The API page says Fable 5.2 and Sonnet 5.5 default to `high` on the API, while Claude Code starts them at `medium`; both statements are true for their respective products. [S1][S4]

The practical consequence: **the same level name is not the same amount of work across models.** Claude Code’s docs say: “The effort scale is calibrated per model, so the same level name does not represent the same underlying value across models.” [S4] Opus 5.5’s own “What’s new” page adds that at a given level, Opus 5.5 tends to think more per turn than Opus 5, especially at `xhigh` and `max`. [S21]

### 1.4 “CLI default” is a mode, not a rung

The app’s `CLI default` is Skein’s label for omitting `--effort`, which Anthropic calls `auto`/unset. It is not one of the five levels. [S4] Its effective level depends on the model and product:

- Current Claude Code models (Fable 5.2, Opus 5.5, Sonnet 5.5, Haiku 5.5): `medium`.
- Opus 4.7: `xhigh`.
- Other effort-capable models: `high`. [S4]

So placing `CLI default` to the left of `low` implies it is the lowest-work setting, which is false on Opus 4.7 (it is `xhigh`) and on Opus 5/Sonnet 5 (it is `high`). It is better modeled as a separate “inherit / model decides” chip, outside the quantitative order, with the resolved value shown when known. The mock already draws it as a separate key with no bars and a note that “the CLI and model set both” — that instinct is right; the remaining problem is its position in the left-to-right rail.

---

## 2. Pricing

### 2.1 Claude API list prices

All figures are USD per million tokens (MTok), from Anthropic’s pricing page. [S3]

| Model | Input | Output | 5-minute cache write | 1-hour cache write | Cache hit |
|---|---:|---:|---:|---:|---:|
| Claude Fable 5.2 | $8 | $40 | $10 | $16 | $0.20 |
| Claude Fable 5.1 | $10 | $50 | $12.50 | $20 | $0.25 |
| Claude Opus 5.5 | $4 | $20 | $5 | $8 | $0.20 |
| Claude Opus 5 | $5 | $25 | $6.25 | $10 | $0.50 |
| Claude Sonnet 5.5 | $2 | $10 | $2.50 | $4 | $0.10 |
| Claude Sonnet 5 | $2 | $10 | $2.50 | $4 | $0.20 |
| Claude Haiku 5.5 (prompt ≤100k) | $0.10 | $0.50 | $0.125 | $0.20 | $0.01 |
| Claude Haiku 5.5 (prompt >100k) | $0.50 | $2.50 | $0.625 | $1 | $0.05 |

Source: [S3]. Cache-hit multipliers are 0.025× base input for Fable 5.2/5.1 and Mythos 5.2/5.1, 0.05× for Opus 5.5 and Sonnet 5.5, and 0.1× for the rest. [S3]

Other pricing modifiers that matter when comparing a mock’s “cost” bar:

- **Batch API:** 50% off input and output, results within 24 hours. [S3]
- **Fast mode:** up to 2.5× output tokens per second at 2× standard price (e.g., Opus 5.5 $8/$40; Fable 5.2 $16/$80). This is a speed purchase, not an effort level. [S3]
- **Data residency:** `inference_geo: "us"` applies a 1.1× multiplier on all token categories for Claude 4.6+ models. [S3]
- **Regional/multi-region endpoints:** 10% premium on partner clouds. [S3]
- **Tokenizer:** Claude 4.7 and later models use a newer tokenizer that produces approximately **30% more tokens for the same text** than earlier models. [S3] A “token” is therefore not a stable unit across model generations, let alone across effort levels.

### 2.2 Price per token does not change with effort

There is no effort surcharge or discount. The price is a per-token rate; effort changes **how many output tokens** are generated (thinking, tool calls, text) and can change **how many turns/tool results** occur, but it does not change the rate. [S1][S3]

Two second-order cost effects are real:

1. **Cache invalidation.** Changing the top-level effort value between requests can invalidate all or part of the prompt cache, because the resolved effort is rendered into the prompt. A per-message effort change preserves the cache on models that support it. [S2] On Bedrock, Google Cloud and gateways, a change of effort can clear the cached conversation and make the next request pay the cache-write price. [S8] This can dominate a single-turn token difference in a long session.
2. **Subscription vs API.** Claude Code “charges by API token consumption” for API/cloud accounts, but Pro/Max/Ultra/Team/Enterprise subscribers have usage included in their plan limits. The dollar figure in `/usage` is computed locally at list price and, for subscribers, “isn’t relevant for billing purposes.” [S6] So a “token spend” bar is a plan-usage proxy for subscribers, not a dollar bill.

Anthropic’s own cost guidance puts the enterprise average at about **$13 per developer per active day**, with 90% of users below **$30 per active day**. [S6] That is a useful scale check, not a per-level number.

---

## 3. Token spend by effort

### 3.1 The official position: no fixed count, no universal multiplier

Anthropic does **not** publish a table of “low = N tokens, medium = M tokens” for any current model. The docs are explicit that effort is soft guidance and that the same level can produce different token counts depending on the task, the model, the turn and the tool loop. [S1][S2]

What Anthropic does publish:

- **How to measure your own:** every response’s `usage.output_tokens_details.thinking_tokens` reports the billed thinking tokens; `output_tokens` is the inclusive total used for billing. [S2]
- **That thinking is billed as output:** “Thinking incurs charges for tokens Claude uses while thinking (billed as output tokens)” and the billed output count does not match the visible thinking text. [S2]
- **A range for long coding tasks:** “On long coding tasks, `medium` cost about 30% to 52% less than `high`, and `low` about two thirds less.” [S20] That is a range across tasks/models, not a point estimate. In ratio form: `high/medium` ≈ 1.43–2.08; `low/medium` ≈ 0.47–0.69 (computed from the stated range).
- **Benchmark-specific cost-per-task tables** (next section).

### 3.2 Official measured cost per task (benchmark-specific)

Anthropic’s “Optimizing for cost and intelligence” page publishes two effort sweeps with current models. These are **cost per task**, not token counts, and they include input, cache and output costs. They are the closest official “spend by effort” data available.

**Claude Opus 5.5 on a SWE-bench Pro subset** (two runs pooled; `xhigh` is a single run): [S20]

| Effort | Tasks solved | Cost per task | Ratio to medium (computed) |
|---|---:|---:|---:|
| `low` | 87.4% | $0.11 | 0.52 |
| `medium` (default) | 92.8% | $0.21 | 1.00 |
| `high` | 95.3% | $0.29 | 1.38 |
| `xhigh` | 96.7% | $0.74 | 3.52 |
| `max` | — | — | — |

**Claude Fable 5.2 on DeepResearch Bench II** (three runs pooled): [S20]

| Effort | Rubric score | Cost per task | Ratio to medium (computed) |
|---|---:|---:|---:|
| `low` | 54.5% | $1.49 | 0.69 |
| `medium` | 55.0% | $2.16 | 1.00 |
| `high` (API default) | 57.7% | $4.82 | 2.23 |
| `xhigh` | — | — | — |
| `max` | — | — | — |

The two benchmarks are **not comparable**: Anthropic says scores and costs are not comparable between SWE-bench Pro and DeepResearch Bench II. Compare curves within a benchmark, not dollar values across them. [S20]

Two quality notes from the same tables: on SWE-bench Pro, `xhigh` buys 1.4 points over `high` for about 2.5× the cost; on DeepResearch Bench II, `medium` costs 45% more than `low` for a 0.5-point difference the source calls not measurable. More effort is not automatically better value. (Computed from [S20].) Anthropic labels the page’s results “directional, not guarantees.” [S20]

These two tables are the strongest evidence that **there is no single ladder**:

- Opus 5.5 on SWE-bench: `high` is 1.38× medium; `xhigh` is 3.52×.
- Fable 5.2 on DeepResearch: `high` is 2.23× medium.
- The official long-coding range for `high/medium` is 1.43–2.08, which does not contain Opus’s 1.38 (the SWE-bench subset is not necessarily a “long coding task” in the summary’s sense, but the discrepancy illustrates the task dependence).

Also note: the Opus table has **no `max` row**. The official data does not give a max cost for that benchmark. Do not fill that gap with a guess.

### 3.3 Independent output-token measurements

Artificial Analysis reports separate runs for each effort level on its Intelligence Index. The raw totals below are **output tokens across the full index run**, including reasoning tokens; they exclude input and cache tokens. [S11]–[S14]

| Level | Opus 5.5 | Sonnet 5.5 | Haiku 5.5 | Fable 5.2 |
|---|---:|---:|---:|---:|
| `low` | 21.1M | 21.3M | 29.9M | 34.9M |
| `medium` | 42.5M | 29.4M | 52.7M | 41.0M |
| `high` | 56.1M | 54.7M | 89.8M | 85.3M |
| `xhigh` | 101M | 111M | 151M | 144M |
| `max` | 218M | 335M | 298M | 275M |

Ratios to `medium` (computed):

| Level | Opus 5.5 | Sonnet 5.5 | Haiku 5.5 | Fable 5.2 | Mock’s current spend |
|---|---:|---:|---:|---:|---:|
| `low` | 0.50 | 0.72 | 0.57 | 0.85 | 0.5 |
| `medium` | 1.00 | 1.00 | 1.00 | 1.00 | 1.0 |
| `high` | 1.32 | 1.86 | 1.70 | 2.08 | 1.8 |
| `xhigh` | 2.38 | 3.78 | 2.87 | 3.51 | 3.0 |
| `max` | 5.13 | 11.40 | 5.65 | 6.71 | 4.6 |

Sources: raw values [S11]–[S14]; ratios computed. The mock column is from `brand/effort-selector.html` (repo observation).

What this shows:

- The **direction** is consistent: every model spends more output tokens at higher effort, and every model’s max/medium ratio is greater than its high/medium ratio. That is the one thing a qualitative bar can safely encode.
- The **magnitude is model-specific**: max/medium ranges from 5.1× (Opus 5.5) to 11.4× (Sonnet 5.5). A single global multiplier is wrong for at least three of these four models.
- The mock’s `low`/`medium`/`high` values are plausible for some models (Opus’s 0.50/1/1.32 is close at low and medium; Fable’s 0.85/1/2.08 is close at low and high), but no single column matches all five levels. `max` at 4.6 is below every model’s max/medium ratio.

### 3.4 What these numbers do and do not tell you

**They do:**

- Establish ordinality: higher effort → more output tokens, on average, for these models and this benchmark.
- Give a realistic order of magnitude: max is roughly 5–11× medium output tokens on the AA index, not 1.5× or 2×.
- Show that “high” can be close to “medium” on one model (Opus 5.5, 1.32×) and nearly double on another (Fable 5.2, 2.08×).

**They do not:**

- Represent a Claude Code session. AA runs a fixed benchmark suite through the API; Claude Code adds system prompts, tools, file reads, compaction and multi-turn loops.
- Include input or cache tokens. In a long agentic session, cache reads dominate token count; output dominates cost. Effort can increase both turns and tool results, so total token spend may grow faster than output-only ratios.
- Generalize across models. The same level is calibrated differently per model. [S4]
- Give a fixed token count. Even within one model, a simple task may not use more tokens at higher effort; Anthropic says it “generally won’t artificially inflate usage for simple tasks at higher effort levels.” [S9]

One official illustration is worth flagging but not using as a curve: Anthropic’s July 2026 Claude Code article says a high-effort path generated “roughly 7x more tokens” than a low-effort path for the same prompt. [S9] The article’s surrounding graphs are explicitly illustrative and the caption does not name the model or the exact level pair, so this is an anecdote, not a multiplier.

---

## 4. Latency by effort

### 4.1 Official data is sparse and task-specific

Anthropic does not publish a per-effort TTFT or tokens/sec table. It does publish:

**Low-vs-medium task-time reductions for Claude Opus 5.5** (typical task time, three benchmarks): [S20]

| Benchmark | Time at `low` vs `medium` | Ratio (computed) |
|---|---:|---:|
| DRACO | 84% less time | 0.16× |
| HLE | 30% less time | 0.70× |
| Internal physics set | 47% less time | 0.53× |

That is a **0.16–0.70×** range for `low/medium`, depending on the benchmark. The mock’s `low = 0.8×` is outside this range on the slow side.

**Single-run wall-clock examples across levels** (Claude Opus 5.5, Anthropic engineer’s own tests, not a controlled benchmark): [S7]

| Task | `low` | `medium` | `high` | `max` | `max/medium` (computed) |
|---|---:|---:|---:|---:|---:|
| Underspecified build (“fitness tracker app”) | 1.5 min | 4 min | 11 min | 67 min | 16.8× |
| Highly specified build (same app, detailed spec) | 16 min | 22 min | 33 min | 79 min | 3.6× |
| Lightly specified design task (`/config` redesign) | 1 min | — | — | 28 min | — |

Source: [S7]. These are one person’s runs, with tool time included, and the article says the examples are illustrative. They show that the same model can produce a 3.6× or a 16.8× max/medium wall-clock ratio depending on how specified the task is. That is the strongest argument against a single latency curve.

Anthropic’s summary table also says lower effort is “Faster” and that `medium` costs 30–52% less than `high` on long coding tasks, but it gives no high/xhigh/max latency numbers. [S20]

Two model-level speed facts are often confused with effort:

- Opus 5.5 “generates output more than 30% faster than Opus 5” — a model-generation difference, not an effort-level difference. [S10]
- Fast mode provides up to 2.5× higher output tokens per second at 2× price — an orthogonal speed purchase. [S3]

### 4.2 Independent measurements: AA time per task, TTFT, output speed

Artificial Analysis reports, for each effort level, the **time per Intelligence Index task**, **time to first answer token** (which includes thinking time), and **end-to-end output speed**. AA averages speed and latency over the past five days and runs the benchmark every six hours; its time-per-task figure is derived from output tokens divided by end-to-end output speed. [S11] The raw Opus 5.5 values: [S11]

| Level | Time per task | TTFT (first answer token) | Output speed |
|---|---:|---:|---:|
| `low` | 3.1 min | 5.16 s | 104 tok/s |
| `medium` | 7.2 min | 14.76 s | 101 tok/s |
| `high` | 9.7 min | 24.54 s | 104 tok/s |
| `xhigh` | 16.1 min | 74.99 s | 107 tok/s |
| `max` | 25.2 min | 359.47 s | 115 tok/s |

Ratios to `medium` (computed) for all four models:

**Time per task**

| Level | Opus 5.5 | Sonnet 5.5 | Haiku 5.5 | Fable 5.2 | Mock’s current latency |
|---|---:|---:|---:|---:|---:|
| `low` | 0.43 | 0.68 | 0.55 | 0.84 | 0.8 |
| `medium` | 1.00 | 1.00 | 1.00 | 1.00 | 1.0 |
| `high` | 1.35 | 1.95 | 1.62 | 2.27 | 1.5 |
| `xhigh` | 2.24 | 3.79 | 2.41 | 3.72 | 2.2 |
| `max` | 3.50 | 8.32 | 3.64 | 6.22 | 3.1 |

**Time to first answer token**

| Level | Opus 5.5 | Sonnet 5.5 | Haiku 5.5 | Fable 5.2 | Mock’s current latency |
|---|---:|---:|---:|---:|---:|
| `low` | 0.35 | 0.73 | 0.60 | 0.72 | 0.8 |
| `medium` | 1.00 | 1.00 | 1.00 | 1.00 | 1.0 |
| `high` | 1.66 | 2.24 | 1.93 | 1.91 | 1.5 |
| `xhigh` | 5.08 | 5.90 | 4.56 | 5.36 | 2.2 |
| `max` | 24.35 | 54.16 | 20.15 | 17.08 | 3.1 |

**Output speed** is essentially flat across effort: Opus 101–115 tok/s, Sonnet 132–151, Haiku 205–246, Fable 107–109. The max/medium speed ratio is 1.02–1.17. [S11]–[S14] In other words, the model does not generate tokens much more slowly at high effort; it generates **more tokens before and during the answer**, which is why latency grows.

### 4.3 The definition problem is bigger than the numbers

“Latency” can mean at least three different things, and they produce wildly different curves:

| Definition | Opus 5.5 max/medium (computed) | What it measures |
|---|---:|---|
| Time to first answer token (TTFT) | 24.4× | Includes thinking time before the first answer token; AA’s metric. |
| Time per benchmark task | 3.5× | Derived from output tokens / end-to-end output speed; not a wall-clock measurement of the full agent task. |
| Full agent task wall-clock | 3.6×–16.8× (blog examples) | Includes tool calls, file edits, test runs and human-scale task structure. |

Sources: TTFT and time per task [S11]; blog examples [S7]. The same `max` setting can be 3.5× or 24× “slower” depending on which one the UI means. A bar labeled simply “latency” is therefore not just imprecise; it is ambiguous.

The mock’s 0.8/1/1.5/2.2/3.1 curve is closest to **AA’s time per task for Opus 5.5** (0.43/1/1.35/2.24/3.50), with `low` too high and `max` a little low. It is nowhere near TTFT (0.35/1/1.66/5.08/24.35). So if the design intends “time until the answer starts,” the current bars dramatically understate the high end. If it intends “time to finish,” the shape is closer, but still unsourced and model-specific.

---

## 5. What is not available

Be explicit about these gaps; they are the reason the mock cannot honestly show precise numbers.

1. **No official universal token multiplier per effort.** Anthropic publishes benchmark-specific cost-per-task tables and a range for long coding tasks, not a “high = 1.8×” rule. [S1][S20]
2. **No fixed token count or thinking budget per level.** Effort is behavioral; `max_tokens` is the only hard cap. [S1][S2]
3. **No official per-effort TTFT, tokens/sec, or end-to-end latency table.** Anthropic has a few task-time measurements and single-run examples; AA has the only complete per-effort latency series I found. [S20][S7][S11]
4. **No official `max` cost-per-task measurement** on the published Opus 5.5 SWE-bench table; the table stops at `xhigh`. (The Anthropic blog has single-run max wall-clock examples, but no controlled max cost/token table.) [S20][S7]
5. **No cross-model equivalence.** “High” on Sonnet 5.5, Opus 5.5 and Fable 5.2 are different amounts of work; the scale is calibrated per model. [S4]
6. **No public total-token (input + cache + output) measurement by effort for Claude Code sessions.** AA measures output tokens on a benchmark; Anthropic’s cost tables include input/cache but only for specific benchmarks. [S11][S20]
7. **No public per-model effort-cap table.** Claude Code docs say levels depend on the model and that organization/model caps can downgrade a request; the public docs do not publish a per-model cap table. [S4][S5]
8. **No dollar cost per level for subscription users.** Plan usage is measured in limits, not dollars; the `/usage` dollar figure is a list-price estimate and “isn’t relevant for billing purposes” for subscribers. [S6]
9. **No effort surcharge or discount.** The per-token price is constant; effort changes token volume and potentially cache behavior, not the rate. [S3][S2]
10. **No guarantee of monotonicity on every task.** Higher effort tends to use more tokens and time, but Anthropic says it won’t artificially inflate simple tasks, and a given task can finish in fewer tokens at a higher level. [S9][S1]
11. **No public “CLI default” value as a level.** It is a mode that resolves to the model/product default, which can be `medium`, `high` or `xhigh`. [S4]
12. **No public data for older models or every provider.** The supported-model list excludes Sonnet 4.5 and Haiku 4.5, which are exactly what some partner-cloud aliases resolve to. [S1][S4]

---

## 6. The mock: what it currently claims

### 6.1 The numbers and the geometry

The 04 “Cost / latency ladder” in `brand/effort-selector.html` draws two bars per level and labels five ratios relative to medium: [repo observation]

| Level | Spend label | Time label | Spend bar height (`--h`) | Time bar height (`--ht`) |
|---|---:|---:|---:|---:|
| `low` | 0.5× | 0.8× | 4 | 3 |
| `medium` | 1× | 1× | 7 | 5 |
| `high` | 1.8× | 1.5× | 10 | 7 |
| `xhigh` | 3.0× | 2.2× | 13 | 9 |
| `max` | 4.6× | 3.1× | 16 | 11 |

The bar heights are **linear steps**: +3 px per spend level and +2 px per time level. That means the visual ratios are not the labeled ratios:

| Level | Visual spend ratio | Labeled spend | Visual time ratio | Labeled time |
|---|---:|---:|---:|---:|
| `low` | 0.57 | 0.5 | 0.60 | 0.8 |
| `medium` | 1.00 | 1.0 | 1.00 | 1.0 |
| `high` | 1.43 | 1.8 | 1.40 | 1.5 |
| `xhigh` | 1.86 | 3.0 | 1.80 | 2.2 |
| `max` | 2.29 | 4.6 | 2.20 | 3.1 |

So the drawing is a **rank order**, not a proportional chart, while the labels assert a much steeper curve. The `aria-label`s repeat the labels (“about 1.8 times the tokens and 1.5 times the latency of medium”), so screen-reader users get the unsourced numbers even if the visible numbers are removed. The settings description already says “Illustrative only; the app does not expose per-level cost tables yet” — that is the right instinct, but the composer strip and the aria-labels do not carry the caveat.

The mock’s own model chip says **`sonnet 5.5`**. That matters because Sonnet 5.5’s published curves are much steeper than the mock’s at the top end (see below).

### 6.2 How the numbers compare to public data

**Token spend.** The mock’s 0.5/1/1.8/3.0/4.6 versus:

| Source | low | medium | high | xhigh | max |
|---|---:|---:|---:|---:|---:|
| Mock | 0.5 | 1.0 | 1.8 | 3.0 | 4.6 |
| Official Opus 5.5, SWE-bench Pro cost/task [S20] | 0.52 | 1.00 | 1.38 | 3.52 | — |
| Official long-coding cost range [S20] | 0.47–0.69 | 1.00 | 1.43–2.08 | — | — |
| AA Opus 5.5 output tokens [S11] | 0.50 | 1.00 | 1.32 | 2.38 | 5.13 |
| AA Sonnet 5.5 output tokens [S12] | 0.72 | 1.00 | 1.86 | 3.78 | 11.40 |
| AA Haiku 5.5 output tokens [S13] | 0.57 | 1.00 | 1.70 | 2.87 | 5.65 |
| AA Fable 5.2 output tokens [S14] | 0.85 | 1.00 | 2.08 | 3.51 | 6.71 |

The mock’s `low`/`medium`/`high` are inside the official long-coding range, and its `xhigh` is close to Opus 5.5’s official 3.52. Its `max` at 4.6 is below every published max/medium output-token ratio I found (5.13, 11.40, 5.65, 6.71). Its `high` at 1.8 is above Opus 5.5’s official 1.38, but inside the official range. So the numbers are **plausible as a blend**, not as a measurement. Plausibility is not provenance.

**Latency.** The mock’s 0.8/1/1.5/2.2/3.1 versus:

| Source | low | medium | high | xhigh | max |
|---|---:|---:|---:|---:|---:|
| Mock | 0.8 | 1.0 | 1.5 | 2.2 | 3.1 |
| Official Opus 5.5 low/medium task time [S20] | 0.16–0.70 | 1.00 | — | — | — |
| AA Opus 5.5 time/task [S11] | 0.43 | 1.00 | 1.35 | 2.24 | 3.50 |
| AA Sonnet 5.5 time/task [S12] | 0.68 | 1.00 | 1.95 | 3.79 | 8.32 |
| AA Haiku 5.5 time/task [S13] | 0.55 | 1.00 | 1.62 | 2.41 | 3.64 |
| AA Fable 5.2 time/task [S14] | 0.84 | 1.00 | 2.27 | 3.72 | 6.22 |

The mock’s `high`/`xhigh`/`max` are close to Opus 5.5’s time-per-task curve, and its `low` is close to Fable 5.2’s 0.84. But its `low` is above the official Opus low/medium range (0.16–0.70), and its `max` is far below Sonnet 5.5 (8.32) and Fable 5.2 (6.22). If the chart is meant for the displayed `sonnet 5.5`, the top end is badly understated.

### 6.3 Specific defects to flag

1. **No provenance.** None of the ten ratios has a source, date, model or benchmark attached. The settings copy says “illustrative,” but the composer strip and aria-labels state them as facts.
2. **The geometry contradicts the labels.** The bars are linear; the labels are not. A reader who ignores the numbers sees a gentle 2.3× max/medium; a reader who reads them sees 4.6×.
3. **`low` latency is outside the official range.** Official low/medium task time is 0.16–0.70; the mock says 0.8. Even the highest published low/medium time ratio (Fable 5.2 at 0.84) is close, but the mock is not scoped to Fable.
4. **`max` is understated.** Every published max/medium **output-token** ratio I found is at least 5.1× (Opus output tokens); the mock says 4.6×. Sonnet 5.5 is 11.4×.
5. **The model chip says Sonnet 5.5, but the shape is Opus-like.** Sonnet’s high/xhigh/max are steeper than Opus’s. A single generic ladder cannot represent both.
6. **`CLI default` is placed as if it were the lowest rung.** On Opus 4.7 it resolves to `xhigh`; on Opus 5/Sonnet 5 it resolves to `high`. The mock’s separate “no bars” treatment is good; the left-to-right position is not.
7. **“Latency” is undefined.** TTFT, time per task and full task wall-clock differ by up to an order of magnitude at `max`. The UI needs to say which one it means, or avoid the word.
8. **The aria-labels encode the fake numbers.** Removing visible numbers without fixing `aria-label` leaves the same claim for screen-reader users.

---

## 7. Recommendation for the mock

### 7.1 What the bars can honestly encode

**They can encode:** rank order — “this level generally does more work and takes longer than that one” — for a named model and a named kind of task.

**They cannot encode:** a universal ratio, a dollar amount, a wall-clock time, a token count, or a shape that holds across models. The same level name is calibrated differently per model [S4], and the published max/medium ratios range from 5.1× to 11.4× for output tokens alone [S11]–[S14].

If the bars are drawn with lengths, readers will read them as proportional. Equal-height steps still imply linearity. The honest visual options are therefore:

- a non-quantitative ordinal treatment (equal steps, dots, chevrons, a gradient), explicitly labeled “direction only, not to scale”; or
- a real proportional chart scoped to one model and one benchmark, with the source and date on the chart.

### 7.2 Options ranked

**Option A — real per-step numbers (best only if scoped).**
Use a single model and benchmark, show the actual values, and label them. Two viable versions:

- **Official cost per task, Opus 5.5, SWE-bench Pro subset:** ratios to medium of 0.52 / 1.00 / 1.38 / 3.52, with no `max` data. This is official, but it has no `max` row, and it is a cost-per-task metric, not “tokens.” [S20]
- **AA output tokens and time per task, one model, all five levels:** complete, but third-party, benchmark-specific, and output-only. [S11]–[S14]

This is the most informative option, but it requires a model selector (or a “this chart is Opus 5.5” label), a benchmark label, a source line, and a visible gap or “not measured” state for missing data. It is suitable for **Settings**, where there is room for the caveat. It is not suitable for a global composer rail that claims to describe every model.

**Option B — relative bars with no numeric values (recommended for the global rail).**
Keep the five steps and the two axes, but remove every ratio, every “×”, and every fake precision. Make the bars ordinal (equal steps or a gradient), label the chart “direction only — not to scale,” and put the model/task caveat in one line. This preserves the design idea the user likes without asserting numbers that do not exist. It is the best fit for the composer/global rail.

**Option C — one baseline anchor (`medium = 1×`) and no other numbers.**
This is honest only if the chart is explicitly “relative to medium on model X, benchmark Y,” because the unlabeled bars still imply a scale. Without that scope, it is Option B with a misleading anchor. It is less informative than B and not clearly more honest. Use it only as a compact legend inside a scoped Option A chart.

**Option D — remove the ladder.**
Safest, and appropriate for the narrow composer if there is no room for a caveat. It loses the tradeoff idea, but it cannot mislead. The mock’s own notes already say the compact version is the widest candidate and “not the live header”; removing it from the composer is defensible.

**Ranking for this mock:** **B** for the global/composer rail; **A** as an optional Settings detail; **C** only inside A; **D** if the composer cannot afford a caveat. If the user wants to keep visible numbers, A is the only honest path, and it must be scoped to a named model and benchmark.

By strict honesty: **D** (makes no quantitative claim) is safest; **B** (ordinal only) is next; **A** is honest only when scoped; **C** is the weakest because a lone “1×” anchor implies a scale it cannot support. By usefulness for the design the user likes: **B**, then **A**, then **C**, then **D**.

### 7.3 Concrete treatment

**If Option B (recommended):**

- Keep the five level steps and the two visual axes.
- Replace the numeric labels with a qualitative readout: `Low · least work`, `Medium · baseline`, `High · more work`, `XHigh · much more work`, `Max · most work`.
- Make the bars equal-height steps (or a continuous gradient) and add a small `not to scale` tag.
- Header: “Effort — direction only.”
- Subline: “Higher levels generally spend more tokens and take longer. The amount depends on the model, task and turn; Anthropic publishes no per-level multipliers.”
- Selected strip: “High — more work and generally longer than medium. No published multiplier.”
- `CLI default`: keep it as a separate chip outside the five-step order. Label it “CLI default · model decides” and, when known, show the resolved value: “→ medium” on current models, “→ xhigh” on Opus 4.7.
- Aria-label example: “High — generally more tokens and longer than medium; no published multiplier.” Do not say “1.8 times.”

**If Option A (Settings detail):**

- Add a model label and a benchmark label above the chart: “Claude Opus 5.5 · SWE-bench Pro subset · cost per task” or “Claude Opus 5.5 · Artificial Analysis Intelligence Index · output tokens / time per task.”
- Show the raw values, not just ratios: `low $0.11 · medium $0.21 · high $0.29 · xhigh $0.74` and `max: not measured` for the official table; or `21.1M / 42.5M / 56.1M / 101M / 218M` output tokens for AA.
- Add a source/date line: “Anthropic, Optimizing for cost and intelligence, accessed 2 Dec 2026” or “Artificial Analysis, Claude Opus 5.5, accessed 2 Dec 2026; benchmark aggregate, not a Claude Code session.”
- Add a caveat: “This is one model on one benchmark. Other models have different curves; it is not your session’s spend.”
- If the model chip says `sonnet 5.5`, use Sonnet’s data, not Opus’s. Sonnet 5.5’s max/medium output-token ratio is 11.4×, not 4.6×. [S12]

**If the current numeric design is kept temporarily:**

- At minimum, change the settings description to “Illustrative — not measured; no public per-level multipliers.”
- Change the composer strip to “Illustrative only” and remove the “≈” claims.
- Fix the aria-labels, which currently repeat the numbers.
- Flag `max` as “no public measurement” rather than assigning 4.6×.
- Flag `low` latency as inconsistent with the official 0.16–0.70 range.
- Do not place `CLI default` on the quantitative axis.

### 7.4 What I would ship

For the mock as it exists today: **Option B** on the composer/global rail, with the `CLI default` chip separated and the “direction only” caveat visible. In Settings, add an optional **Option A** “What the numbers look like for one model” panel using the official Opus 5.5 SWE-bench cost table, with a visible `max: not measured` state. That gives the user the tangible tradeoff they like, without pretending there is a universal ladder.

If the user insists on numbers in the rail itself, the only defensible version is: pick **one model** (Opus 5.5 is the Claude Code default on the Anthropic API and most plans; Microsoft Foundry defaults to Sonnet 5.5 [S4]), pick **one metric** (cost per task or output tokens), show the actual values for that model/benchmark, and label the chart with the model, benchmark, source and date. Anything else is a design fiction.

---

## 8. Source table

| ID | Claim(s) used | Source URL | Date | Type | Confidence |
|---|---|---|---|---|---|
| S1 | Five effort levels; qualitative meaning; effort is behavioral not a budget; affects all output tokens; per-model availability; API defaults; API support on partner clouds | https://platform.claude.com/docs/en/build-with-claude/effort | Accessed 2 Dec 2026 (undated living page) | Official | High for documented behavior; medium for permanence (living page) |
| S2 | Thinking billed as output; `thinking_tokens` breakdown; no fixed thinking budget; `max_tokens` hard cap; cache invalidation when effort changes | https://platform.claude.com/docs/en/build-with-claude/thinking-steering-and-cost | Accessed 2 Dec 2026 | Official | High |
| S3 | Per-model prices; cache multipliers; batch/fast mode/data residency; tokenizer +30% | https://platform.claude.com/docs/en/about-claude/pricing | Accessed 2 Dec 2026 | Official | High |
| S4 | Claude Code `/effort`, `--effort`, env var, settings; model-level availability; per-model defaults; `max` session-only; scale calibrated per model; Bedrock alias versions; `ultracode` distinction | https://code.claude.com/docs/en/model-config | Accessed 2 Dec 2026; current through v2.1.334 (1 Dec 2026) | Official | High |
| S5 | `effortLevel` and `modelSettings.effortLevel` accept only low/medium/high/xhigh; `maxEffortLevel` caps | https://code.claude.com/docs/en/settings-reference | Accessed 2 Dec 2026 | Official | High |
| S6 | Claude Code charges by API tokens; subscription usage included in plan; `/usage` dollar figure not a bill; ~$13/dev/day, <$30 for 90% | https://code.claude.com/docs/en/costs | Accessed 2 Dec 2026 | Official | High |
| S7 | Effort is more than thinking; “roughly 7x more tokens” illustration; single-run wall-clock times across levels; effort curves rise with tokens | https://claude.dev/blog/spending-your-effort | 25 Sep 2026 | Official (Anthropic developer blog) | Medium: official but single-run/anecdotal for timings; low for the 7× illustration as a general multiplier |
| S8 | Per-task cost anatomy; effort affects cost via thinking/tool calls; cache behavior on Bedrock/Vertex/gateway | https://claude.dev/blog/what-a-task-costs-on-opus-5-5/ | 25 Sep 2026 | Official (Anthropic developer blog) | Medium: illustrative numbers explicitly labeled as illustrations |
| S9 | Effort controls files read, verification, multi-step persistence; higher effort doesn’t inflate simple tasks; “roughly 7x” example context | https://claude.com/blog/claude-model-and-effort-level-in-claude-code | 7 Jul 2026 | Official (Anthropic) | High for qualitative claims; low for the 7× example as a curve |
| S10 | Opus 5.5 release date; >30% faster output than Opus 5; $4/$20 pricing; default medium | https://www.anthropic.com/claude-opus-5-5 | 22 Sep 2026 | Official | High |
| S11 | Opus 5.5 per-effort output tokens, time/task, TTFT, output speed; release date; default medium | https://artificialanalysis.ai/models/claude-opus-5-5 | Accessed 2 Dec 2026 (5-day rolling metrics; model released 22 Sep 2026) | Third-party | High for displayed values; medium for generalization to Claude Code |
| S12 | Sonnet 5.5 per-effort output tokens, time/task, TTFT, output speed; release date; AA-listed default high (Claude Code starts it at medium) | https://artificialanalysis.ai/models/claude-sonnet-5-5 | Accessed 2 Dec 2026 (model released 28 Sep 2026) | Third-party | High for displayed values; medium for generalization |
| S13 | Haiku 5.5 per-effort output tokens, time/task, TTFT, output speed; release date; default medium | https://artificialanalysis.ai/models/claude-haiku-5-5 | Accessed 2 Dec 2026 (model released 7 Oct 2026) | Third-party | High for displayed values; medium for generalization |
| S14 | Fable 5.2 per-effort output tokens, time/task, TTFT, output speed; release date; AA-listed default high (Claude Code starts it at medium) | https://artificialanalysis.ai/models/claude-fable-5-2 | Accessed 2 Dec 2026 (model released 9 Nov 2026) | Third-party | High for displayed values; medium for generalization |
| S15 | Claude Code current version v2.1.334, 1 Dec 2026; changelog dates for effort features | https://code.claude.com/docs/en/changelog | 1 Dec 2026 (v2.1.334) | Official | High |
| S16 | Claude Desktop 3P Effort control; low–max; xhigh shown as “Extra”; `maxEffort` caps; `defaultModelEffort` override | https://claude.com/docs/third-party/claude-desktop/models | Accessed 2 Dec 2026 | Official | High |
| S17 | Fable 5.2 release date; “Medium effort (the default in Claude apps and Claude Code)”; $8/$40 | https://anthropic.com/claude-fable-and-mythos-5-2 | 9 Nov 2026 | Official | High |
| S18 | Sonnet 5.5 release date; “In Claude Code and our apps, the default effort is set to Medium, while the Claude Platform defaults to High.” | https://anthropic.com/claude-sonnet-5-5 | 28 Sep 2026 | Official | High |
| S19 | Haiku 5.5 release date | https://anthropic.com/claude-haiku-5-5 | 7 Oct 2026 | Official | High |
| S20 | Official effort sweeps: Opus 5.5 SWE-bench Pro cost/task (low–xhigh); Fable 5.2 DeepResearch Bench II cost/task (low–high); long-coding range (medium 30–52% less than high, low ~2/3 less); low-vs-medium task-time reductions (84%, 30%, 47%); summary “faster” | https://platform.claude.com/docs/en/about-claude/models/optimizing-for-cost-and-intelligence | Accessed 2 Dec 2026 | Official | High for the published benchmark measurements; medium for generalization (Anthropic says results are directional) |
| S21 | Opus 5.5 default medium; more thinking per turn than Opus 5 at the same level, especially xhigh/max | https://platform.claude.com/docs/en/models/opus-5-5/whats-new-opus-5-5 | Accessed 2 Dec 2026 | Official | High |

---

## Appendix A — model-name check

The brief says not to assume the app’s fictional model names (`fable-5.2`, etc.) are real. That caution is correct in general, but as of 2 December 2026 the official Anthropic docs and launch pages **do** list these models:

- **Claude Fable 5.2** (`claude-fable-5-2`), released 9 November 2026. [S17] It appears in the effort page’s supported-model list and the pricing table. [S1][S3]
- **Claude Opus 5.5** (`claude-opus-5-5`), released 22 September 2026. [S10]
- **Claude Sonnet 5.5** (`claude-sonnet-5-5`), released 28 September 2026. [S18]
- **Claude Haiku 5.5** (`claude-haiku-5-5`), released 7 October 2026. [S19]

So the mock’s `sonnet 5.5` chip and the app’s `fable-5.2` label are not invented in the way the brief feared; they map to documented models. I have **not** inferred that any other app-specific name is real. The point that still stands is different and more important: **a single effort ladder cannot be accurate for all of these models**, because their effort curves differ substantially (see §3.3 and §4.2).

## Appendix B — computed values and method

All ratios in this memo are my arithmetic on the raw values published by the cited source. For example:

- `max/medium` output tokens for Opus 5.5 = 218 / 42.5 = 5.129.
- `max/medium` time per task for Sonnet 5.5 = 31.6 / 3.8 = 8.316.
- `xhigh/medium` cost per task for Opus 5.5 on SWE-bench Pro = 0.74 / 0.21 = 3.524.
- `low/medium` task time for Opus 5.5 on DRACO = 1 − 0.84 = 0.16.

These are not published multipliers. They are derived quantities, and they inherit the scope and limitations of the underlying measurement (model, benchmark, date, run count).

**No number in this memo was invented to fill a gap.** Where the public data stops — `max` cost on the official Opus table, `xhigh`/`max` on the Fable DeepResearch table, per-effort TTFT from Anthropic, total Claude Code tokens by effort — the memo says so.
