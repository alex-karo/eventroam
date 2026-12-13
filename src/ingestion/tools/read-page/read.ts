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
import {
  getLightpandaResponse,
  LightpandaError,
  MAX_LIGHTPANDA_DOM_BYTES,
} from "./lightpanda";
import { hasUsablePageContent } from "./render-decision";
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
  if (error instanceof ResearchLimitError) {
    return `${error.limit}_budget_exhausted`;
  }
  if (error instanceof UnsafeSourceError) {
    return error.message;
  }
  if (error instanceof FirecrawlError || error instanceof LightpandaError) {
    return error.message;
  }
  if (error instanceof Error) {
    const reason = error.name === "TimeoutError" ? "timeout" : error.message;
    if (SAFE_REQUEST_REASONS.has(reason)) {
      return reason;
    }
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
): Promise<RenderedSource | undefined> {
  const endpoint = process.env.LIGHTPANDA_URL?.trim();
  if (!endpoint || options.signal?.aborted) {
    return;
  }
  options.budget.consumePage();
  const fields = {
    attemptedUrl: direct.finalUrl,
    httpStatus: direct.status,
    provider: "lightpanda",
    trigger,
  };
  try {
    const response = await (options.lightpandaRequest ?? getLightpandaResponse)(
      direct.finalUrl,
      {
        endpoint,
        maxBytes: MAX_LIGHTPANDA_DOM_BYTES,
        signal: options.signal,
        resolver: options.resolver,
      },
    );
    const extracted = await extractLightpandaSource(response, options);
    options.log?.info("Source rendered with Lightpanda", fields);
    return { response, extracted, method: "lightpanda" };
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

async function extractLightpandaSource(
  response: BoundedResponse,
  options: ReadPageOptions,
) {
  if (response.body.length > MAX_LIGHTPANDA_DOM_BYTES) {
    throw new LightpandaError("oversized_response");
  }
  const extracted = extractSource(
    response.body.toString("utf8"),
    response.finalUrl,
    response.contentType,
  );
  if (
    (!extracted.markdown.trim() && !extracted.maps.length) ||
    (extracted.needsJavascript &&
      !(await hasUsablePageContent(
        extracted,
        response.finalUrl,
        "lightpanda",
        options,
      )))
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
  try {
    const local = await tryLightpanda(direct, options, trigger);
    if (local) {
      return local;
    }

    const apiKey = (options.firecrawlKey ?? process.env.FIRECRAWL_KEY)?.trim();
    if (!apiKey || options.signal?.aborted) {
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
        resolver: options.resolver,
      },
    );
    return { response, method: "firecrawl" };
  } catch (error) {
    if (!(error instanceof ResearchLimitError)) {
      throw error;
    }
  }
}

function requestPage(
  url: string,
  { request = getBoundedResponse, budget, signal, resolver }: ReadPageOptions,
) {
  return request(url, {
    signal,
    maxBytes: budget.limits.pageBytes,
    timeoutMs: Math.min(15_000, budget.remaining().durationMs),
    resolver,
    onRetry: () => budget.consumePage(),
  });
}

async function fetchSource(
  url: string,
  options: ReadPageOptions,
  result: ReadPageResult,
): Promise<FetchedSource> {
  const response = await requestPage(url, options);
  if (response.status !== 403) {
    return { response };
  }
  result.finalUrl = response.finalUrl;
  result.httpStatus = response.status;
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
  if (result.method !== "http" || !needsRender) {
    return directMaps;
  }

  const failureMessage = extracted
    ? "JavaScript source Firecrawl fallback failed"
    : "Compressed source Firecrawl fallback failed";
  try {
    if (
      extracted &&
      (await hasUsablePageContent(
        extracted,
        response.finalUrl,
        "http",
        options,
      ))
    ) {
      result.reasonCode = undefined;
      return directMaps;
    }
    const trigger = extracted ? "javascript_required" : "compressed";
    const fallback = await tryRenderSource(response, options, result, trigger);
    if (!fallback) {
      return directMaps;
    }
    const renderedResponse = fallback.response;
    if (
      fallback.method === "firecrawl" &&
      renderedResponse.body.length > options.budget.limits.pageBytes
    ) {
      throw new FirecrawlError("oversized_response");
    }
    if (renderedResponse.status < 200 || renderedResponse.status >= 300) {
      throw new FirecrawlError(
        `firecrawl_page_http_${renderedResponse.status}`,
      );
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
      errorCode: requestReason(error),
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
        const mapResponse = await requestPage(ref.url, options);
        if (mapResponse.body.length > options.budget.limits.pageBytes) {
          throw new Error("oversized_response");
        }
        if (mapResponse.status < 200 || mapResponse.status >= 300) {
          throw new Error(`map_http_${mapResponse.status}`);
        }
        block += `\n\n${myMapMarkdown(parseMyMap(mapResponse.body.toString("utf8")))}`;
      } catch (error) {
        let reason = requestReason(error);
        if (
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
  input: ReadPageOptions,
): Promise<ReadPageResult> {
  const { budget, signal, now } = input;
  const at = (now?.() ?? new Date()).toISOString();
  const result = baseResult(inputUrl, at);
  try {
    budget.consumePage();
  } catch (error) {
    if (error instanceof ResearchLimitError) {
      return { ...result, reasonCode: requestReason(error) };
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
    return { ...result, reasonCode: "invalid_url" };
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

  const options = {
    ...input,
    signal: AbortSignal.any([
      AbortSignal.timeout(budget.remaining().durationMs),
      ...(signal ? [signal] : []),
    ]),
  };
  let fetched: FetchedSource;
  try {
    fetched = await fetchSource(parsed.href, options, result);
  } catch (error) {
    return { ...result, reasonCode: requestReason(error) };
  }

  const { response } = fetched;
  result.finalUrl = response.finalUrl;
  result.httpStatus = response.status;
  if (
    result.method !== "lightpanda" &&
    response.body.length > budget.limits.pageBytes
  ) {
    return { ...result, reasonCode: "oversized_response" };
  }
  if (response.status < 200 || response.status >= 300) {
    return { ...result, reasonCode: `http_${response.status}` };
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
    if (extracted.needsJavascript && result.method === "http") {
      result.reasonCode = "javascript_required";
    }
  } else {
    result.reasonCode = "unreadable_response";
  }

  const maps = await tryRenderedFallback(response, extracted, result, options);
  await appendMapEvidence(maps, result, options);
  return result;
}
