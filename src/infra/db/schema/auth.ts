// Better Auth's four core tables, generated with `pnpm dlx auth@latest generate` and then
// adjusted: timestamps are timestamptz, defaults on every updated_at, snake_case index
// names, and a unique (provider_id, account_id) pair. Property names must stay exactly
// as Better Auth expects (`emailVerified`, `userId`...); only the SQL strings may change.
import { relations } from "drizzle-orm";
import { boolean, index, pgTable, text, timestamp, uniqueIndex } from "drizzle-orm/pg-core";

// timestamptz stores an absolute instant (UTC under the hood), so "expires at" means the
// same moment whatever the server's or the user's time zone is.
const instant = (name: string) => timestamp(name, { withTimezone: true });

// The ids are `text` (Better Auth's convention) but always hold our app-generated UUIDv7.
export const user = pgTable("user", {
  id: text("id").primaryKey(),
  name: text("name").notNull(),
  email: text("email").notNull().unique(),
  emailVerified: boolean("email_verified").default(false).notNull(),
  image: text("image"),
  createdAt: instant("created_at").defaultNow().notNull(),
  // $onUpdate: Drizzle fills this in on every UPDATE it builds, like a "last modified" stamp.
  updatedAt: instant("updated_at")
    .defaultNow()
    .$onUpdate(() => new Date())
    .notNull(),
});

// Session: one row per signed-in device. The browser only holds a signed cookie with the
// `token`; the server looks the row up on each request, so deleting the row logs out.
export const session = pgTable(
  "session",
  {
    id: text("id").primaryKey(),
    expiresAt: instant("expires_at").notNull(),
    token: text("token").notNull().unique(),
    createdAt: instant("created_at").defaultNow().notNull(),
    updatedAt: instant("updated_at")
      .defaultNow()
      .$onUpdate(() => new Date())
      .notNull(),
    ipAddress: text("ip_address"),
    userAgent: text("user_agent"),
    // ON DELETE CASCADE: deleting a user deletes their sessions in the same statement.
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
  },
  // Index on the foreign key: "all sessions of user X" (logout everywhere) stays fast.
  (table) => [index("session_user_id_idx").on(table.userId)],
);

// Account: one row per way to sign in. Email+password is providerId "credential" (with the
// password hash); Google is providerId "google" with its OAuth tokens.
export const account = pgTable(
  "account",
  {
    id: text("id").primaryKey(),
    accountId: text("account_id").notNull(),
    providerId: text("provider_id").notNull(),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    accessToken: text("access_token"),
    refreshToken: text("refresh_token"),
    idToken: text("id_token"),
    accessTokenExpiresAt: instant("access_token_expires_at"),
    refreshTokenExpiresAt: instant("refresh_token_expires_at"),
    scope: text("scope"),
    password: text("password"),
    createdAt: instant("created_at").defaultNow().notNull(),
    updatedAt: instant("updated_at")
      .defaultNow()
      .$onUpdate(() => new Date())
      .notNull(),
  },
  (table) => [
    index("account_user_id_idx").on(table.userId),
    // One external identity (e.g. a Google account id) can belong to only one user.
    uniqueIndex("account_provider_id_account_id_key").on(table.providerId, table.accountId),
  ],
);

// Verification: short-lived tokens (email confirmation, password reset) looked up by
// `identifier`.
export const verification = pgTable(
  "verification",
  {
    id: text("id").primaryKey(),
    identifier: text("identifier").notNull(),
    value: text("value").notNull(),
    expiresAt: instant("expires_at").notNull(),
    createdAt: instant("created_at").defaultNow().notNull(),
    updatedAt: instant("updated_at")
      .defaultNow()
      .$onUpdate(() => new Date())
      .notNull(),
  },
  (table) => [index("verification_identifier_idx").on(table.identifier)],
);

// Relations are Drizzle-only metadata (no SQL): they let `db.query.user.findFirst({ with:
// { sessions: true } })` join for us. Better Auth's adapter uses them for joins too.
export const userRelations = relations(user, ({ many }) => ({
  sessions: many(session),
  accounts: many(account),
}));

export const sessionRelations = relations(session, ({ one }) => ({
  user: one(user, { fields: [session.userId], references: [user.id] }),
}));

export const accountRelations = relations(account, ({ one }) => ({
  user: one(user, { fields: [account.userId], references: [user.id] }),
}));
