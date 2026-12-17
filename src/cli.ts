import { createReadStream } from "node:fs";
import { randomUUID } from "node:crypto";
import { makeDecision, triage, type TraceEvent } from "./agent.js";
import { offlinePlanner, openAIPlanner } from "./planners.js";

const writeTrace = (event: TraceEvent) => process.stderr.write(JSON.stringify(event) + "\n");

async function readTicket(path: string): Promise<unknown> {
  const byteLimit = 16 * 1024;
  const chunks: Buffer[] = [];
  // Read at most one byte past the limit so oversized files fail predictably.
  for await (const chunk of createReadStream(path, { end: byteLimit })) chunks.push(chunk);
  const bytes = Buffer.concat(chunks);
  if (bytes.length > byteLimit) return null;
  return JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(bytes)) as unknown;
}

async function main(args: string[]) {
  const argsWithoutOnline = args[0] === "--online" ? args.slice(1) : args;
  const online = argsWithoutOnline !== args;
  if (args.length === 1 && args[0] === "--help") {
    console.log("Usage: npm run triage -- [--online] <ticket.json>");
    return;
  }

  let result: ReturnType<typeof makeDecision>;
  const apiKey = process.env.OPENAI_API_KEY?.trim();
  if (online && !apiKey) {
    result = makeDecision("configuration_error");
    writeTrace({
      runId: randomUUID(), at: new Date().toISOString(), event: "decision",
      name: result.reason, outcome: result.status,
    });
  } else {
    const [path] = argsWithoutOnline;
    const input = argsWithoutOnline.length === 1 && path
      ? await readTicket(path).catch(() => null)
      : null;
    const model = process.env.OPENAI_MODEL?.trim();
    const planner = online && apiKey
      ? openAIPlanner({ apiKey, ...(model ? { model } : {}) })
      : offlinePlanner;
    result = await triage(input, { planner, trace: writeTrace });
  }

  console.log(JSON.stringify(result, null, 2));
  if (result.status === "invalid_input" || result.status === "configuration_error") process.exitCode = 2;
}

await main(process.argv.slice(2));
