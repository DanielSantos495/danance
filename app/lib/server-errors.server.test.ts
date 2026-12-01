import { UNSAFE_ErrorResponseImpl as ErrorResponseImpl } from "react-router";
import { describe, expect, it, vi } from "vitest";
import { logServerError } from "./server-errors.server";

// A fake logger: a stand-in object that records calls, so the test can inspect what would
// have been logged without a real pino instance (app/ may not import infra).
function fakeLogger() {
  return { error: vi.fn() };
}

const request = (url = "http://localhost:3000/ajustes?token=abc") => new Request(url);

// What React Router hands handleError when no route matches a URL.
const notFound = () =>
  new ErrorResponseImpl(404, "Not Found", new Error('No route matches URL "/nope"'), true);

describe("logServerError", () => {
  it("logs the error with the method and path, never the query string", () => {
    const logger = fakeLogger();
    const error = new Error("loader blew up");
    logServerError(logger, error, request());
    expect(logger.error).toHaveBeenCalledWith(
      { err: error, method: "GET", path: "/ajustes" },
      "unhandled request error",
    );
    expect(JSON.stringify(logger.error.mock.calls)).not.toContain("token=abc");
  });

  it("skips requests the browser already aborted", () => {
    const logger = fakeLogger();
    const controller = new AbortController();
    controller.abort();
    logServerError(logger, new Error("aborted"), new Request("http://x/", controller));
    expect(logger.error).not.toHaveBeenCalled();
  });

  it("logs the real error wrapped in a 500 error response", () => {
    const logger = fakeLogger();
    const cause = new Error("render failed");
    logServerError(logger, new ErrorResponseImpl(500, "", cause, true), request());
    expect(logger.error.mock.calls[0]?.[0]).toMatchObject({ err: cause });
  });

  it("skips 404 responses such as unmatched URLs", () => {
    const logger = fakeLogger();
    logServerError(logger, notFound(), request("http://localhost:3000/nope"));
    expect(logger.error).not.toHaveBeenCalled();
  });
});
