import { expect, it } from "vitest";
import { createLogger } from "./logger.ts";

it("redacts secrets, cookies and authorization headers", () => {
  const lines: string[] = [];
  const logger = createLogger({ level: "info", destination: { write: (l) => lines.push(l) } });
  logger.info(
    {
      apiKey: "sk-ant-123",
      token: "pk_abc",
      password: "hunter2hunter2",
      nested: { secret: "s3cr3t" },
      headers: { cookie: "session=1", authorization: "Bearer x" },
    },
    "hello",
  );
  const out = lines.join("");
  expect(out).toContain("hello");
  for (const value of [
    "sk-ant-123",
    "pk_abc",
    "hunter2hunter2",
    "s3cr3t",
    "session=1",
    "Bearer x",
  ]) {
    expect(out).not.toContain(value);
  }
});
