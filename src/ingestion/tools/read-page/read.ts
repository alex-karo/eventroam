import type { ResearchLogger } from "../../runtime/logging";
import type { ResearchBudget } from "../../runtime/budget";
import { ResearchLimitError } from "../../runtime/budget";
import type { ReadPageResult } from "./contracts";
import { extractSource } from "./extract";
import {
  mergeMapReferences,
  referenceMarkdown,
  type MapReference,
} from "./maps";
import { myMapMarkdown, parseMyMap } from "./my-maps";
import { FirecrawlError, getFirecrawlResponse } from "./firecrawl";
import { getLightpandaResponse, LightpandaError } from "./lightpanda";
import {
  getBoundedResponse,
  UnsafeSourceError,
  type BoundedResponse,
  type LookupHost,
} from "../network";

export interface ReadPageOptions {
  budget: ResearchBudget;
  signal?: AbortSignal;
  resolver?: LookupHost;
  request?: typeof getBoundedResponse;
  firecrawlRequest?: typeof getFirecrawlResponse;
  firecrawlKey?: string;
  lightpandaRequest?: typeof getLightpandaResponse;
  now?: () => Date;
  log?: ResearchLogger;
}

type RenderTrigger = "http_403" | "compressed" | "javascript_required";

interface FetchedSource {
  response: BoundedResponse;
  extracted?: ReturnType<typeof extractSource>;
}

interface RenderedSource extends FetchedSource {
  method: "lightpanda" | "firecrawl";
}

function socialHost(hostname: string): boolean {
  return ["facebook.com", "instagram.com"].some(
    (domain) => hostname === domain || hostname.endsWith(`.${domain}`),
  );
}

function baseResult(url: string, at: string): ReadPageResult {
  return {
    attemptedUrl: url,
    finalUrl: url,
    retrievedAt: at,
    method: "http",
    status: "failed",
    markdown: "",
  };
}

const SAFE_REQUEST_REASONS = new Set([
  "oversized_response",
  "timeout",
  "redirect_without_location",
  "redirect_limit",
  "unsafe_address",
  "unsafe_url",
  "invalid_url",
]);

function requestReason(error: unknown): string {
  if (error instanceof UnsafeSourceError) {
    return error.message;
  }
  if (error instanceof FirecrawlError || error instanceof LightpandaError) {
    return error.message;
  }
  if (error instanceof Error && SAFE_REQUEST_REASONS.has(error.message)) {
    return error.message;
  }
  return "request_failed";
}

function stopsRender(error: unknown): boolean {
  return (
    error instanceof UnsafeSourceError ||
    (error instanceof LightpandaError && error.stopsFallback)
  );
}

async function tryLightpanda(
  direct: BoundedResponse,
  options: ReadPageOptions,
  trigger: RenderTrigger,
) {
  const endpoint = process.env.LIGHTPANDA_URL?.trim();
  const timeoutMs = Math.min(10_000, options.budget.remaining().durationMs);
  if (!endpoint || timeoutMs < 1_000 || options.signal?.aborted) {
    return;
  }
  const fields = {
    attemptedUrl: direct.finalUrl,
    httpStatus: direct.status,
    provider: "lightpanda",
    trigger,
  };
  try {
    options.budget.consumePage();
    const response = await (options.lightpandaRequest ?? getLightpandaResponse)(
      direct.finalUrl,
      {
        endpoint,
        timeoutMs,
        maxBytes: options.budget.limits.pageBytes,
        signal: options.signal,
        resolver: options.resolver,
      },
    );
    const extracted = extractLightpandaSource(
      response,
      options.budget.limits.pageBytes,
    );
    options.log?.info("Source rendered with Lightpanda", fields);
    return { response, extracted };
  } catch (error) {
    options.log?.warn("Lightpanda fallback failed", {
      ...fields,
      errorCode: requestReason(error),
      ...(error instanceof LightpandaError ? error.details : undefined),
    });
    if (stopsRender(error)) {
      throw error;
    }
  }
}

function extractLightpandaSource(response: BoundedResponse, maxBytes: number) {
  if (response.body.length > maxBytes) {
    throw new LightpandaError("oversized_response");
  }
  const extracted = extractSource(
    response.body.toString("utf8"),
    response.finalUrl,
    response.contentType,
  );
  if (
    (!extracted.markdown.trim() && !extracted.maps.length) ||
    extracted.needsJavascript
  ) {
    throw new LightpandaError("lightpanda_incomplete_render");
  }
  return extracted;
}

function isCompressed({ body, contentEncoding }: BoundedResponse): boolean {
  // Some servers send gzip without a Content-Encoding header.
  return (
    (body[0] === 0x1f && body[1] === 0x8b && body[2] === 0x08) ||
    (contentEncoding?.split(",").some((value) => {
      const encoding = value.trim().toLowerCase();
      return encoding !== "" && encoding !== "identity";
    }) ??
      false)
  );
}

async function tryRenderSource(
  direct: BoundedResponse,
  options: ReadPageOptions,
  result: ReadPageResult,
  trigger: RenderTrigger,
): Promise<RenderedSource | undefined> {
  const local = await tryLightpanda(direct, options, trigger);
  if (local) {
    return { ...local, method: "lightpanda" };
  }

  const apiKey = (options.firecrawlKey ?? process.env.FIRECRAWL_KEY)?.trim();
  if (
    !apiKey ||
    options.signal?.aborted ||
    options.budget.remaining().durationMs < 1_000
  ) {
    return;
  }
  options.budget.consumePage();
  const blocked = trigger === "http_403";
  const fields = { attemptedUrl: direct.finalUrl, provider: "firecrawl" };
  if (blocked) {
    result.method = "firecrawl";
    options.log?.info("Blocked source uses Firecrawl fallback", {
      ...fields,
      httpStatus: 403,
    });
  } else {
    options.log?.info("Source uses Firecrawl render fallback", {
      ...fields,
      trigger,
    });
  }
  const response = await (options.firecrawlRequest ?? getFirecrawlResponse)(
    direct.finalUrl,
    {
      apiKey,
      format: blocked ? "rawHtml" : "html",
      signal: options.signal,
      maxBytes: options.budget.limits.pageBytes,
      timeoutMs: Math.min(30_000, options.budget.remaining().durationMs),
      resolver: options.resolver,
    },
  );
  return { response, method: "firecrawl" };
}

async function fetchSource(
  url: string,
  options: ReadPageOptions,
  result: ReadPageResult,
): Promise<FetchedSource> {
  const response = await (options.request ?? getBoundedResponse)(url, {
    signal: options.signal,
    maxBytes: options.budget.limits.pageBytes,
    timeoutMs: Math.min(15_000, options.budget.remaining().durationMs),
    resolver: options.resolver,
    onRetry: () => options.budget.consumePage(),
  });
  result.finalUrl = response.finalUrl;
  result.httpStatus = response.status;
  if (response.status !== 403) {
    return { response };
  }
  const rendered = await tryRenderSource(response, options, result, "http_403");
  if (!rendered) {
    return { response };
  }
  result.method = rendered.method;
  return rendered;
}

async function tryRenderedFallback(
  response: BoundedResponse,
  extracted: ReturnType<typeof extractSource> | undefined,
  result: ReadPageResult,
  options: ReadPageOptions,
): Promise<MapReference[]> {
  const directMaps = extracted?.maps ?? [];
  const needsRender =
    !extracted ||
    (response.status === 200 &&
      extracted.needsJavascript &&
      (response.contentType.includes("text/html") ||
        response.contentType.includes("application/xhtml+xml")));
  if (
    result.method !== "http" ||
    !needsRender ||
    options.budget.remaining().durationMs < 1_000
  ) {
    return directMaps;
  }

  const failureMessage = extracted
    ? "JavaScript source Firecrawl fallback failed"
    : "Compressed source Firecrawl fallback failed";
  try {
    const trigger = extracted ? "javascript_required" : "compressed";
    const fallback = await tryRenderSource(response, options, result, trigger);
    if (!fallback) {
      return directMaps;
    }
    const renderedResponse = fallback.response;
    if (
      renderedResponse.status < 200 ||
      renderedResponse.status >= 300 ||
      renderedResponse.body.length > options.budget.limits.pageBytes
    ) {
      options.log?.warn(failureMessage, {
        attemptedUrl: response.finalUrl,
        provider: "firecrawl",
        errorCode:
          renderedResponse.body.length > options.budget.limits.pageBytes
            ? "oversized_response"
            : `firecrawl_page_http_${renderedResponse.status}`,
      });
      return directMaps;
    }
    const rendered =
      fallback.extracted ??
      extractSource(
        renderedResponse.body.toString("utf8"),
        renderedResponse.finalUrl,
        renderedResponse.contentType,
      );
    const markdown = [
      rendered.markdown,
      extracted?.markdown
        ? `## Direct HTTP response\n\n${extracted.markdown}`
        : "",
    ]
      .filter(Boolean)
      .join("\n\n");
    result.finalUrl = renderedResponse.finalUrl;
    result.httpStatus = renderedResponse.status;
    result.method = fallback.method;
    result.markdown = markdown;
    result.status = "ok";
    result.reasonCode = undefined;
    return mergeMapReferences(directMaps, rendered.maps);
  } catch (error) {
    if (stopsRender(error)) {
      result.reasonCode = requestReason(error);
      return directMaps;
    }
    options.log?.warn(failureMessage, {
      attemptedUrl: response.finalUrl,
      provider: "firecrawl",
      errorCode:
        error instanceof ResearchLimitError
          ? `${error.limit}_budget_exhausted`
          : requestReason(error),
    });
  }
  return directMaps;
}

async function appendMapEvidence(
  maps: MapReference[],
  result: ReadPageResult,
  options: ReadPageOptions,
): Promise<void> {
  for (const ref of maps) {
    let block = referenceMarkdown(ref);
    if (ref.mid) {
      try {
        options.budget.consumePage();
        const mapResponse = await (options.request ?? getBoundedResponse)(
          ref.url,
          {
            signal: options.signal,
            maxBytes: options.budget.limits.pageBytes,
            timeoutMs: Math.min(15_000, options.budget.remaining().durationMs),
            resolver: options.resolver,
            onRetry: () => options.budget.consumePage(),
          },
        );
        if (mapResponse.body.length > options.budget.limits.pageBytes) {
          throw new Error("oversized_response");
        }
        if (mapResponse.status < 200 || mapResponse.status >= 300) {
          throw new Error(`map_http_${mapResponse.status}`);
        }
        block += `\n\n${myMapMarkdown(parseMyMap(mapResponse.body.toString("utf8")))}`;
      } catch (error) {
        let reason = requestReason(error);
        if (error instanceof ResearchLimitError) {
          reason = `${error.limit}_budget_exhausted`;
        } else if (
          error instanceof Error &&
          /^(?:unsupported_map_data|map_http_\d+)$/.test(error.message)
        ) {
          reason = error.message;
        }
        block += `\n\nMap read incomplete: ${reason}. Point data is unverified.`;
        result.reasonCode ??= "map_read_incomplete";
      }
    }
    result.markdown += `\n\n${block}`;
  }
}

export async function readPage(
  inputUrl: string,
  options: ReadPageOptions,
): Promise<ReadPageResult> {
  const at = (options.now?.() ?? new Date()).toISOString();
  const result = baseResult(inputUrl, at);
  try {
    options.budget.consumePage();
  } catch (error) {
    if (error instanceof ResearchLimitError) {
      return {
        ...result,
        status: "failed",
        reasonCode: `${error.limit}_budget_exhausted`,
      };
    }
    throw error;
  }

  let parsed: URL;
  try {
    parsed = new URL(inputUrl);
    if (
      !["http:", "https:"].includes(parsed.protocol) ||
      parsed.username ||
      parsed.password
    ) {
      throw new Error("unsafe_url");
    }
  } catch {
    return { ...result, status: "failed", reasonCode: "invalid_url" };
  }
  if (socialHost(parsed.hostname)) {
    return {
      ...result,
      finalUrl: parsed.href,
      method: "social_stub",
      status: "unsupported",
      reasonCode: "social_content_unsupported",
    };
  }

  let fetched: FetchedSource;
  try {
    fetched = await fetchSource(parsed.href, options, result);
  } catch (error) {
    return {
      ...result,
      status: "failed",
      reasonCode:
        error instanceof ResearchLimitError
          ? `${error.limit}_budget_exhausted`
          : requestReason(error),
    };
  }

  const { response } = fetched;
  result.finalUrl = response.finalUrl;
  result.httpStatus = response.status;
  if (response.body.length > options.budget.limits.pageBytes) {
    return { ...result, status: "failed", reasonCode: "oversized_response" };
  }
  if (response.status < 200 || response.status >= 300) {
    return {
      ...result,
      status: "failed",
      reasonCode: `http_${response.status}`,
    };
  }
  const supported = [
    "text/html",
    "application/xhtml+xml",
    "text/plain",
    "application/json",
    "application/ld+json",
  ].some((type) => response.contentType.includes(type));
  if (!supported) {
    return {
      ...result,
      status: "unsupported",
      reasonCode: "unsupported_media_type",
    };
  }
  const extracted =
    fetched.extracted ??
    (isCompressed(response)
      ? undefined
      : extractSource(
          response.body.toString("utf8"),
          response.finalUrl,
          response.contentType,
        ));
  if (extracted) {
    result.markdown = extracted.markdown;
    result.status = "ok";
    if (extracted.needsJavascript) {
      result.reasonCode = "javascript_required";
    }
  } else {
    result.reasonCode = "unreadable_response";
  }

  const maps = await tryRenderedFallback(response, extracted, result, options);
  await appendMapEvidence(maps, result, options);
  return result;
}
