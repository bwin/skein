<!-- report: {"title":"Usage limits and credits: signals and UI","blurb":"What Claude Code reports about plan usage and credits, what the app currently ignores, and a surface-by-surface proposal for warning, blocked, credits-required, overage, billing and retry states. Research only; no production UI changed.","tags":["usage","credits","rate-limit","billing","composer","transcript","research","new"]} -->
# Usage limits and credits: signals and UI

Date: 2026-12-06

Status: **research / recommendation only**. The app has no production usage-limit
UI yet. This report records the data, the state model, the proposed surfaces and
the open decisions.

## Short version

The app already receives enough to know when an account is out of plan usage or
credits; it stores the events and ignores them. The canonical "out of credits"
signal is a live `rate_limit_event` with:

```json
"rate_limit_info": {
  "status": "rejected",
  "errorCode": "credits_required",
  "canUserPurchaseCredits": true,
  "hasChargeableSavedPaymentMethod": true
}
```

A plain `rejected` without `credits_required` is a plan-window limit that resets.
`billing_error` and `account_on_hold` are different failures and must not get a
reset countdown.

## What the CLI gives us

### 1. Live plan/quota state — `rate_limit_event.rate_limit_info`

| Field | Meaning |
|---|---|
| `status` | `allowed`, `allowed_warning` or `rejected` |
| `rateLimitType` | `five_hour`, `seven_day`, `seven_day_opus`, `seven_day_sonnet` or `overage` |
| `utilization` | Fraction of the window used, `0–1` |
| `resetsAt` | Unix seconds when this window resets |
| `overageStatus` | Status of pay-as-you-go usage credits |
| `overageResetsAt` | Unix seconds for the overage window |
| `overageDisabledReason` | Why credits cannot be used, e.g. `org_level_disabled` |
| `errorCode` | `credits_required` when included usage is exhausted |
| `canUserPurchaseCredits` | Whether the authenticated user can buy credits |
| `hasChargeableSavedPaymentMethod` | Whether a payment method is on file |
| `overageEnabled` | Whether the account has usage credits turned on |
| `isUsingOverage` | Observed flag: the session is currently spending credits |
| `unifiedWindows` | Observed per-window map: `{ utilization, resetsAt }` for several windows |

The public TypeScript type documents the first set; the Python SDK and real
events add `rateLimitType`, `overageStatus`, `overageDisabledReason`,
`isUsingOverage` and `unifiedWindows`. Treat the extra fields as optional.

`rate_limit_event` can omit top-level `utilization`; per-window numbers may live
only under `unifiedWindows`. Do not render a missing number as 0%.

### 2. Why the turn ended — `assistant.error`

Values:

`authentication_failed`, `oauth_org_not_allowed`, `account_on_hold`,
`billing_error`, `rate_limit`, `overloaded`, `invalid_request`,
`model_not_found`, `server_error`, `max_output_tokens`, `cloud_credential_error`,
`unknown`.

Key distinctions:

- `rate_limit` is a 429 against quota or rate limit; it does not by itself say
  "credits are required".
- `overloaded` is a 529 capacity error, not a usage failure. Retry, do not sell
  credits.
- `billing_error` and `account_on_hold` are account/billing states, not plan
  windows. No reset countdown.
- `authentication_failed` and `oauth_org_not_allowed` are auth/org policy.

The field lives on the assistant event, not `message.error`. The current app's
`AssistantEvent` type does not include it.

### 3. Retry progress — `system/api_retry`

| Field | Meaning |
|---|---|
| `attempt` | Current attempt, starts at 1 |
| `max_retries` | Total retries permitted |
| `retry_delay_ms` | Milliseconds until the next attempt |
| `error_status` | HTTP status of the failed attempt, or `null` |
| `error` | Category, same enum as `assistant.error` |
| `no_response` | Optional `{ waited_ms, retry_wait_ms }` when no headers arrived |

This is the only source for "Retrying in 8s (2/5)" while a turn is still alive.

### 4. Turn outcome — `result`

Useful fields: `subtype`, `is_error`, `api_error_status`, `errors[]`,
`total_cost_usd`.

- The error arm's `errors[]` is a text fallback when no structured cause exists.
- `api_error_status` is the HTTP code when present.
- `total_cost_usd` is a **local estimate**, not plan billing. Never use it as
  credit spend.

### 5. Detailed plan report — `assistant.usage_report`

Delivered on the assistant message that carries a `/usage` result, when the
session authenticates with a claude.ai credential, has a known plan or the
`user:profile` scope, and is not on usage-based billing.

```ts
rate_limits: {
  limits: Array<{
    kind: string          // session, weekly_all, weekly_scoped, ...
    group: string         // session, weekly, ...
    percent: number       // 0–100
    resets_at: string | null // ISO 8601
    scope?: { model?: { display_name: string } | null; surface?: { display_name: string } | null } | null
    severity: string      // normal, warning, critical
    is_active: boolean    // row to show in a single-value indicator
  }> | null
  extra_usage?: {
    is_enabled: boolean
    monthly_limit: number | null
    used_credits: number | null
    utilization: number | null
    currency?: string | null
  } | null
} | null
```

Render the server's rows verbatim: classify by `kind`, group by `group`, and use
`scope.model.display_name` for scoped rows. `limits: null` means no report;
`limits: []` means the server reported no meters. They are not the same.

`extra_usage` amounts are **minor units** (cents for USD). `monthly_limit: null`
is not "unlimited" on Team/Enterprise.

### 6. On-demand refresh — undocumented `get_usage`

The CLI answers an undocumented `get_usage` control request with the same
`rate_limits` shape, without a transcript turn. It has been observed on 2.1.220;
it can return `null` and is rate-limited. Our CLI is 2.1.327, so it is worth a
probe, but treat it as optional/experimental. `/usage` remains the documented
path and adds a user turn.

## What the app does today

- The production session path is `SessionRegistry` → SSE → `sessions.ts`. Every
  event is stored per loaded session.
- `model.ts` understands assistant, user, task system events and result. It
  ignores `rate_limit_event`, `usage_report`, `api_retry`, `assistant.error` and
  `result.errors`.
- There is **no account-wide usage store**. The server sees all live sessions; the
  client drops events for sessions it has not loaded (`applyEvent` returns early).
  A background session's usage event never reaches the UI.
- Rate-limit events are live-only in this app: none were found in the local JSONL.
  After a server restart or an old session, usage is unknown until a new event.
- `ContextStatus` is **session context**, not plan usage. Do not conflate the
  ring around the composer dot with account usage.

## State model

Use one account-level snapshot, not a per-session field:

```ts
type UsageStatus =
  | 'unknown'
  | 'ok'
  | 'warning'
  | 'critical'
  | 'blocked'
  | 'credits_required'
  | 'overage'
  | 'billing'
  | 'account_hold'
  | 'auth'
  | 'retrying'
```

Suggested data:

- `windows`: merged per-window `{ kind, utilization, resetsAt, status, source }`
- `credits`: `{ required, canPurchase, hasPaymentMethod, overageEnabled, overageStatus, overageDisabledReason, isUsingOverage }`
- `extraUsage`: `{ enabled, monthlyLimit, usedCredits, utilization, currency }`
- `retry`: `{ attempt, maxRetries, delayMs, errorStatus, error }`
- `lastError`: the terminal assistant/result cause
- `updatedAt`, `stale`

Rules:

- Merge per window. A `seven_day` allowed event must not clear a `five_hour`
  rejection.
- Status precedence: credits/blocked > critical > warning > allowed; billing,
  account hold and auth are separate terminal states; overloaded is transient.
- When `resetsAt` passes, show "reset time passed · retry", not a stale blocked
  state.
- Normalize `utilization` (0–1) and `percent` (0–100), and `resetsAt` (seconds)
  vs `resets_at` (ISO) at parse time.
- `unknown` is a real state; no event is not 0%.

## Visual proposal

### Ambient: account chip + popover

A small account usage chip in shared chrome (titlebar or rail footer), muted at
normal, amber at warning, red at blocked/credits. Hover/focus opens a portalled
popover:

```
ACCOUNT USAGE                     updated 12s ago
5-hour        ████████░░  82%     resets in 24m
7-day         ███░░░░░░░  31%     resets Thu 9:00 AM
Opus weekly   ████████░░  88%     resets ...
Usage credits ██░░░░░░░░  $1.20 / $20
[Check usage]  [Manage billing]
```

Use the existing `ContextStatus` focus/position behaviour. Fixed width, tabular
numbers, no layout shift.

### Contextual: composer strip

One line above the composer card:

- warning: `5-hour limit · 82% used · resets in 24m`
- blocked: `5-hour limit reached · resets 3:42 PM (1h 12m)` + `Retry after reset`
- credits: `Included usage exhausted · usage credits required` + `Buy credits`
- overage: `Using usage credits · $1.20 of $20 this month`
- billing: `Billing needs attention · update payment method`
- retry: `Rate limited · retrying in 8s (2/5)`

Keep the composer card. Disable send for blocked/billing/credits, keep attachments
and the queue visible.

### Durable: transcript block

At the failed turn, render a labelled block inside the shared transcript:

```
USAGE LIMIT
5-hour limit reached. Resets at 3:42 PM · in 1h 12m.
[Retry after reset]
```

For credits, use the actual CTA logic below. For billing/account hold, do not show
a reset. The block survives reload if the error/result is in the JSONL; the strip
covers the current live state.

### Transient: retry ticker

A compact line in the composer status area or at the end of the transcript:

`Rate limited · retrying in 8s (2/5)`

Do not create a transcript block per attempt. Replace it with the terminal block
when retries end.

### Details: usage popover/sheet

Use `limits[]` and `extra_usage` verbatim. Show "updated" time and "Check usage"
only if we adopt `get_usage`; otherwise the rows come from live rate events and
may be partial. Keep "Manage billing" as a deep link, not an in-app purchase.

## CTA logic for credits

- `credits_required` + `canUserPurchaseCredits` + `hasChargeableSavedPaymentMethod`
  → **Buy credits**
- can purchase, no saved method → **Add payment method**
- cannot purchase → **Ask your admin** / "Usage credits aren't available for this
  account"
- `overageDisabledReason: "org_level_disabled"` → "Usage credits are disabled by
  your organization"
- `overageEnabled: false` → "Usage credits are off for this account"

No dead buttons: if there is no real destination, render text, not a disabled
purchase control.

## Do not

- Do not show a percentage for a window with no `utilization`.
- Do not tell a user to buy credits for `overloaded` (529) or `billing_error`.
- Do not use `total_cost_usd` as credit spend.
- Do not put plan usage in the session stats row; it is account-level.
- Do not replace the composer or veil the transcript. Keep the user in context.
- Do not silently send prompts to a cloud billing check.

## Implementation sketch

1. Add types for `rate_limit_event`, `usage_report`, `api_retry`, assistant error
   and result errors.
2. Add a pure parser/reducer in `app/src/usage.ts` and a server `UsageTracker` in
   `SessionRegistry` that merges every live session.
3. Expose one `usage` snapshot over `/api/sessions` and SSE `state`; the client
   can fall back to the selected session's events.
4. Add a `UsageStatus` component with `chip`, `strip`, `block`, `popover` and
   `ticker` variants. Reuse the `ContextStatus` popover mechanics.
5. Render the block through the shared transcript renderer, not a fork.
6. Add fixtures for warning, blocked, credits-required (buy/no payment/org),
   overage, billing, retry and unknown.
7. Verify `/` and `?session=…` at 1440/800/480, storybook and mock; no create
   POST from a blocked send.

## Open questions

- Ambient home: titlebar chip, rail footer, or composer meta? Titlebar is present
  in both draft and session; rail footer is semantically cleaner but disappears
  when the rail is closed.
- Do we adopt the undocumented `get_usage` refresh, or passive events only?
- On block, should send be disabled or allowed to queue until reset?
- Should the first slice cover blocked states only, or the full ambient meter?
- Do we want the usage popover and the context popover to share a shortcut?

## Sources

- Agent SDK TypeScript reference (`SDKRateLimitEvent`, `SDKAssistantMessage`,
  `SDKUsageReport`, `SDKAPIRetryMessage`): <https://code.claude.com/docs/en/agent-sdk/typescript>
- Agent SDK Python `RateLimitInfo`: <https://code.claude.com/docs/en/agent-sdk/python>
- Claude Code headless API retry fields: <https://code.claude.com/docs/en/headless>
- Observed `compact_boundary` / rate-limit event shapes in local Claude JSONL and
  community captures; treat undocumented fields as optional.
- Usage credits overview: <https://support.claude.com/en/articles/12429409-extra-usage-for-paid-claude-plans>
