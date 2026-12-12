import { describe, expect, it } from "vitest";
import { toggleEnabled } from "../src/server.js";

const YAML = [
  "jobs:",
  "  a:",
  "    agent: x # keep this comment",
  "    enabled: false",
  "  b:",
  "    agent: y",
  "shortcuts: []",
].join("\n");

describe("toggleEnabled", () => {
  it("flips an existing key and keeps comments", () => {
    const out = toggleEnabled(YAML, "a", true);
    expect(out).toContain("    enabled: true");
    expect(out).toContain("# keep this comment");
  });

  it("inserts the key when the job has none, without touching other blocks", () => {
    const out = toggleEnabled(YAML, "b", true).split("\n");
    expect(out.slice(4, 6)).toEqual(["  b:", "    enabled: true"]);
    expect(out[3]).toBe("    enabled: false");
  });

  it("throws for an unknown job", () => {
    expect(() => toggleEnabled(YAML, "zzz", true)).toThrow(/not found/);
  });
});
