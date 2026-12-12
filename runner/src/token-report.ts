/**
 * Weekly token report — no model.
 *
 * Answers one question: **which job is eating the tokens?**
 * Reads usage.jsonl (written by the runner on every model run) and compares
 * the last 7 days with the 7 before.
 *
 * Same contract as the other `run:` jobs: stdout becomes the run record.
 */
import { pathToFileURL } from "node:url";
import { readUsage, type UsageEntry } from "./usage.js";

const DAY = 86_400_000;
const WINDOW = 7 * DAY;

/** 1234567 → "1.2M"; 12345 → "12k". */
export function tk(n: number): string {
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(1)}M`;
  if (n >= 1_000) return `${Math.round(n / 1_000)}k`;
  return String(n);
}

const usd = (n: number) => `$${n.toFixed(2)}`;
const pct = (part: number, whole: number) =>
  whole > 0 ? `${Math.round((part / whole) * 100)}%` : "0%";
const isoDay = (ms: number) => new Date(ms).toISOString().slice(0, 10);

interface Bucket {
  key: string;
  runs: number;
  tokens: number;
  cost: number;
}

function groupBy(entries: UsageEntry[], key: (e: UsageEntry) => string): Bucket[] {
  const map = new Map<string, Bucket>();
  for (const e of entries) {
    const k = key(e) || "(unlabelled)";
    const b = map.get(k) ?? { key: k, runs: 0, tokens: 0, cost: 0 };
    b.runs++;
    b.tokens += e.totalTokens ?? 0;
    b.cost += e.costUsd ?? 0;
    map.set(k, b);
  }
  return [...map.values()].sort((a, b) => b.tokens - a.tokens);
}

/** "ada" and "Ada" are the same persona. */
function personaOf(e: UsageEntry): string {
  const raw = (e.persona ?? e.agent ?? "").trim();
  return raw ? raw[0].toUpperCase() + raw.slice(1).toLowerCase() : "";
}

/** `claude-opus-5-5-20260101` → `opus`. Only the family matters here. */
export function familyOf(e: UsageEntry): string {
  const m = e.models?.[0] ?? "";
  const hit = /(opus|sonnet|haiku|fable)/.exec(m);
  return hit ? hit[1] : m || "(unknown)";
}

const sum = (entries: UsageEntry[], f: (e: UsageEntry) => number) =>
  entries.reduce((acc, e) => acc + (f(e) || 0), 0);

/** Week-over-week change, only when it is big enough to mean something. */
function delta(now: number, before: number): string {
  if (before === 0) return now > 0 ? " (new)" : "";
  const d = Math.round(((now - before) / before) * 100);
  if (Math.abs(d) < 10) return "";
  return ` (${d > 0 ? "+" : "−"}${Math.abs(d)}% vs previous week)`;
}

export function tokenReport(all: UsageEntry[], now = Date.now()): string {
  const week = all.filter((e) => Date.parse(e.ts) >= now - WINDOW);
  const prev = all.filter((e) => {
    const t = Date.parse(e.ts);
    return t < now - WINDOW && t >= now - 2 * WINDOW;
  });

  if (week.length === 0) {
    return (
      `📊 Tokens — no data for the week (${isoDay(now - WINDOW)} → ${isoDay(now)}). ` +
      "Only model runs are recorded; `run:` (shell) jobs spend no tokens."
    );
  }

  const tokens = sum(week, (e) => e.totalTokens);
  const cost = sum(week, (e) => e.costUsd ?? 0);
  const prevTokens = sum(prev, (e) => e.totalTokens);
  const cacheRead = sum(week, (e) => e.cacheReadTokens);

  const byJob = groupBy(week, (e) => e.job);
  const byPersona = groupBy(week, personaOf);
  const byModel = groupBy(week, familyOf);
  const prevByJob = new Map(groupBy(prev, (e) => e.job).map((b) => [b.key, b]));

  const out: string[] = [
    `📊 Tokens ${isoDay(now - WINDOW)}→${isoDay(now)}: **${tk(tokens)}** in ${week.length} runs · ` +
      `${usd(cost)}${delta(tokens, prevTokens)}`,
    "",
    "## Who spent it",
    "",
  ];

  // Top 5 and the rest aggregated: a list of 20 jobs is a dump, not a report.
  for (const b of byJob.slice(0, 5)) {
    out.push(
      `- **${b.key}** — ${tk(b.tokens)} (${pct(b.tokens, tokens)}) · ${b.runs} runs · ` +
        `${tk(Math.round(b.tokens / b.runs))}/run${delta(b.tokens, prevByJob.get(b.key)?.tokens ?? 0)}`,
    );
  }
  const rest = byJob.slice(5);
  if (rest.length > 0) {
    const restTokens = rest.reduce((a, b) => a + b.tokens, 0);
    out.push(`- ${rest.length} other jobs — ${tk(restTokens)} (${pct(restTokens, tokens)})`);
  }

  out.push(
    "",
    "By persona: " + byPersona.slice(0, 5).map((b) => `${b.key} ${pct(b.tokens, tokens)}`).join(" · "),
    "By model: " + byModel.map((b) => `${b.key} ${pct(b.tokens, tokens)}`).join(" · "),
    `Cache: ${pct(cacheRead, tokens)} of the volume is cache reads (new tokens: ${tk(tokens - cacheRead)}).`,
  );

  // What explains the week's change: the biggest rise and fall, in tokens.
  const moves = byJob
    .map((b) => ({ key: b.key, diff: b.tokens - (prevByJob.get(b.key)?.tokens ?? 0) }))
    .filter((m) => Math.abs(m.diff) > tokens * 0.05)
    .sort((a, b) => Math.abs(b.diff) - Math.abs(a.diff))
    .slice(0, 2);
  if (prev.length > 0 && moves.length > 0) {
    out.push("Changed: " + moves.map((m) => `${m.key} ${m.diff > 0 ? "+" : "−"}${tk(Math.abs(m.diff))}`).join(" · "));
  }

  // A run that failed or timed out spent tokens and delivered nothing.
  const wasted = week.filter((e) => e.status && e.status !== "ok");
  if (wasted.length > 0) {
    const wastedTokens = sum(wasted, (e) => e.totalTokens);
    out.push(
      `⚠️ ${wasted.length} run${wasted.length === 1 ? "" : "s"} failed or timed out and spent ` +
        `${tk(wastedTokens)} (${pct(wastedTokens, tokens)}) delivering nothing.`,
    );
  }
  return out.join("\n");
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  console.log(tokenReport(readUsage(Date.now() - 2 * WINDOW)));
}
