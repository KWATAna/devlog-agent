import { z } from "zod";

export const ticketSchema = z.strictObject({
  ticketId: z.string().regex(/^TK-[0-9]{1,12}$/),
  customerId: z.string().regex(/^CUS-[0-9]{1,12}$/),
  orderId: z.string().regex(/^ORD-[0-9]{1,12}$/).optional(),
  receivedOn: z.iso.date(),
  message: z.string().trim().min(1).max(2_000),
});

export type Ticket = z.infer<typeof ticketSchema>;

export const intents = ["return", "damaged", "ambiguous", "out_of_scope"] as const;
export const planSchema = z.strictObject({ intent: z.enum(intents) });
export type Intent = (typeof intents)[number];
export type Planner = (message: string) => Promise<unknown>;

export type TraceFields = {
  event: "plan" | "tool" | "decision";
  name: string;
  outcome: string;
  attempt?: number;
  durationMs?: number;
};
