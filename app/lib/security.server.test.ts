import { describe, expect, it } from "vitest";
import { applySecurityHeaders, isSameOriginRequest } from "./security.server";

const origin = "https://app.example.com";
const post = (headers: Record<string, string>) =>
  new Request(`${origin}/salir`, { method: "POST", headers });

describe("isSameOriginRequest", () => {
  it("allows safe methods from anywhere", () => {
    expect(isSameOriginRequest(new Request(`${origin}/`), origin)).toBe(true);
    expect(isSameOriginRequest(new Request(`${origin}/`, { method: "HEAD" }), origin)).toBe(true);
  });

  it("allows same-origin mutations", () => {
    expect(isSameOriginRequest(post({ Origin: origin }), origin)).toBe(true);
    expect(isSameOriginRequest(post({ "Sec-Fetch-Site": "same-origin" }), origin)).toBe(true);
    expect(isSameOriginRequest(post({ "Sec-Fetch-Site": "none" }), origin)).toBe(true);
  });

  it("rejects cross-site mutations", () => {
    expect(isSameOriginRequest(post({ Origin: "https://evil.example" }), origin)).toBe(false);
    expect(isSameOriginRequest(post({ "Sec-Fetch-Site": "cross-site" }), origin)).toBe(false);
    expect(isSameOriginRequest(post({}), origin)).toBe(false);
  });
});

describe("applySecurityHeaders", () => {
  it("sets no-store unless the route chose a cache policy", () => {
    const fresh = new Headers();
    applySecurityHeaders(fresh, { https: true });
    expect(fresh.get("cache-control")).toBe("private, no-store");
    expect(fresh.get("strict-transport-security")).toBe("max-age=31536000; includeSubDomains");
    expect(fresh.get("x-content-type-options")).toBe("nosniff");
    expect(fresh.get("x-frame-options")).toBe("DENY");
    expect(fresh.get("referrer-policy")).toBe("strict-origin-when-cross-origin");
    expect(fresh.get("permissions-policy")).toBe("camera=(), microphone=(), geolocation=()");
    const chosen = new Headers({ "cache-control": "public, max-age=60" });
    applySecurityHeaders(chosen, { https: false });
    expect(chosen.get("cache-control")).toBe("public, max-age=60");
    expect(chosen.get("strict-transport-security")).toBeNull();
  });
});
