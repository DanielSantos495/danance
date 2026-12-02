// Deliberate violation: the domain layer must not import from infra.
import { db } from "../infra/db.ts";

export const useDb = () => db;
