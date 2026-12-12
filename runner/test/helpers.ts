import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach } from "vitest";

/** Point HQ_DATA_DIR / HQ_WORKSPACE at a fresh temp dir for each test. */
export function useTempDirs() {
  const dirs = { data: "", workspace: "" };
  const saved = { ...process.env };
  beforeEach(() => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "hq-test-"));
    dirs.data = path.join(root, "data");
    dirs.workspace = path.join(root, "workspace");
    fs.mkdirSync(dirs.workspace, { recursive: true });
    process.env.HQ_DATA_DIR = dirs.data;
    process.env.HQ_WORKSPACE = dirs.workspace;
  });
  afterEach(() => {
    process.env = { ...saved };
  });
  return dirs;
}

export const FAKE_CLAUDE = path.resolve(import.meta.dirname, "fixtures", "fake-claude.mjs");
