import { describe, expect, it } from "vitest";
import { formLevelError } from "./finance-fields";

describe("formLevelError", () => {
  it("formLevelError prefers the form message", () => {
    expect(formLevelError({ form: "A", amount: "B" }, ["amount"])).toBe("A");
  });

  it("formLevelError surfaces an error whose field the form does not render", () => {
    // e.g. pot_would_go_negative arrives on field "income", which has no input of its own.
    expect(formLevelError({ amount: "B", income: "C" }, ["amount", "note"])).toBe("C");
  });

  it("formLevelError is undefined when every error sits next to its input", () => {
    expect(formLevelError({ amount: "B" }, ["amount"])).toBeUndefined();
  });
});
