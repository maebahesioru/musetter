import fs from "node:fs";
import os from "node:os";
import path from "node:path";

import { afterAll, afterEach, vi } from "vitest";

const root = process.cwd(),
  work = fs.mkdtempSync(path.join(os.tmpdir(), "musetter-test-"));
fs.symlinkSync(path.join(root, "node_modules"), path.join(work, "node_modules"), "junction");
process.chdir(work);
process.env.RATE_LIMIT_ENABLED = "false";
process.env.MUSETTER_ADMIN_SECRET = "test-secret-0123456789";
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});
afterAll(() => {
  process.chdir(root);
  fs.rmSync(work, { recursive: true, force: true });
});
