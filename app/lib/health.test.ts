import { describe, expect, it } from "vitest";
import { healthResponse } from "./health";

describe("healthResponse", () => {
  it("returns 200 when every check passes", async () => {
    const res = healthResponse({ database: true });
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ status: "ok", checks: { database: true } });
  });
  it("returns 503 when a check fails", async () => {
    const res = healthResponse({ database: false });
    expect(res.status).toBe(503);
    expect(await res.json()).toEqual({ status: "degraded", checks: { database: false } });
  });
});
