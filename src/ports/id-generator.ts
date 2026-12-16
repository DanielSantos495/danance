/** Produces a new primary-key value (UUIDv7 in production, predictable ids in tests). */
export type IdGenerator = () => string;
