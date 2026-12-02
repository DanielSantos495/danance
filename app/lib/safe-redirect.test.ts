import { describe, expect, it } from "vitest";
import { pagePathFor, safeRedirectPath } from "./safe-redirect";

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

describe("pagePathFor", () => {
  // Client-side navigations fetch loader data from "<path>.data" (React Router single
  // fetch). The `next` we remember must be the page the user sees, not that data URL.
  it.each([
    ["http://x/ajustes", "/ajustes"],
    ["http://x/ajustes?tab=ia", "/ajustes?tab=ia"],
    ["http://x/_.data", "/"],
    ["http://x/ajustes.data", "/ajustes"],
    ["http://x/ajustes.data?_routes=routes%2Fsettings", "/ajustes"],
    ["http://x/ajustes.data?tab=ia&_routes=routes%2Fsettings", "/ajustes?tab=ia"],
  ])("pagePathFor(%s) → %s", (input, expected) => {
    expect(pagePathFor(new URL(input))).toBe(expected);
  });
});
