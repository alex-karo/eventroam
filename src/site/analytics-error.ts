import type { CaptureResult } from "posthog-js";

const errorTypes = new Set([
  "Error",
  "AggregateError",
  "RangeError",
  "ReferenceError",
  "SyntaxError",
  "TypeError",
  "URIError",
]);

// Turbopack uses a content hash for the JavaScript files in production builds.
const chunkPath =
  /^\/_next\/static\/chunks\/(?:turbopack-)?[a-z0-9_-]{13}\.js$/;

type StackFrame = { filename?: unknown; lineno?: unknown; colno?: unknown };

export function limitExceptionEvent(
  event: CaptureResult,
): CaptureResult | null {
  const exceptions: unknown = event.properties.$exception_list;
  const exception = Array.isArray(exceptions) ? exceptions[0] : undefined;
  const frames: unknown = exception?.stacktrace?.frames;
  if (exception?.mechanism?.synthetic || !Array.isArray(frames)) {
    return null;
  }

  // The SDK puts the call closest to the error at the end of the stack.
  for (const frame of (frames as (StackFrame | null)[]).slice().reverse()) {
    if (
      typeof frame?.filename !== "string" ||
      typeof frame.lineno !== "number" ||
      !Number.isSafeInteger(frame.lineno) ||
      frame.lineno < 1 ||
      typeof frame.colno !== "number" ||
      !Number.isSafeInteger(frame.colno) ||
      frame.colno < 0
    ) {
      continue;
    }
    const url = URL.parse(frame.filename);
    if (
      url?.origin !== window.location.origin ||
      !chunkPath.test(url.pathname)
    ) {
      continue;
    }

    return {
      uuid: event.uuid,
      event: "$exception",
      timestamp: event.timestamp,
      properties: {
        token: event.properties.token,
        distinct_id: event.properties.distinct_id,
        $process_person_profile: false,
        $exception_level: "error",
        $exception_list: [
          {
            type: errorTypes.has(exception.type) ? exception.type : "Error",
            value: "Frontend error",
            mechanism: {
              type: "generic",
              handled: exception.mechanism?.handled === true,
            },
            stacktrace: {
              type: "raw",
              frames: [
                {
                  platform: "web:javascript",
                  filename: `${url.origin}${url.pathname}`,
                  function: "?",
                  in_app: true,
                  lineno: frame.lineno,
                  colno: frame.colno,
                },
              ],
            },
          },
        ],
      },
    };
  }
  return null;
}
