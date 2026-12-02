import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import type { Mailer } from "../../../ports/mailer.ts";
import { newId } from "../../db/id.ts";

/**
 * Adapter that "sends" mail by writing a JSON file per message. For local dev and e2e
 * tests: you (or Playwright) read the verification link from disk, no real inbox needed.
 */
export function createOutboxMailer(options: { dir: string }): Mailer {
  return {
    async send(message) {
      await mkdir(options.dir, { recursive: true });
      // Epoch ms prefix keeps files sorted by time; the UUIDv7 suffix avoids collisions
      // when two emails are sent in the same millisecond.
      const file = join(options.dir, `${Date.now()}-${newId()}.json`);
      const body = { ...message, sentAt: new Date().toISOString() };
      await writeFile(file, JSON.stringify(body, null, 2), "utf8");
    },
  };
}
