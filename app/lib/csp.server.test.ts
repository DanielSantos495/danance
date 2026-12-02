import { describe, expect, it } from "vitest";
import { buildContentSecurityPolicy, createNonce } from "./csp.server";

describe("content security policy", () => {
  it("builds the CSP with the nonce", () => {
    const csp = buildContentSecurityPolicy("abc", { https: true });
    expect(csp).toContain("script-src 'self' 'nonce-abc' https://challenges.cloudflare.com");
    expect(csp).toContain("frame-ancestors 'none'");
    expect(csp).toContain("upgrade-insecure-requests");
    expect(buildContentSecurityPolicy("abc", { https: false })).not.toContain(
      "upgrade-insecure-requests",
    );
  });

  it("creates a fresh 16-byte base64 nonce each time", () => {
    const a = createNonce();
    expect(Buffer.from(a, "base64")).toHaveLength(16);
    expect(createNonce()).not.toBe(a);
  });
});
