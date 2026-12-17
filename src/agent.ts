import { randomUUID } from "node:crypto";
import { performance } from "node:perf_hooks";
import { setTimeout as sleep } from "node:timers/promises";
import { planSchema, ticketSchema, type Intent, type Planner, type TraceFields } from "./contracts.js";
import { PlannerError } from "./planners.js";
import { assessReturn, getReturnPolicy, lookupOrder } from "./store.js";

const decisions = {
  within_window: ["eligible", "The order meets the standard return rules. A support specialist can confirm item condition and arrange the return."],
  outside_window: ["ineligible", "The ticket was received after the standard return window."],
  final_sale: ["ineligible", "The order is marked final sale under the standard return policy."],
  delivery_unconfirmed: ["manual_review", "A support specialist needs to verify delivery before assessing the return."],
  return_already_open: ["manual_review", "A return is already open. A support specialist should review the existing case."],
  damage_or_wrong_item: ["manual_review", "A support specialist should review the damage, defect or wrong-item claim."],
  unclear_request: ["needs_information", "Please clarify what happened and what help you need with the order."],
  order_reference_required: ["needs_information", "Please select the order in the support portal so the team can assess the return."],
  order_unavailable: ["needs_information", "The selected order is unavailable for this request. Please select an order from your account."],
  unsupported_request: ["out_of_scope", "This request is outside returns triage. Please contact general support."],
  planner_unavailable: ["manual_review", "The request could not be classified reliably. A support specialist should review the ticket."],
  invalid_input: ["invalid_input", "Provide a valid ticket JSON file. See the README for the required fields."],
  configuration_error: ["configuration_error", "Online mode requires OPENAI_API_KEY."],
} as const;

type Reason = keyof typeof decisions;
type DecisionContext = { ticketId?: string; intent?: Intent; policyId?: string };

export function makeDecision(
  reason: Reason,
  context: DecisionContext = {},
) {
  const [status, summary] = decisions[reason];
  return {
    schemaVersion: 1,
    ticketId: context.ticketId ?? null,
    intent: context.intent ?? null,
    status,
    reason,
    policyId: context.policyId ?? null,
    summary,
  };
}

export type TraceEvent = TraceFields & { runId: string; at: string };

export async function triage(
  input: unknown,
  options: { planner: Planner; trace?: (event: TraceEvent) => void },
) {
  const runId = randomUUID();
  const trace = (event: TraceFields) => options.trace?.({ runId, at: new Date().toISOString(), ...event });
  const parsed = ticketSchema.safeParse(input);
  const context: DecisionContext = {};

  function finish(reason: Reason) {
    const decision = makeDecision(reason, context);
    trace({ event: "decision", name: reason, outcome: decision.status });
    return decision;
  }

  if (!parsed.success) return finish("invalid_input");
  const { ticketId, customerId, orderId, receivedOn, message } = parsed.data;
  context.ticketId = ticketId;

  for (let attempt = 1; attempt <= 3; attempt++) {
    const start = performance.now();
    try {
      const plan = planSchema.safeParse(await options.planner(message));
      if (!plan.success) throw new PlannerError("invalid_plan");
      context.intent = plan.data.intent;
      trace({ event: "plan", name: "record_plan", outcome: plan.data.intent, attempt, durationMs: Math.round(performance.now() - start) });
      break;
    } catch (error) {
      const code = error instanceof PlannerError ? error.code : "unexpected";
      trace({ event: "plan", name: "record_plan", outcome: code, attempt, durationMs: Math.round(performance.now() - start) });
      if (code === "rejected" || code === "unexpected" || attempt === 3) return finish("planner_unavailable");
      await sleep(100 * 2 ** (attempt - 1));
    }
  }

  switch (context.intent) {
    case "damaged": return finish("damage_or_wrong_item");
    case "ambiguous": return finish("unclear_request");
    case "out_of_scope": return finish("unsupported_request");
    case undefined: return finish("planner_unavailable");
    case "return": break;
  }

  if (!orderId) return finish("order_reference_required");
  const lookupStart = performance.now();
  const order = lookupOrder(customerId, orderId);
  trace({ event: "tool", name: "lookup_order", outcome: order ? "found" : "unavailable", durationMs: Math.round(performance.now() - lookupStart) });
  if (!order) return finish("order_unavailable");

  const policyStart = performance.now();
  const policy = getReturnPolicy();
  trace({ event: "tool", name: "get_return_policy", outcome: policy.id, durationMs: Math.round(performance.now() - policyStart) });
  context.policyId = policy.id;
  return finish(assessReturn(order, policy, receivedOn));
}
