import { describe, expect, it } from "vitest";
import { safeRedirectPath } from "./safe-redirect";

describe("safeRedirectPath", () => {
  // `it.each` runs the same assertion once per row: a table of attacks and allowed paths.
  it.each([
    ["/ajustes", "/ajustes"],
    ["/ajustes?x=1", "/ajustes?x=1"],
    ["//evil.com", "/"],
    ["https://evil.com", "/"],
    ["/\\evil.com", "/"],
    ["ajustes", "/"],
    [null, "/"],
  ])("safeRedirectPath(%o) → %s", (input, expected) =>
    expect(safeRedirectPath(input)).toBe(expected),
  );

  it("uses the given fallback", () => {
    expect(safeRedirectPath(undefined, "/ingresar")).toBe("/ingresar");
  });

  it("rejects control characters that browsers strip before resolving", () => {
    // "/\t/evil.com" becomes "//evil.com" once the browser drops the tab.
    expect(safeRedirectPath("/\t/evil.com")).toBe("/");
  });
});
