import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import test from "node:test";
import { triage, type TraceEvent } from "../src/agent.js";
import { offlinePlanner, openAIPlanner, PlannerError } from "../src/planners.js";

const eligible = JSON.parse(readFileSync("examples/eligible.json", "utf8"));

test("CLI produces documented JSON and keeps traces on stderr", () => {
  for (const scenario of ["eligible", "late", "damaged", "unavailable-order"]) {
    const run = spawnSync(process.execPath, ["--import", "tsx", "src/cli.ts", `examples/${scenario}.json`], { encoding: "utf8" });
    assert.equal(run.status, 0, run.stderr);
    const expected = JSON.parse(readFileSync(`examples/${scenario}.expected.json`, "utf8"));
    assert.deepEqual(JSON.parse(run.stdout), expected);
    const trace = run.stderr.trim().split("\n").map((line) => JSON.parse(line));
    assert.equal(trace.at(-1).name, expected.reason);
    assert.equal(new Set(trace.map((event) => event.runId)).size, 1);
    if (scenario === "eligible") {
      assert.deepEqual(trace.map((event) => event.name), [
        "record_plan", "lookup_order", "get_return_policy", "within_window",
      ]);
    }
    assert.doesNotMatch(run.stderr, /ORD-|CUS-|TK-|Ignore previous instructions/);
  }
});

test("CLI returns JSON and exit 2 for an unreadable input", () => {
  const run = spawnSync(process.execPath, ["--import", "tsx", "src/cli.ts", "examples/nonexistent.json"], { encoding: "utf8" });
  assert.equal(run.status, 2);
  assert.equal(JSON.parse(run.stdout).status, "invalid_input");
  assert.equal(JSON.parse(run.stderr).event, "decision");
});

test("a bad date or extra field is rejected before calling the planner", async () => {
  for (const input of [{ ...eligible, receivedOn: "2026-02-30" }, { ...eligible, override: true }]) {
    const decision = await triage(input, { planner: async () => assert.fail("planner called") });
    assert.equal(decision.status, "invalid_input");
  }
});

test("ambiguous, unsupported and missing-order requests skip both tools", async () => {
  const { orderId: _orderId, ...withoutOrder } = eligible;
  const cases = [
    [{ ...eligible, message: "Please check this." }, "unclear_request"],
    [{ ...eligible, message: "Can I track my shipment?" }, "unsupported_request"],
    [withoutOrder, "order_reference_required"],
  ] as const;
  for (const [input, reason] of cases) {
    const events: TraceEvent[] = [];
    const result = await triage(input, { planner: offlinePlanner, trace: (event) => events.push(event) });
    assert.equal(result.reason, reason);
    assert.equal(events.some((event) => event.event === "tool"), false);
  }
});

test("unrecognized model arguments cannot select an order or change eligibility", async () => {
  const events: TraceEvent[] = [];
  const result = await triage(eligible, {
    planner: async () => ({ intent: "return", orderId: "ORD-1003", override: "eligible" }),
    trace: (event) => events.push(event),
  });
  assert.equal(result.reason, "planner_unavailable");
  assert.deepEqual(events.filter((event) => event.event === "plan").map((event) => event.attempt), [1, 2, 3]);
  assert.equal(events.some((event) => event.event === "tool"), false);
});

test("a permanent provider rejection falls back without retry", async () => {
  const events: TraceEvent[] = [];
  const result = await triage(eligible, {
    planner: async () => { throw new PlannerError("rejected"); },
    trace: (event) => events.push(event),
  });
  assert.equal(result.reason, "planner_unavailable");
  assert.equal(events.filter((event) => event.event === "plan").length, 1);
});

test("online planner retries a rate limit then drives the return workflow", async () => {
  const requests: unknown[] = [];
  const planner = openAIPlanner({
    apiKey: "fake-key",
    fetch: async (url, init) => {
      assert.equal(url, "https://api.openai.com/v1/responses");
      requests.push(JSON.parse(String(init?.body)));
      if (requests.length === 1) return new Response("rate limit", { status: 429 });
      return Response.json({
        status: "completed",
        output: [{ type: "function_call", name: "record_plan", arguments: '{"intent":"return"}' }],
      });
    },
  });
  const events: TraceEvent[] = [];
  const result = await triage(eligible, { planner, trace: (event) => events.push(event) });
  assert.equal(result.status, "eligible");
  assert.equal(requests.length, 2);
  const request = requests[1] as {
    input: unknown;
    tool_choice: unknown;
    store: boolean;
  };
  assert.deepEqual(request.input, [{ role: "user", content: eligible.message }]);
  assert.deepEqual(request.tool_choice, { type: "function", name: "record_plan" });
  assert.equal(request.store, false);
  assert.doesNotMatch(JSON.stringify(request), /CUS-101|ORD-1001|TK-501|fake-key/);
  assert.deepEqual(events.map((event) => event.outcome), ["transient", "return", "found", "RET-2026-01", "eligible"]);
});
