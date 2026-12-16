import { describe, expect, it } from "vitest";
import { es } from "~/i18n/es";
import { parseSettingsForm, settingsIssuesToErrors } from "./settings-form";

describe("parseSettingsForm", () => {
  it("reads an unchecked switch as false and blanks as null", () => {
    const form = new FormData();
    form.set("fixedIncomeAmount", "");
    form.set("fixedIncomeDay", "");
    form.set("timezone", "America/Bogota");
    const parsed = parseSettingsForm(form);
    expect(parsed.ok && parsed.patch).toMatchObject({
      fixedIncomeAmount: null,
      fixedIncomeDay: null,
      fixedIncomeAuto: false,
    });
  });

  it("parses a full form", () => {
    const form = new FormData();
    form.set("baseCurrency", "USD");
    form.set("theme", "dark");
    form.set("aiModel", "claude-haiku-5-5");
    form.set("fixedIncomeAmount", "8.000.000");
    form.set("fixedIncomeDay", "15");
    form.set("fixedIncomeAuto", "on");
    form.set("reviewEveryDays", "10");
    const parsed = parseSettingsForm(form);
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    expect(parsed.patch.fixedIncomeAmount?.toString()).toBe("8000000");
    expect(parsed.patch).toMatchObject({
      baseCurrency: "USD",
      theme: "dark",
      aiModel: "claude-haiku-5-5",
      fixedIncomeDay: 15,
      fixedIncomeAuto: true,
      reviewEveryDays: 10,
    });
  });

  it("reports unparseable fields without throwing", () => {
    const form = new FormData();
    form.set("fixedIncomeAmount", "12abc");
    form.set("fixedIncomeDay", "x");
    form.set("reviewEveryDays", "");
    form.set("theme", "neon");
    const parsed = parseSettingsForm(form);
    expect(parsed.ok).toBe(false);
    if (parsed.ok) return;
    expect(Object.keys(parsed.errors).sort()).toEqual(
      ["fixedIncomeAmount", "fixedIncomeDay", "reviewEveryDays", "theme"].sort(),
    );
    expect(parsed.errors.fixedIncomeAmount).toBe(es.settings.errors.invalid);
  });
});

describe("settingsIssuesToErrors", () => {
  it("maps domain issues to Spanish messages", () => {
    expect(
      settingsIssuesToErrors([{ field: "fixedIncomeDay", code: "required_together" }])
        .fixedIncomeDay,
    ).toBe(es.settings.errors.required_together);
  });

  it("explains the base-currency lock", () => {
    expect(
      settingsIssuesToErrors([{ field: "baseCurrency", code: "locked" }]).baseCurrency,
    ).toContain("moneda base");
  });
});
