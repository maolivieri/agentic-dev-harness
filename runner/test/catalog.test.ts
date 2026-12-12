import { describe, expect, it } from "vitest";
import { commandSummary, firstSentence } from "../src/catalog.js";

describe("catalog", () => {
  it("reads the frontmatter description", () => {
    expect(commandSummary('---\ndescription: "Does X. Then Y."\n---\n# T\n')).toBe("Does X.");
  });
  it("falls back to the first paragraph that is not a heading", () => {
    expect(commandSummary("# Title\n\nSummarise the\nweek. More.\n")).toBe("Summarise the week.");
  });
  it("truncates long sentences", () => {
    expect(firstSentence("a".repeat(300))).toHaveLength(138);
  });
});
