import { defineConfig } from "vite";

// Second Vite build, for the worker process only. `build.ssr` = "build for Node, not the
// browser": the entry is bundled with our own TypeScript, while npm dependencies (pg-boss,
// drizzle, pino) stay external and load from node_modules at runtime, like the web server's.
export default defineConfig({
  resolve: { tsconfigPaths: true },
  // No public/ assets: the worker serves nothing.
  publicDir: false,
  build: {
    ssr: "src/jobs/main.ts",
    outDir: "build/worker",
    emptyOutDir: true,
    target: "node22",
    rolldownOptions: { output: { entryFileNames: "worker.js" } },
  },
});
