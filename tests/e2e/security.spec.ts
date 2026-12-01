import { expect, test } from "./support/test";

test("marks dynamic responses no-store", async ({ page, request }) => {
  for (const path of ["/ingresar", "/ingresar.data", "/healthz", "/api/auth/get-session"]) {
    const response = await request.get(path);
    expect(response.headers()["cache-control"], path).toContain("no-store");
  }

  // Build assets carry a content hash in the name, so they can be cached forever.
  await page.goto("/ingresar");
  // React Router preloads its hashed bundles with <link rel="modulepreload">.
  const href = await page
    .locator("link[rel=modulepreload][href*='/assets/']")
    .first()
    .getAttribute("href");
  const asset = await request.get(href ?? "");
  expect(asset.headers()["cache-control"]).toContain("immutable");
});

test("sends a CSP with a fresh nonce per request", async ({ request }) => {
  const nonces: string[] = [];
  for (let i = 0; i < 2; i++) {
    const response = await request.get("/ingresar");
    const csp = response.headers()["content-security-policy"] ?? "";
    const nonce = /'nonce-([^']+)'/.exec(csp)?.[1];
    expect(nonce).toBeTruthy();
    nonces.push(nonce ?? "");

    const html = await response.text();
    // Every <script> tag in the HTML must carry the nonce of its own response.
    const scriptTags = html.match(/<script\b[^>]*>/g) ?? [];
    expect(scriptTags.length).toBeGreaterThan(0);
    for (const tag of scriptTags) expect(tag).toContain(`nonce="${nonce}"`);
  }
  expect(nonces[0]).not.toBe(nonces[1]);
});

test("rejects cross-origin POST", async ({ page }) => {
  const evil = { Origin: "https://evil.example" };
  const signOut = await page.request.post("/salir", { headers: evil });
  expect(signOut.status()).toBe(403);

  const theme = await page.request.post("/preferencias/tema", { headers: evil });
  expect(theme.status()).toBe(403);
  expect(theme.headers()["set-cookie"]).toBeUndefined();
});
