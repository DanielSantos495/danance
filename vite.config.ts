import { reactRouter } from "@react-router/dev/vite";
import tailwindcss from "@tailwindcss/vite";
import { defineConfig, loadEnv } from "vite";

export default defineConfig(({ mode }) => {
  // Vite only exposes `VITE_*` vars to client code and never fills `process.env` for
  // server code. Merging `.env` here lets loaders read secrets the way Railway provides
  // them in production (real environment variables). Real variables win over the file.
  const fromFile = loadEnv(mode, process.cwd(), "");
  for (const [key, value] of Object.entries(fromFile)) {
    process.env[key] ??= value;
  }

  // The same-origin check compares the browser's Origin with BETTER_AUTH_URL, so the dev
  // server must listen on that exact port. strictPort makes Vite fail loudly when the port
  // is busy instead of silently moving to the next one (which would turn every form POST
  // into a 403).
  const appUrl = new URL(process.env.BETTER_AUTH_URL ?? "http://localhost:5173");

  return {
    plugins: [tailwindcss(), reactRouter()],
    resolve: {
      tsconfigPaths: true,
    },
    server: {
      port: Number(appUrl.port || 5173),
      strictPort: true,
    },
  };
});
