import { describe, expect, it } from "vitest";
import { secretAad } from "./aad.ts";

describe("secretAad", () => {
  it("binds a secret to its user and provider", () => {
    expect(secretAad("u1", "profit")).toBe("u1:profit");
  });
});
