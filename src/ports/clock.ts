// Port for "what time is it". Domain and application code never call `new Date()`
// directly: tests inject a fixed clock, so "today" is reproducible (e.g. Feb 28 at 23:59).
export interface Clock {
  now(): Date;
}
