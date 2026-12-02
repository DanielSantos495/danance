// Deliberate violation: the domain layer must not touch Node core modules.
import { readFileSync } from "node:fs";

export const readIt = (path: string) => readFileSync(path, "utf8");
