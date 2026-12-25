// One-time helper for phase 3: writes a `tags:` line into each signal of each company file,
// right before its `status:` line. Tags are the controlled words the matcher reads.
// Safe to run twice: it replaces an existing tags line.
//   node scripts/tag-registry.mjs
import { readFileSync, writeFileSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const dir = join(dirname(fileURLToPath(import.meta.url)), "..", "registry");

const T = {
  anthropic: { legal_purpose: ["benefit_corp"], ownership: ["founders", "public"], mission_guardian: ["present"], founder_control: ["control"], governance_fortress: ["strong"], market_pressure: ["medium"], capital_allocation: ["reinvest"], customer_outcomes: ["penalty"] },
  asana: { founder_control: ["control"], governance_fortress: ["some"], market_pressure: ["medium"], capital_allocation: ["returns"], customer_outcomes: ["none_found"] },
  "ben-and-jerrys": { legal_purpose: ["none"], b_corp: ["certified"], ownership: ["parent"], mission_guardian: ["disputed"], founder_control: ["none"], market_pressure: ["high"] },
  bosch: { ownership: ["foundation"], mission_guardian: ["present"], founder_control: ["none"], governance_fortress: ["strong"], market_pressure: ["low"], capital_allocation: ["reinvest"], customer_outcomes: ["penalty"] },
  carlsberg: { ownership: ["foundation", "public"], mission_guardian: ["present"], founder_control: ["none"], governance_fortress: ["strong"], market_pressure: ["medium"], capital_allocation: ["balanced"], customer_outcomes: ["penalty"] },
  cloudflare: { founder_control: ["control"], governance_fortress: ["some"], market_pressure: ["medium"], capital_allocation: ["reinvest"], customer_outcomes: ["none_found"] },
  costco: { ownership: ["public"], founder_control: ["none"], governance_fortress: ["some"], market_pressure: ["high"], capital_allocation: ["returns"], customer_outcomes: ["penalty"] },
  "devoted-health": { ownership: ["venture"], founder_control: ["leads"], mission_drive: ["present"], market_pressure: ["medium"], customer_outcomes: ["penalty"] },
  etsy: { legal_purpose: ["none"], b_corp: ["former"], ownership: ["public"], founder_control: ["none"], governance_fortress: ["some"], market_pressure: ["high", "activist_on_board"], capital_allocation: ["returns"] },
  grundfos: { ownership: ["foundation"], mission_guardian: ["present"], founder_control: ["leads"], governance_fortress: ["strong"], market_pressure: ["low"], capital_allocation: ["balanced"], customer_outcomes: ["recall"] },
  "h-e-b": { ownership: ["family", "employees"], founder_control: ["leads"], market_pressure: ["low"], capital_allocation: ["reinvest"], customer_outcomes: ["penalty"] },
  hershey: { ownership: ["foundation", "public"], mission_guardian: ["present"], founder_control: ["none"], governance_fortress: ["strong"], market_pressure: ["medium"], capital_allocation: ["returns"], customer_outcomes: ["recall"] },
  ikea: { ownership: ["foundation"], mission_guardian: ["present"], founder_control: ["none"], governance_fortress: ["strong"], market_pressure: ["low"], capital_allocation: ["reinvest"], customer_outcomes: ["recall"] },
  kickstarter: { legal_purpose: ["benefit_corp"], ownership: ["venture"], founder_control: ["leads"], market_pressure: ["medium"], capital_allocation: ["reinvest"] },
  "king-arthur-baking": { legal_purpose: ["benefit_corp"], b_corp: ["certified"], ownership: ["employees"], founder_control: ["none"], governance_fortress: ["some"], market_pressure: ["low"], capital_allocation: ["reinvest"], customer_outcomes: ["recall"] },
  lemonade: { legal_purpose: ["benefit_corp"], b_corp: ["certified"], ownership: ["public"], founder_control: ["leads"], governance_fortress: ["some"], market_pressure: ["high"], capital_allocation: ["reinvest"], customer_outcomes: ["penalty"] },
  mozilla: { legal_purpose: ["nonprofit"], ownership: ["foundation"], mission_guardian: ["present"], founder_control: ["none"], governance_fortress: ["strong"], market_pressure: ["low"], customer_outcomes: ["none_found"] },
  "novo-nordisk": { ownership: ["foundation", "public"], mission_guardian: ["present"], founder_control: ["none"], governance_fortress: ["strong"], market_pressure: ["medium"], capital_allocation: ["balanced"], customer_outcomes: ["warning"] },
  novonesis: { ownership: ["foundation", "public"], mission_guardian: ["present"], founder_control: ["none"], governance_fortress: ["strong"], market_pressure: ["medium"], capital_allocation: ["balanced"] },
  openai: { legal_purpose: ["benefit_corp"], ownership: ["foundation", "venture"], mission_guardian: ["present"], founder_control: ["leads"], governance_fortress: ["strong"], market_pressure: ["high"], customer_outcomes: ["warning"] },
  patagonia: { legal_purpose: ["benefit_corp"], b_corp: ["certified"], ownership: ["foundation"], mission_guardian: ["present"], founder_control: ["leads"], governance_fortress: ["strong"], market_pressure: ["low"], capital_allocation: ["reinvest"], customer_outcomes: ["recall"] },
  publix: { ownership: ["employees"], founder_control: ["none"], governance_fortress: ["strong"], market_pressure: ["low"], capital_allocation: ["balanced"], customer_outcomes: ["penalty"] },
  rei: { ownership: ["cooperative"], mission_guardian: ["weak"], founder_control: ["none"], market_pressure: ["low"], capital_allocation: ["reinvest"], customer_outcomes: ["recall"] },
  rolex: { ownership: ["foundation"], mission_guardian: ["present"], founder_control: ["none"], governance_fortress: ["strong"], market_pressure: ["low"], capital_allocation: ["reinvest"], customer_outcomes: ["penalty"] },
  signal: { legal_purpose: ["nonprofit"], ownership: ["foundation"], mission_guardian: ["present"], founder_control: ["leads"], market_pressure: ["low"], capital_allocation: ["reinvest"], customer_outcomes: ["penalty"] },
  twilio: { founder_control: ["none"], governance_fortress: ["some"], market_pressure: ["high", "activist_on_board"], capital_allocation: ["returns"], customer_outcomes: ["none_found"] },
  vanguard: { ownership: ["cooperative"], market_pressure: ["low"], customer_outcomes: ["penalty"] },
  "w-l-gore": { ownership: ["family", "employees"], founder_control: ["leads"], market_pressure: ["low"], capital_allocation: ["reinvest"], customer_outcomes: ["recall"] },
  "warby-parker": { legal_purpose: ["benefit_corp"], b_corp: ["certified"], ownership: ["founders", "public"], founder_control: ["control"], governance_fortress: ["strong"], market_pressure: ["medium"], capital_allocation: ["balanced"], customer_outcomes: ["penalty"] },
  zeiss: { ownership: ["foundation"], mission_guardian: ["present"], founder_control: ["none"], governance_fortress: ["strong"], market_pressure: ["low"], capital_allocation: ["reinvest"], customer_outcomes: ["recall"] },
};

for (const [id, signals] of Object.entries(T)) {
  const file = join(dir, `${id}.yaml`);
  const eol = readFileSync(file, "utf8").includes("\r\n") ? "\r\n" : "\n";
  const lines = readFileSync(file, "utf8").split(/\r?\n/);
  const start = lines.findIndex((l) => l === "signals:");
  if (start < 0) throw new Error(`${id}: no signals block`);
  for (const [signal, tags] of Object.entries(signals)) {
    const head = lines.findIndex((l, i) => i > start && l === `  ${signal}:`);
    if (head < 0) throw new Error(`${id}: no ${signal} signal`);
    let end = lines.findIndex((l, i) => i > head && /^  \S/.test(l));
    if (end < 0) end = lines.length;
    const existing = lines.findIndex((l, i) => i > head && i < end && l.startsWith("    tags:"));
    if (existing >= 0) lines.splice(existing, 1);
    const status = lines.findIndex((l, i) => i > head && i < end && l.startsWith("    status:"));
    if (status < 0) throw new Error(`${id}: ${signal} has no status line`);
    lines.splice(status, 0, `    tags: [${tags.join(", ")}]`);
  }
  writeFileSync(file, lines.join(eol));
  console.log(`${id}: ${Object.keys(signals).length} signals tagged`);
}
