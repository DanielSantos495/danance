// Deliberate violation: routes must go through composition, never infra.
import { db } from "../../src/infra/db.ts";

export const loader = () => db;
