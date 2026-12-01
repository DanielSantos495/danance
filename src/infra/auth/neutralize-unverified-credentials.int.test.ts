import { beforeEach, describe, expect, it } from "vitest";
import { resetDb, testDb } from "../../../tests/integration/db.ts";
import {
  countSessions,
  createTestUser,
  findUser,
  insertAccount,
  providerIdsOf,
} from "../../../tests/integration/users.ts";
import { neutralizeUnverifiedCredentials } from "./neutralize-unverified-credentials.ts";

// Integration test against the real Postgres: the function's whole job is a multi-table
// write, so a fake database would only prove that we call our own fake correctly.
describe("neutralizeUnverifiedCredentials", () => {
  const db = testDb();

  beforeEach(async () => {
    await resetDb();
  });

  it("neutralizes an unverified password account when Google links", async () => {
    const user = await createTestUser({
      emailVerified: false,
      withPassword: true,
      withSession: true,
    });
    await insertAccount({ userId: user.id, providerId: "google" });
    expect(
      await neutralizeUnverifiedCredentials(db, { userId: user.id, providerId: "google" }),
    ).toBe("neutralized");
    expect(await providerIdsOf(user.id)).toEqual(["google"]);
    expect(await countSessions(user.id)).toBe(0);
    expect((await findUser(user.id))?.emailVerified).toBe(true);
  });

  it("leaves verified users untouched", async () => {
    const user = await createTestUser({ emailVerified: true, withPassword: true });
    expect(
      await neutralizeUnverifiedCredentials(db, { userId: user.id, providerId: "google" }),
    ).toBe("noop");
    expect(await providerIdsOf(user.id)).toContain("credential");
  });

  it("ignores credential accounts", async () => {
    const user = await createTestUser({ emailVerified: false, withPassword: true });
    expect(
      await neutralizeUnverifiedCredentials(db, { userId: user.id, providerId: "credential" }),
    ).toBe("noop");
  });

  it("leaves a new Google-only user's verification untouched", async () => {
    const user = await createTestUser({ emailVerified: false });
    await insertAccount({ userId: user.id, providerId: "google" });
    expect(
      await neutralizeUnverifiedCredentials(db, { userId: user.id, providerId: "google" }),
    ).toBe("noop");
    expect((await findUser(user.id))?.emailVerified).toBe(false);
  });
});
