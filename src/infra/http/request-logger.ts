import type { Logger } from "../logging/logger.ts";

// Minimal shapes of the Express objects we touch, so this file needs no Express types.
interface LoggableRequest {
  method: string;
  originalUrl: string;
}
interface LoggableResponse {
  statusCode: number;
  once(event: "finish", listener: () => void): unknown;
}

/**
 * Express-style request logging middleware. It logs method, PATH (never the query string),
 * status and duration. Query strings carry one-time tokens (email verification, password
 * reset), and logs are stored and shared far more widely than the database is.
 */
export function requestLogger(logger: Logger) {
  return (req: LoggableRequest, res: LoggableResponse, next: () => void): void => {
    const start = performance.now();
    // "finish" fires when the response has been handed to the OS, so status is final.
    res.once("finish", () => {
      // originalUrl is "/path?query"; keep only what comes before the "?".
      const path = req.originalUrl.split("?")[0];
      logger.info(
        {
          method: req.method,
          path,
          status: res.statusCode,
          durationMs: Math.round(performance.now() - start),
        },
        "request",
      );
    });
    next();
  };
}
