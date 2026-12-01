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

  return {
    plugins: [tailwindcss(), reactRouter()],
    resolve: {
      tsconfigPaths: true,
    },
  };
});
