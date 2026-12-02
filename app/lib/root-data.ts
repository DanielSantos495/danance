import { useRouteLoaderData } from "react-router";
// `import type`: only the TypeScript type is imported, so no server code from root.tsx
// (like its loader) is pulled into the browser bundle through this file.
import type { loader as rootLoader } from "~/root";

/** The root loader's data (theme and public config) from any page under the root route. */
export function useRootData() {
  // "root" is the fixed id of app/root.tsx; `typeof rootLoader` types the result.
  const data = useRouteLoaderData<typeof rootLoader>("root");
  if (!data) throw new Error("root loader data is missing");
  return data;
}
