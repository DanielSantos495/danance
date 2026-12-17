/** A field-level validation failure; `code` maps to a Spanish message in the UI. */
export type InputIssue<C extends string = string> = { field: string; code: C };

// Generic class: `C` is the union of codes this error can carry, so a caller that catches
// InvalidInputError<BudgetIssueCode> gets autocompletion on exactly those codes.
export class InvalidInputError<C extends string = string> extends Error {
  constructor(readonly issues: InputIssue<C>[]) {
    super(`Invalid input: ${issues.map((i) => `${i.field}:${i.code}`).join(", ")}`);
    this.name = "InvalidInputError";
  }
}

/** The record does not exist or belongs to another user; both look the same on purpose. */
export class NotFoundError extends Error {
  constructor(what: string) {
    super(`${what} not found`);
    this.name = "NotFoundError";
  }
}

/** Archiving needs a zero balance, so no money disappears from view. */
export class BudgetNotEmptyError extends Error {
  constructor() {
    super("Budget balance is not zero");
    this.name = "BudgetNotEmptyError";
  }
}

/** The operation touches an archived budget; the user must unarchive it first. */
export class ArchivedBudgetError extends Error {
  constructor() {
    super("Budget is archived");
    this.name = "ArchivedBudgetError";
  }
}
