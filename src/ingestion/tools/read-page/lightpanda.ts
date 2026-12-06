import { chromium, errors, type Browser } from "playwright-core";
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

interface LightpandaOptions {
  endpoint: string;
  maxBytes: number;
  timeoutMs: number;
  signal?: AbortSignal;
  resolver?: LookupHost;
}

export async function getLightpandaResponse(
  target: string,
  options: LightpandaOptions,
): Promise<BoundedResponse> {
  const deadline = AbortSignal.timeout(options.timeoutMs);
  const signal = options.signal
    ? AbortSignal.any([deadline, options.signal])
    : deadline;
  const started = performance.now();
  const details: RenderFailureDetails = { renderStage: "validate_url" };

  try {
    await validateSourceUrl(target, options.resolver, signal);
    details.renderStage = "connect";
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
      return await readRenderedPage(browser, target, options, signal, details);
    } finally {
      signal.removeEventListener("abort", close);
      await close();
    }
  } catch (error) {
    throw classifyRenderError(error, signal, details);
  }
}

async function readRenderedPage(
  browser: Browser,
  target: string,
  { resolver, maxBytes }: LightpandaOptions,
  signal: AbortSignal,
  details: RenderFailureDetails,
): Promise<BoundedResponse> {
  details.renderStage = "open_page";
  const page = await browser.newPage({ acceptDownloads: false });
  details.renderStage = "navigate";
  const response = await page.goto(target, { waitUntil: "networkidle" });
  if (!response) {
    throw new LightpandaError("lightpanda_render_failed", {
      ...details,
      renderFailure: "missing_response",
    });
  }
  const status = response.status();
  details.renderHttpStatus = status;
  if (status < 200 || status >= 300) {
    throw new LightpandaError("lightpanda_render_failed", {
      ...details,
      renderFailure: "http_status",
    });
  }
  const contentType = (response.headers()["content-type"] ?? "").toLowerCase();
  if (!/^(?:text\/html|application\/xhtml\+xml)\b/.test(contentType)) {
    throw new LightpandaError("lightpanda_render_failed", {
      ...details,
      renderFailure: "unsupported_content_type",
    });
  }

  details.renderStage = "validate_url";
  const finalUrl = page.url();
  await validateSourceUrl(finalUrl, resolver, signal);
  details.renderStage = "read_html";
  // Check the size before sending HTML over the connection.
  const html = await page.locator("html").evaluate(
    (root, limit) => {
      const html = root.outerHTML;
      if (
        html.length > limit ||
        new TextEncoder().encode(html).length > limit
      ) {
        return null;
      }
      return html;
    },
    Math.min(maxBytes, maxRenderedBytes),
  );
  if (html === null) {
    throw new LightpandaError("oversized_response");
  }
  return { finalUrl, status, contentType, body: Buffer.from(html) };
}

function classifyRenderError(
  error: unknown,
  signal: AbortSignal,
  details: RenderFailureDetails,
) {
  if (signal.aborted || error instanceof errors.TimeoutError) {
    return new LightpandaError("timeout", details);
  }
  if (error instanceof UnsafeSourceError || error instanceof LightpandaError) {
    return error;
  }
  const message = error instanceof Error ? error.message : "";
  if (
    /RobotsBlocked|RobotsUnreachable|ERR_BLOCKED_BY_ROBOTS_TXT/.test(message)
  ) {
    return new LightpandaError("lightpanda_robots");
  }
  if (message.includes("Too many connections")) {
    return new LightpandaError("lightpanda_busy");
  }
  return new LightpandaError("lightpanda_render_failed", details);
}
