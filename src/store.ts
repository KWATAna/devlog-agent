import type { Ticket } from "./contracts.js";

type Order = {
  customerId: string;
  deliveredOn: string | null;
  finalSale: boolean;
  returnOpen: boolean;
};

// Synthetic single-item orders for the offline demo.
const orders = new Map<string, Order>([
  ["ORD-1001", { customerId: "CUS-101", deliveredOn: "2026-11-01", finalSale: false, returnOpen: false }],
  ["ORD-1002", { customerId: "CUS-101", deliveredOn: "2026-11-01", finalSale: true, returnOpen: false }],
  ["ORD-1003", { customerId: "CUS-102", deliveredOn: "2026-11-12", finalSale: false, returnOpen: false }],
  ["ORD-1004", { customerId: "CUS-101", deliveredOn: null, finalSale: false, returnOpen: false }],
  ["ORD-1005", { customerId: "CUS-101", deliveredOn: "2026-11-08", finalSale: false, returnOpen: true }],
]);

export function lookupOrder(customerId: string, orderId: string) {
  const order = orders.get(orderId);
  if (order?.customerId !== customerId) return undefined;
  const { deliveredOn, finalSale, returnOpen } = order;
  return { deliveredOn, finalSale, returnOpen };
}

export function getReturnPolicy() {
  return { id: "RET-2026-01", windowDays: 30 } as const;
}

export function assessReturn(
  order: NonNullable<ReturnType<typeof lookupOrder>>,
  policy: ReturnType<typeof getReturnPolicy>,
  receivedOn: Ticket["receivedOn"],
) {
  if (order.returnOpen) return "return_already_open";
  if (!order.deliveredOn || order.deliveredOn > receivedOn) return "delivery_unconfirmed";
  if (order.finalSale) return "final_sale";

  const daysSinceDelivery = (Date.parse(receivedOn) - Date.parse(order.deliveredOn)) / 86_400_000;
  return daysSinceDelivery <= policy.windowDays ? "within_window" : "outside_window";
}
