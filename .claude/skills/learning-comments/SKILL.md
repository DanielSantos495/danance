---
name: learning-comments
description: Adds short, semi-technical teaching comments to new TypeScript code in danance, so the developer learns while building. They are fluent in JavaScript and Shopify front-end work and are learning backend architecture and advanced TypeScript. Use whenever you write or add code in this repo (new files, functions, use cases, adapters, routes, schemas, migrations, tests or config) even if the user does not mention comments. This includes subagents implementing plan tasks.
---

# Learning comments

The developer knows JavaScript and front-end work (Shopify, React) well. They are learning backend engineering and advanced TypeScript by building danance. Every time you add new code, add small comments that teach the concept behind it. The goal is that reading the code later teaches the *why*, not only the *what*.

## Rules

1. **Language:** English.
2. **Syntax:** use `//` comments on the line or lines above the code they explain.
   - TSDoc (`/** ... */`) documents the contract of an exported function or type: what it does and what its parameters mean.
   - The learning comment explains how, why, or which concept is at work. Don't repeat the TSDoc.
3. **Tone (semi-technical):**
   - Name the real term, so it can be searched and learned, and explain it in plain words.
   - Add an analogy to something the developer already knows (browser JavaScript, React, Shopify apps, Hydrogen, Liquid, webhooks) when one exists and helps.
4. **Length:** 1 line, 2 or 3 at most. Keep lines within Biome's line width (100).
5. **Scope:** only comment code you are adding now. Don't go back over existing code unless the user asks.
6. **Accuracy:** a comment must stay true. If you change the code it explains, update or delete the comment.
7. **Check:** run `pnpm lint` after editing.

## When to comment

Comment per **block or function**, not per line. Add a comment when:

- **A TypeScript concept appears for the first time in that file:** generics, discriminated unions, narrowing, `satisfies`, `as const`, utility types (`Partial`, `Omit`, `ReturnType`), `readonly`, `unknown` vs `any`, `import type`, branded types.
- **A backend or architecture concept appears:**
  - Architecture: ports and adapters, dependency injection, the composition root, use cases, repositories.
  - Data: transactions, connection pools, migrations, ORMs and query builders, append-only ledgers.
  - Web: server-side rendering, loaders and actions, middleware, cookies and sessions.
  - Security: CSRF, CSP, rate limiting, hashing vs encryption, AES-GCM and AAD.
  - Values and IDs: UUIDv7, decimal arithmetic.
  - Operations: idempotency, cron jobs, retries with backoff, Docker layers, CI.
- **A testing concept appears:** fakes vs mocks, integration tests against a real database, property-based tests, end-to-end tests, fixtures.
- **The logic is non-obvious,** such as an algorithm like largest-remainder rounding. Only then, comment several lines.

Skip the comment when:

- the line explains itself (`return result`, simple assignments);
- the same concept was already explained earlier in the same file;
- the name and TSDoc already make it obvious.

## Examples

Good: each names the term, explains it, and connects it to something familiar.

```ts
// Port: the app depends on this interface, not on Resend itself, so tests
// can pass a fake and production can pass the real adapter.
export interface Mailer {
  send(message: MailMessage): Promise<void>;
}
```

```ts
// AAD (additional authenticated data): mixed into the GCM tag but not
// encrypted. Copy this ciphertext to another user's row and decryption fails.
cipher.setAAD(Buffer.from(aad, "utf8"));
```

```ts
// Discriminated union: `kind` tells TypeScript which shape this is, so after
// `if (parsed.kind === "amount")` it knows `value` exists.
type ParsedAmount = { kind: "empty" } | { kind: "amount"; value: Decimal } | { kind: "invalid" };
```

```ts
// Transaction: every write inside succeeds together or none does,
// so a half-confirmed contribution can never be stored.
await db.transaction(async (tx) => {
```

```ts
// Middleware: runs around every request before the route's loader or action,
// like a Shopify app proxy check that wraps all your handlers.
export const middleware = [securityMiddleware];
```

Bad:

```ts
// Return the result          <- obvious, teaches nothing
return result;

// Gets settings              <- repeats the function name
const settings = await getSettings(userId);

/* Aquí guardamos el token */ // <- wrong language, says nothing about why
```
