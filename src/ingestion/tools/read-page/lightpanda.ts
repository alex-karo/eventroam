import { chromium, errors } from "playwright-core";
import {
  UnsafeSourceError,
  validateSourceUrl,
  type BoundedResponse,
  type LookupHost,
} from "../network";

const maxRenderedBytes = 2 * 1024 * 1024;

interface RenderFailureDetails {
  renderStage:
    "validate_url" | "connect" | "open_page" | "navigate" | "read_html";
  renderFailure?:
    "missing_response" | "http_status" | "unsupported_content_type";
  renderHttpStatus?: number;
}

export class LightpandaError extends Error {
  constructor(
    reason: string,
    readonly details?: RenderFailureDetails,
  ) {
    super(reason);
    this.name = "LightpandaError";
  }

  get stopsFallback(): boolean {
    return this.message === "lightpanda_robots";
  }
}

export async function getLightpandaResponse(
  target: string,
  options: {
    endpoint: string;
    maxBytes: number;
    timeoutMs: number;
    signal?: AbortSignal;
    resolver?: LookupHost;
  },
): Promise<BoundedResponse> {
  const deadline = AbortSignal.timeout(options.timeoutMs);
  const signal = options.signal
    ? AbortSignal.any([deadline, options.signal])
    : deadline;
  const started = performance.now();
  let renderStage: RenderFailureDetails["renderStage"] = "validate_url";
  let renderHttpStatus: number | undefined;

  try {
    await validateSourceUrl(target, options.resolver, signal);
    renderStage = "connect";
    const browser = await chromium.connectOverCDP(options.endpoint, {
      timeout: Math.max(1, options.timeoutMs - (performance.now() - started)),
    });
    let closing: Promise<void> | undefined;
    const close = () => {
      closing ??= browser.close().catch(() => {});
      return closing;
    };
    signal.addEventListener("abort", close, { once: true });

    try {
      signal.throwIfAborted();
      renderStage = "open_page";
      const page = await browser.newPage({ acceptDownloads: false });
      renderStage = "navigate";
      const response = await page.goto(target, { waitUntil: "networkidle" });
      if (!response) {
        throw new LightpandaError("lightpanda_render_failed", {
          renderStage,
          renderFailure: "missing_response",
        });
      }
      const status = response.status();
      renderHttpStatus = status;
      if (status < 200 || status >= 300) {
        throw new LightpandaError("lightpanda_render_failed", {
          renderStage,
          renderFailure: "http_status",
          renderHttpStatus,
        });
      }
      const contentType = response.headers()["content-type"] ?? "";
      if (!/^(?:text\/html|application\/xhtml\+xml)\b/i.test(contentType)) {
        throw new LightpandaError("lightpanda_render_failed", {
          renderStage,
          renderFailure: "unsupported_content_type",
          renderHttpStatus,
        });
      }

      renderStage = "validate_url";
      const finalUrl = page.url();
      await validateSourceUrl(finalUrl, options.resolver, signal);
      renderStage = "read_html";
      // Check the size before sending HTML over the connection.
      const html = await page.locator("html").evaluate(
        (root, maxBytes) => {
          const html = root.outerHTML;
          if (
            html.length > maxBytes ||
            new TextEncoder().encode(html).length > maxBytes
          ) {
            return null;
          }
          return html;
        },
        Math.min(options.maxBytes, maxRenderedBytes),
      );
      if (html === null) {
        throw new LightpandaError("oversized_response");
      }
      return { finalUrl, status, contentType, body: Buffer.from(html) };
    } finally {
      signal.removeEventListener("abort", close);
      await close();
    }
  } catch (error) {
    if (signal.aborted || error instanceof errors.TimeoutError) {
      throw new LightpandaError("timeout", { renderStage, renderHttpStatus });
    }
    if (
      error instanceof UnsafeSourceError ||
      error instanceof LightpandaError
    ) {
      throw error;
    }
    const message = error instanceof Error ? error.message : "";
    if (
      /RobotsBlocked|RobotsUnreachable|ERR_BLOCKED_BY_ROBOTS_TXT/.test(message)
    ) {
      throw new LightpandaError("lightpanda_robots");
    }
    if (message.includes("Too many connections")) {
      throw new LightpandaError("lightpanda_busy");
    }
    throw new LightpandaError("lightpanda_render_failed", {
      renderStage,
      renderHttpStatus,
    });
  }
}
