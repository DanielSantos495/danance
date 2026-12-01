// Deliberate violation: ports must depend on the domain only.
import { useCase } from "../application/use-case.ts";

export const run = () => useCase();
