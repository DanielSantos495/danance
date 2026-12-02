// `as const` freezes the array into a tuple of literal types, so the union type below
// is derived from this single list and the two can never drift apart.
export const SECRET_PROVIDERS = ["profit", "anthropic"] as const;

/** Third-party services whose API tokens a user can store encrypted. */
export type SecretProvider = (typeof SECRET_PROVIDERS)[number];
