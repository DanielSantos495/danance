import { describe, expect, it } from "vitest";
import { parseGoalForm } from "./goal-form";

const form = (fields: Record<string, string>) => {
  const data = new FormData();
  for (const [key, value] of Object.entries(fields)) data.set(key, value);
  return data;
};
const ID = "0196f3d2-1111-7000-8000-000000000001";

describe("parseGoalForm", () => {
  it("parses target and percentage", () => {
    const result = parseGoalForm(form({ budgetId: ID, target: "1.000.000", percentage: "12,5" }));
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.value.target.toString()).toBe("1000000");
      expect(result.value.percentage.toString()).toBe("12.5");
    }
  });

  it("requires a target", () => {
    const result = parseGoalForm(form({ budgetId: ID, target: "", percentage: "10" }));
    expect(result.ok).toBe(false);
    if (!result.ok) expect(Object.keys(result.errors)).toEqual(["target"]);
  });
});
