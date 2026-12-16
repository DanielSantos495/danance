import type { Clock } from "../../ports/clock.ts";

/** The real clock: the only place `new Date()` is allowed to mean "now". */
export const systemClock: Clock = { now: () => new Date() };
