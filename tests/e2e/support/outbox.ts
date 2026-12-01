import { randomUUID } from "node:crypto";
import { readdir, readFile } from "node:fs/promises";
import { join, resolve } from "node:path";

export type OutboxEmail = { subject: string; text: string; html: string };

type StoredEmail = OutboxEmail & { to: string };

const POLL_INTERVAL_MS = 200;
const TIMEOUT_MS = 10_000;

function outboxDir(): string {
  return resolve(process.env.OUTBOX_DIR ?? ".tmp/e2e-outbox");
}

/** A fresh address per test, so parallel tests never read each other's emails. */
export function uniqueEmail(): string {
  return `e2e-${randomUUID()}@example.com`;
}

// File names start with the epoch ms they were written at ("1764600000000-<uuid>.json"),
// so sorting by name is sorting by time, and the prefix tells us when each was sent.
function sentAtMs(fileName: string): number {
  return Number(fileName.split("-")[0]);
}

async function newestFor(address: string, since: number): Promise<StoredEmail | undefined> {
  let names: string[];
  try {
    names = await readdir(outboxDir());
  } catch {
    // The server creates the folder with its first email; until then there is nothing.
    return undefined;
  }
  const candidates = names
    .filter((name) => name.endsWith(".json") && sentAtMs(name) >= since)
    .sort()
    .reverse();
  for (const name of candidates) {
    const mail = JSON.parse(await readFile(join(outboxDir(), name), "utf8")) as StoredEmail;
    if (mail.to === address) return mail;
  }
  return undefined;
}

/**
 * The newest email sent to `address` (optionally only those sent at or after `since`, an
 * epoch ms). Polls the outbox for up to 10 s because the server sends mail in the background.
 */
export async function latestEmailTo(
  address: string,
  options: { since?: number } = {},
): Promise<OutboxEmail> {
  const deadline = Date.now() + TIMEOUT_MS;
  // Polling: the email is written asynchronously after the HTTP response, so the test keeps
  // checking the folder (like waiting for a webhook to land) instead of reading it once.
  while (Date.now() < deadline) {
    const mail = await newestFor(address, options.since ?? 0);
    if (mail) return { subject: mail.subject, text: mail.text, html: mail.html };
    await new Promise((done) => setTimeout(done, POLL_INTERVAL_MS));
  }
  throw new Error(`no email to ${address} within ${TIMEOUT_MS} ms`);
}

/** The first http(s) URL in `text` that contains `contains`. */
export function firstLink(text: string, contains: string): string {
  const link = text.match(/https?:\/\/\S+/g)?.find((url) => url.includes(contains));
  if (!link) throw new Error(`no link containing "${contains}" in the email`);
  return link;
}
