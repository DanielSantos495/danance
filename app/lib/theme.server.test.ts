import { afterEach, describe, expect, it, vi } from "vitest";
import { readTheme, syncThemeCookie, themeCookieHeader } from "./theme.server";

// A Set-Cookie value ("theme=...; Path=/; ...") starts with the "name=value" pair a browser
// sends back in its Cookie header, so the first segment simulates the next request.
function requestWithCookie(setCookieOrPair: string): Request {
  const pair = setCookieOrPair.split(";")[0] ?? "";
  return new Request("http://x/", { headers: { cookie: pair } });
}

describe("theme cookie", () => {
  afterEach(() => vi.unstubAllEnvs());

  it("reads the theme cookie and falls back to system", async () => {
    expect(await readTheme(requestWithCookie(await themeCookieHeader("dark")))).toBe("dark");
    expect(await readTheme(new Request("http://x/"))).toBe("system");
    expect(await readTheme(requestWithCookie("theme=neon"))).toBe("system");
  });

  it("is httpOnly, Lax, site-wide and lasts one year", async () => {
    vi.stubEnv("BETTER_AUTH_URL", "http://localhost:3000");
    const header = await themeCookieHeader("light");
    expect(header).toMatch(/HttpOnly/i);
    expect(header).toMatch(/SameSite=Lax/i);
    expect(header).toMatch(/Path=\//);
    expect(header).toMatch(/Max-Age=31536000/);
    expect(header).not.toMatch(/Secure/i);
  });

  it("is Secure when the app runs on https", async () => {
    vi.stubEnv("BETTER_AUTH_URL", "https://danance.example.com");
    expect(await themeCookieHeader("light")).toMatch(/Secure/i);
  });

  it("re-sends the saved theme when the cookie is missing or differs", async () => {
    const missing = await syncThemeCookie(new Request("http://x/"), "dark");
    expect(missing).toMatch(/^theme=/);
    expect(await readTheme(requestWithCookie(missing ?? ""))).toBe("dark");
    const stale = requestWithCookie(await themeCookieHeader("light"));
    expect(await syncThemeCookie(stale, "dark")).toBe(await themeCookieHeader("dark"));
  });

  it("sends nothing when the cookie already matches the saved theme", async () => {
    const current = requestWithCookie(await themeCookieHeader("system"));
    expect(await syncThemeCookie(current, "system")).toBeNull();
  });
});
