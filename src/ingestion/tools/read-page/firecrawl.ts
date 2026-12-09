import { z } from "zod";
import {
  validateSourceUrl,
  type BoundedResponse,
  type LookupHost,
} from "../network";

const FIRECRAWL_TIMEOUT_MS = 30_000;

const scrapeResponse = z.object({
  success: z.literal(true),
  data: z.object({
    rawHtml: z.string().optional(),
    html: z.string().optional(),
    metadata: z.object({
      statusCode: z.number().int().min(100).max(599),
      url: z.string().optional(),
      sourceURL: z.string().optional(),
    }),
  }),
});

export class FirecrawlError extends Error {
  constructor(reason: string) {
    super(reason);
    this.name = "FirecrawlError";
  }
}

/** Fetch HTML so fallback pages use the same extraction rules as HTTP. */
export async function getFirecrawlResponse(
  target: string,
  options: {
    apiKey: string;
    maxBytes: number;
    signal?: AbortSignal;
    format?: "html" | "rawHtml";
    resolver?: LookupHost;
    request?: typeof fetch;
  },
): Promise<BoundedResponse> {
  const format = options.format ?? "rawHtml";
  const signal = AbortSignal.any([
    AbortSignal.timeout(FIRECRAWL_TIMEOUT_MS),
    ...(options.signal ? [options.signal] : []),
  ]);
  try {
    await validateSourceUrl(target, options.resolver, signal);
    const response = await (options.request ?? fetch)(
      "https://api.firecrawl.dev/v2/scrape",
      {
        method: "POST",
        redirect: "error",
        signal,
        headers: {
          authorization: `Bearer ${options.apiKey}`,
          "content-type": "application/json",
        },
        body: JSON.stringify({
          url: target,
          formats: [format],
          onlyMainContent: false,
          maxAge: 0,
          timeout: FIRECRAWL_TIMEOUT_MS,
          proxy: "auto",
          skipTlsVerification: false,
        }),
      },
    );
    if (!response.ok) {
      await response.body?.cancel();
      throw new FirecrawlError(`firecrawl_http_${response.status}`);
    }
    if (Number(response.headers.get("content-length")) > options.maxBytes) {
      await response.body?.cancel();
      throw new FirecrawlError("oversized_response");
    }
    const chunks: Uint8Array[] = [];
    let bytes = 0;
    if (response.body) {
      for await (const chunk of response.body) {
        signal.throwIfAborted();
        bytes += chunk.byteLength;
        if (bytes > options.maxBytes) {
          throw new FirecrawlError("oversized_response");
        }
        chunks.push(chunk);
      }
    }
    const parsed = scrapeResponse.safeParse(
      JSON.parse(Buffer.concat(chunks).toString("utf8")),
    );
    if (!parsed.success) {
      throw new FirecrawlError("firecrawl_invalid_response");
    }
    const { metadata } = parsed.data.data;
    const html = parsed.data.data[format];
    if (typeof html !== "string") {
      throw new FirecrawlError("firecrawl_invalid_response");
    }
    const finalUrl = metadata.url ?? metadata.sourceURL ?? target;
    await validateSourceUrl(finalUrl, options.resolver, signal);
    signal.throwIfAborted();
    return {
      finalUrl,
      status: metadata.statusCode,
      contentType: "text/html",
      body: Buffer.from(html),
    };
  } catch (error) {
    if (signal.aborted) {
      throw new FirecrawlError("timeout");
    }
    if (error instanceof SyntaxError) {
      throw new FirecrawlError("firecrawl_invalid_response");
    }
    throw error;
  }
}
