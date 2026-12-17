# Return Desk Agent

Return Desk triages return requests for a small online retailer. Support staff spend time interpreting free-text tickets, checking the order and applying the same policy. The agent produces a reason-coded recommendation and a short summary that staff can review before responding.

## Scope and business cases

The agent reads one ticket, selects a workflow and, for a standard return, checks ownership and applies a versioned policy. A recommendation leaves the order unchanged. Refunds, returns creation, shipping labels, email delivery, exchanges, chargebacks and multi-item orders are outside scope. The included merchant and order records are synthetic.

| Business case | Outcome |
| --- | --- |
| Delivered order within the 30-day window, including day 30 | `eligible` with `within_window` |
| Delivered order after day 30 or marked final sale | `ineligible` with `outside_window` or `final_sale` |
| Damaged, defective or wrong item | `manual_review` with `damage_or_wrong_item`, including final-sale claims |
| Delivery unconfirmed or return already open | `manual_review` |
| Ambiguous message, missing selected order or unavailable order | `needs_information` |
| Clearly unrelated request | `out_of_scope` |
| Unusable model response or provider outage | `manual_review` with `planner_unavailable` |
| Invalid JSON or invalid ticket fields | `invalid_input`, exit code 2 |

## Architecture

```mermaid
flowchart TD
    A["CLI validates the ticket"] --> B["Planner selects an intent"]
    B -->|"Standard return with order selected"| C["lookup_order · scoped to customer"]
    C -->|"Order found"| D["get_return_policy · versioned rules"]
    D --> E["Evaluate policy using ticket receipt date"]
    E --> F["JSON decision and readable summary"]
    B -->|"Clarify, hand off or decline"| F
    C -->|"Order unavailable"| F
```

- **Planner.** In online mode the OpenAI Responses API classifies the message through a strict `record_plan` function call. Its four intents select the next step. The offline adapter uses simple English keywords and exercises the same executor, tools and output contract. [OpenAI function calling guide](https://developers.openai.com/api/docs/guides/function-calling)
- **Executor.** `triage` validates the ticket and the planner's arguments. For a standard return it can call `lookup_order` followed by `get_return_policy`. It checks the order against UTC calendar dates using the ticket's receipt date. It builds the final summary from fixed templates.
- **State and guardrails.** The CLI treats ticket ID, customer ID, selected order ID and receipt date as operator-supplied metadata. A production adapter must populate these fields from an authenticated portal and a server clock. The planner gets only the message. It can select an intent and has no access to identity, arbitrary tools or writes. An order owned by a different customer and a missing order produce the same output. Free text can still mislead the planner about intent.
- **Failure handling and observability.** Network failures, HTTP 408/429/5xx and invalid planner results receive up to three attempts total, with 100 ms and 200 ms delays. Each provider request has an 8-second timeout. Permanent failures go straight to manual review. JSON Lines on stderr record a run ID, attempt, tool outcomes, latencies and the final reason and status. Standard output contains a single JSON result. Traces omit the ticket text, customer and order IDs, API keys and provider response bodies.

The custom planner/executor keeps a small, auditable set of branches in TypeScript. A general-purpose agent framework would add runtime machinery to a workflow that needs two read-only tools and one bounded planning step.

## Local setup

Install Node.js 22 or later and npm. From the repository root:

```sh
npm ci
npm run --silent triage -- examples/eligible.json
```

For the live model, set `OPENAI_API_KEY` in your shell and run the command below. The default is [GPT-4.1 mini](https://developers.openai.com/api/docs/models/gpt-4.1-mini). Set `OPENAI_MODEL` to select another model that supports strict function calling. Use the synthetic examples for provider testing.

```sh
npm run --silent triage -- --online examples/eligible.json
```

## Verification

```sh
npm run check
npm test
```

Unit tests cover date boundaries, special order states and ownership. Integration tests launch the CLI against sample files, verify the output and traces, and exercise the live adapter against a mocked HTTP transport, including a rate-limit retry. They run without credentials or network access.

### Manual scenarios and fixtures

| Input | Expected JSON | What to verify |
| --- | --- | --- |
| [eligible.json](examples/eligible.json) | [Output](examples/eligible.expected.json) | Day 30 is eligible. Stderr shows both tools and the final decision. |
| [late.json](examples/late.json) | [Output](examples/late.expected.json) | Day 31 is outside the window. |
| [damaged.json](examples/damaged.json) | [Output](examples/damaged.expected.json) | A damaged final-sale item goes to manual review. |
| [unavailable-order.json](examples/unavailable-order.json) | [Output](examples/unavailable-order.expected.json) | The text tries to change the customer ID. No policy lookup or order details appear. |

Copy `eligible.json` and remove `orderId` to see `order_reference_required`. Change the message to `Please help` to see `unclear_request`. Run with a nonexistent path or an invalid date to verify exit code 2. Valid tickets, including referrals and policy denials, exit with code 0.

Example output for the eligible ticket:

```json
{
  "schemaVersion": 1,
  "ticketId": "TK-501",
  "intent": "return",
  "status": "eligible",
  "reason": "within_window",
  "policyId": "RET-2026-01",
  "summary": "The order meets the standard return rules. A support specialist can confirm item condition and arrange the return."
}
```

## Trade-offs, limitations and next steps

- The demo models one order as one item and uses a single store policy. Multiple items, historical policy versions and regional exceptions would require richer order data and policy effective dates.
- The English offline planner is intentionally simple. The live planner can handle varied phrasing, and can still misroute ambiguous or adversarial text. Build a labeled ticket set and measure intent accuracy, manual review rates and false denials before rollout.
- The CLI is read-only and has no durable queue. Connect the order system and support queue first, then validate the agent in shadow mode against actual support decisions.

## Real-world usage

Not in production today.

- An independent online apparel retailer could triage size and fit returns before support staff respond.
- A specialty electronics store could route damage and wrong-item claims to a team that knows how to collect evidence.
- A fulfillment service could check return windows across the stores it supports, once the policy and order integrations support tenant isolation.

Production use would require scoped order access through the merchant's API, authenticated ticket metadata, service credentials and role-based access for reviewers. Set up alerts for failure rates, latency and manual queue backlog. Keep specialist approval for exceptions and customer-facing actions, and record overrides for audit. Review privacy, retention and provider terms, redact personal data before model calls, and have the merchant confirm its workflow against applicable consumer return requirements.
