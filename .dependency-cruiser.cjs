// dependency-cruiser reads this file (CommonJS, hence `.cjs`) both from the CLI
// (`pnpm deps:check`) and from tests/architecture/dependency-rules.test.ts.
//
// Why this exists: danance uses ports and adapters (hexagonal architecture). The
// "layer rule" says dependencies only point inward:
//
//   app/ (routes) -> src/application -> src/ports -> src/domain
//   src/infra (adapters) implements ports; src/composition wires everything together.
//
// An import that points outward (domain -> infra) silently couples business rules to
// Postgres, Resend, etc. and makes them untestable without a database. Code review
// misses these; a failing check does not. Think of it as ESLint, but for the shape of
// the import graph instead of for single files.
//
// All `path` patterns below are regexes relative to the cruise `baseDir` (the repo root).

// npm packages that only infra may touch. A bare name matches an unresolved import
// (package not installed yet); the `node_modules/` form matches a resolved one.
const dbPackages = "(drizzle-orm|pg|@better-auth/drizzle-adapter)";

/** @type {import('dependency-cruiser').IConfiguration} */
module.exports = {
  forbidden: [
    {
      // The domain holds pure business rules (money math, allocations). It may only
      // import itself plus decimal.js. Node core modules (`node:fs`, `path`...) count as
      // outside, so the domain can never do I/O.
      name: "domain-is-pure",
      severity: "error",
      comment: "src/domain may only import from src/domain and decimal.js.",
      // Test files may import the test runner (vitest); only production code must stay pure.
      from: { path: "^src/domain/", pathNot: "\\.test\\.ts$" },
      to: { pathNot: ["^src/domain/", "(^|node_modules/)decimal\\.js(/|$)"] },
    },
    {
      // Use cases orchestrate domain + ports. They receive adapters by injection, so
      // importing infra or composition directly would defeat dependency injection.
      name: "application-depends-inward",
      severity: "error",
      comment: "src/application must not import infra, composition or app.",
      from: { path: "^src/application/" },
      to: { path: ["^src/(infra|composition)/", "^app/"] },
    },
    {
      // Ports are interfaces (like TypeScript types for a plug). They describe what the
      // app needs in domain vocabulary only, never how it is implemented.
      name: "ports-depend-on-domain-only",
      severity: "error",
      comment: "src/ports may only depend on src/domain.",
      from: { path: "^src/ports/" },
      to: { path: ["^src/(application|infra|composition)/", "^app/"] },
    },
    {
      // Routes (loaders/actions) are the thin web edge. They call use cases through
      // src/composition, the one place that wires adapters, never an adapter or ORM.
      name: "app-uses-composition-not-infra",
      severity: "error",
      comment: "app/ must reach infrastructure only through src/composition.",
      from: { path: "^app/" },
      to: { path: ["^src/infra/", `^${dbPackages}(/|$)`, `node_modules/${dbPackages}/`] },
    },
    {
      // pg-boss is the job runner. Only the worker process (src/jobs) talks to it; use cases
      // stay unaware of queues, so the same code runs from a route or from a job.
      name: "pg-boss-only-in-jobs",
      severity: "error",
      comment: "pg-boss may only be imported from src/jobs.",
      from: { pathNot: "^src/jobs/" },
      to: { path: "(^|node_modules/)pg-boss(/|$)" },
    },
    {
      // Jobs are thin: they call use cases from src/application, built by src/composition.
      name: "jobs-depend-on-application",
      severity: "error",
      comment: "src/jobs may import only src/jobs, src/application, src/composition and pg-boss.",
      from: { path: "^src/jobs/", pathNot: "\\.test\\.ts$" },
      to: {
        pathNot: ["^src/(jobs|application|composition)/", "(^|node_modules/)pg-boss(/|$)"],
      },
    },
    {
      // A cycle (a -> b -> a) makes modules impossible to load or reason about in isolation.
      name: "no-circular",
      severity: "error",
      comment: "No circular dependencies.",
      from: {},
      to: { circular: true },
    },
  ],
  options: {
    // Don't descend into npm packages; we only care about our own import graph.
    doNotFollow: { path: "node_modules" },
    // Count `import type` edges too: a type import still couples the layers.
    tsPreCompilationDeps: true,
    // Lets the resolver understand the `~/*` and `@/*` aliases from tsconfig.json.
    tsConfig: { fileName: "tsconfig.json" },
  },
};
