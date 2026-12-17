import assert from "node:assert/strict";
import test from "node:test";
import { assessReturn, getReturnPolicy, lookupOrder } from "../src/store.js";

test("delivery day and day 30 count toward the policy window", () => {
  const order = lookupOrder("CUS-101", "ORD-1001");
  assert.ok(order);
  const policy = getReturnPolicy();
  assert.equal(assessReturn(order, policy, "2026-11-01"), "within_window");
  assert.equal(assessReturn(order, policy, "2026-12-01"), "within_window");
  assert.equal(assessReturn(order, policy, "2026-12-02"), "outside_window");
  assert.equal(assessReturn(order, policy, "2026-10-31"), "delivery_unconfirmed");
});

test("special order states take precedence over the standard window", () => {
  const policy = getReturnPolicy();
  const cases = [
    ["ORD-1002", "final_sale"],
    ["ORD-1004", "delivery_unconfirmed"],
    ["ORD-1005", "return_already_open"],
  ] as const;
  for (const [orderId, expected] of cases) {
    const order = lookupOrder("CUS-101", orderId);
    assert.ok(order);
    assert.equal(assessReturn(order, policy, "2026-12-01"), expected);
  }
});

test("a missing order and another customer's order have the same lookup result", () => {
  assert.equal(lookupOrder("CUS-101", "ORD-1003"), undefined);
  assert.equal(lookupOrder("CUS-101", "ORD-9999"), undefined);
});
