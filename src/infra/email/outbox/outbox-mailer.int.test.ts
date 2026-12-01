import { mkdtemp, readdir, readFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { createOutboxMailer } from "./outbox-mailer.ts";

// Integration-style: no mocks, the adapter really touches the filesystem (in a temp dir).
describe("outbox mailer", () => {
  it("writes each message as a JSON file in the outbox", async () => {
    const dir = await mkdtemp(join(tmpdir(), "outbox-"));
    await createOutboxMailer({ dir }).send({
      to: "a@example.com",
      subject: "s",
      html: "<p>h</p>",
      text: "h",
    });
    const files = await readdir(dir);
    expect(files).toHaveLength(1);
    const file = files[0] as string;
    const saved = JSON.parse(await readFile(join(dir, file), "utf8"));
    expect(saved).toMatchObject({ to: "a@example.com", subject: "s" });
    expect(typeof saved.sentAt).toBe("string");
  });

  it("creates the directory when it does not exist yet", async () => {
    const base = await mkdtemp(join(tmpdir(), "outbox-"));
    const dir = join(base, "nested", "outbox");
    await createOutboxMailer({ dir }).send({ to: "a@b.co", subject: "s", html: "h", text: "t" });
    expect(await readdir(dir)).toHaveLength(1);
  });
});
