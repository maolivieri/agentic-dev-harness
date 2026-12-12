import { describe, expect, it } from "vitest";
import { messengerFormat, splitMessage } from "../src/notify/format.js";
import { allBots, botForPersona, tgHtml } from "../src/notify/telegram.js";
import { hasAlert, stripAlert } from "../src/notify/index.js";
import { nextOccurrence, enqueue, takeDue } from "../src/notify/deferred.js";
import { useTempDirs } from "./helpers.js";

describe("messengerFormat", () => {
  it("converts markdown to the messenger dialect", () => {
    const md = [
      "# Title",
      "Some **bold** and `code` and [a link](https://x.test).",
      "- item",
      "> quote",
      "---",
      "| a | b |",
      "|---|---|",
      "| **1** | 2 |",
    ].join("\n");
    expect(messengerFormat(md)).toBe(
      [
        "*Title*",
        "Some *bold* and code and a link (https://x.test).",
        "• item",
        "_quote_",
        "━━━━━━━━━━",
        "*a · b*",
        "• 1 · 2",
      ].join("\n"),
    );
  });
});

describe("splitMessage", () => {
  it("keeps short text whole", () => {
    expect(splitMessage("abc", 10)).toEqual(["abc"]);
  });
  it("breaks on lines and never exceeds the limit", () => {
    const parts = splitMessage(["a".repeat(6), "b".repeat(6), "c".repeat(25)].join("\n"), 10);
    expect(parts.every((p) => p.length <= 10)).toBe(true);
    expect(parts.join("")).toBe("a".repeat(6) + "b".repeat(6) + "c".repeat(25));
  });
});

describe("tgHtml", () => {
  it("escapes HTML and maps *bold* and _italic_", () => {
    expect(tgHtml("<x> *bold* _it_ a & b")).toBe("&lt;x&gt; <b>bold</b> <i>it</i> a &amp; b");
  });
  it("leaves snake_case and a lone asterisk alone", () => {
    expect(tgHtml("my_var_name costs 5 * 3")).toBe("my_var_name costs 5 * 3");
  });
});

describe("telegram bots", () => {
  useTempDirs();

  it("routes a persona to its own bot, else to the default bot", () => {
    process.env.TELEGRAM_CHAT_ID = "1";
    process.env.TELEGRAM_BOT_TOKEN = "default-token";
    process.env.TELEGRAM_BOT_TOKEN_ADA = "ada-token";
    expect(botForPersona("Ada")).toMatchObject({ name: "ada", token: "ada-token" });
    expect(botForPersona("Grace")).toMatchObject({ name: "default", token: "default-token" });
    expect(allBots().map((b) => b.name).sort()).toEqual(["ada", "default"]);
  });

  it("is off without a chat id", () => {
    delete process.env.TELEGRAM_CHAT_ID;
    process.env.TELEGRAM_BOT_TOKEN = "t";
    expect(botForPersona("x")).toBeNull();
  });
});

describe("alert marker", () => {
  it("is matched regardless of spacing and case, and stripped", () => {
    expect(hasAlert("x <!-- ALERT --> y")).toBe(true);
    expect(hasAlert("x <!--alert--> y")).toBe(true);
    expect(hasAlert("nothing")).toBe(false);
    expect(stripAlert("<!--alert-->\nbody")).toBe("body");
  });
});

describe("deferred notifications", () => {
  useTempDirs();

  it("computes the next HH:MM, today or tomorrow", () => {
    const from = new Date(2026, 0, 10, 7, 0);
    expect(nextOccurrence("08:30", from)).toEqual(new Date(2026, 0, 10, 8, 30));
    expect(nextOccurrence("06:00", from)).toEqual(new Date(2026, 0, 11, 6, 0));
  });

  it("keeps one pending item per job and hands out only what is due", () => {
    const item = { full: "f", title: "t", body: "b", channels: ["email"], persona: "p" };
    enqueue({ ...item, jobId: "a", dueAt: "2026-01-01T08:00:00.000Z" });
    enqueue({ ...item, jobId: "a", dueAt: "2026-01-01T09:00:00.000Z" }); // replaces
    enqueue({ ...item, jobId: "b", dueAt: "2026-01-02T08:00:00.000Z" });
    expect(takeDue(new Date("2026-01-01T10:00:00.000Z")).map((i) => [i.jobId, i.dueAt])).toEqual([
      ["a", "2026-01-01T09:00:00.000Z"],
    ]);
    expect(takeDue(new Date("2026-01-01T10:00:00.000Z"))).toEqual([]);
    expect(takeDue(new Date("2026-01-03T00:00:00.000Z")).map((i) => i.jobId)).toEqual(["b"]);
  });
});
