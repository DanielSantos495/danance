// Minimal shape of the Express app we touch, so this file needs no Express types.
interface SettableApp {
  set(setting: string, value: unknown): unknown;
}

// Reverse proxy hops between the internet and the container: Railway's edge proxy only.
// Cloudflare sits in front of Railway, but it talks to Railway's edge, not to us.
const PLATFORM_PROXY_HOPS = 1;

/** Makes Express read the request's real scheme and host from the platform proxy. */
export function trustPlatformProxy(app: SettableApp): void {
  // "trust proxy": Railway terminates TLS and forwards plain http, adding X-Forwarded-Proto.
  // Express ignores that header unless told to trust the proxy, so `req.protocol` says http
  // and React Router's CSRF check rejects the browser's https Origin with a 400. A hop count
  // (not `true`) trusts only the proxy right in front of us, never a chain a client invents.
  app.set("trust proxy", PLATFORM_PROXY_HOPS);
}
