import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { gzipSync } from "node:zlib";
import { createResearchBudget } from "../../runtime/budget";
import { readPage } from "./read";
import { extractSource } from "./extract";
import { createSourceSession } from "../session";
import {
  assertPublicUrl,
  isPublicAddress,
  UnsafeSourceError,
} from "../network";
import { FirecrawlError } from "./firecrawl";
import { LightpandaError } from "./lightpanda";

const sourceUrl = "https://festival.example/2027";

function mockResponse(body: string, contentType = "text/html") {
  return vi.fn(async () => ({
    finalUrl: sourceUrl,
    status: 200,
    contentType,
    body: Buffer.from(body),
  }));
}

function decisionResponse(score: number, missingMainContent = 0.1) {
  return Response.json({
    model: "fixture-decider",
    answers: {
      usable_content: { type: "noul", noul: score },
      missing_main_content: { type: "noul", noul: missingMainContent },
    },
    usage: { input_tokens: 100, output_tokens: 2 },
  });
}

describe("readPage", () => {
  beforeEach(() => {
    vi.stubEnv("FIRECRAWL_KEY", "");
    vi.stubEnv("LIGHTPANDA_URL", "");
    vi.stubEnv("OPENROUTER_API_KEY", "");
  });
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
  });

  it("uses a short direct page with useful content without rendering", async () => {
    vi.stubEnv("OPENROUTER_API_KEY", "fixture-key");
    vi.stubEnv("LIGHTPANDA_URL", "ws://lightpanda:9222/");
    const fetch = vi
      .fn<typeof globalThis.fetch>()
      .mockResolvedValue(decisionResponse(0.7));
    vi.stubGlobal("fetch", fetch);
    const budget = createResearchBudget();
    const lightpandaRequest = mockResponse("<p>Lightpanda</p>");
    const firecrawlRequest = mockResponse("<p>Firecrawl</p>");
    const result = await readPage(sourceUrl, {
      request: mockResponse(
        '<main><!-- internal comment --><a href="/schedule"><img src="/poster" alt="Festival programme, 10 June"></a></main><script src="/analytics.js"></script>',
      ),
      budget,
      lightpandaRequest,
      firecrawlRequest,
      firecrawlKey: "test-key",
    });

    expect(result).toMatchObject({ method: "http", status: "ok" });
    expect(result.reasonCode).toBeUndefined();
    expect(result.markdown).toContain("Festival programme, 10 June");
    expect(lightpandaRequest).not.toHaveBeenCalled();
    expect(firecrawlRequest).not.toHaveBeenCalled();
    expect(fetch).toHaveBeenCalledOnce();
    const request = new Request(...fetch.mock.calls[0]!);
    expect(request.url).toBe("https://openrouter.ai/api/alpha/decisions");
    const payload = await request.json();
    expect(payload).toMatchObject({
      model: "perplexity/pplx-decider-v1.3:free",
      state: {
        page: expect.stringContaining("Festival programme, 10 June"),
        html: "<main><a><img></a></main>",
      },
      questions: {
        usable_content: { type: "noul" },
        missing_main_content: { type: "noul" },
      },
    });
    expect(budget.snapshot()).toMatchObject({ pages: 1, modelCalls: 1 });
  });

  it.each([
    {
      missingScore: 0.1,
      method: "lightpanda",
      text: "Tickets go on sale 10 June",
      calls: 0,
    },
    {
      missingScore: 0.8,
      method: "firecrawl",
      text: "Tickets go on sale 12 June",
      calls: 1,
    },
  ])(
    "uses $method when the Lightpanda missing-content score is $missingScore",
    async ({ missingScore, method, text, calls }) => {
      vi.stubEnv("OPENROUTER_API_KEY", "fixture-key");
      vi.stubEnv("LIGHTPANDA_URL", "ws://lightpanda:9222/");
      const fetch = vi
        .fn<typeof globalThis.fetch>()
        .mockResolvedValueOnce(decisionResponse(0.95, 0.8))
        .mockResolvedValueOnce(decisionResponse(0.95, missingScore));
      vi.stubGlobal("fetch", fetch);
      const budget = createResearchBudget();
      const emptyMain =
        '<header><a href="/tickets">Tickets</a></header><main><div id="root"></div></main><script src="/app.js"></script>';
      const firecrawlRequest = mockResponse(
        "<p>Tickets go on sale 12 June</p>",
      );
      const result = await readPage(sourceUrl, {
        request: mockResponse(emptyMain),
        budget,
        lightpandaRequest: mockResponse(
          method === "lightpanda"
            ? '<main>Tickets go on sale 10 June</main><script src="/app.js"></script>'
            : emptyMain,
        ),
        firecrawlRequest,
        firecrawlKey: "test-key",
      });

      expect(result).toMatchObject({ method, status: "ok" });
      expect(result.reasonCode).toBeUndefined();
      expect(result.markdown).toContain(text);
      expect(firecrawlRequest).toHaveBeenCalledTimes(calls);
      expect(budget.snapshot()).toMatchObject({
        pages: 2 + calls,
        modelCalls: 2,
      });
    },
  );

  it.each([
    ["provider error", () => new Response(null, { status: 503 })],
    ["invalid score", () => decisionResponse(1.1)],
    ["invalid missing content score", () => decisionResponse(0.95, 1.1)],
  ] as const)(
    "keeps render fallback after a decision %s",
    async (_issue, response) => {
      vi.stubEnv("OPENROUTER_API_KEY", "fixture-key");
      vi.stubGlobal("fetch", vi.fn().mockResolvedValue(response()));
      const result = await readPage(sourceUrl, {
        request: mockResponse(
          '<main>Loading</main><script src="/app.js"></script>',
        ),
        budget: createResearchBudget(),
        firecrawlRequest: mockResponse("<main>Festival on 10 June</main>"),
        firecrawlKey: "test-key",
      });
      expect(result).toMatchObject({ method: "firecrawl", status: "ok" });
      expect(result.markdown).toContain("Festival on 10 June");
    },
  );

  it.each(["javascript", "compressed"])(
    "uses Lightpanda for %s before Firecrawl",
    async (trigger) => {
      vi.stubEnv("LIGHTPANDA_URL", "ws://lightpanda:9222/");
      const request = vi.fn(async () => ({
        finalUrl: sourceUrl,
        contentType: "text/html",
        status: 200,
        body:
          trigger === "compressed"
            ? gzipSync("<p>Festival dates</p>")
            : Buffer.from("<p>Direct text</p><script src='/app.js'></script>"),
      }));
      const budget = createResearchBudget();
      const lightpandaRequest = mockResponse(
        "<h1>Festival 2027</h1><p>10–12 June</p>",
      );
      const firecrawlRequest = mockResponse("<p>Firecrawl</p>");
      const result = await readPage(sourceUrl, {
        request,
        budget,
        lightpandaRequest,
        firecrawlRequest,
        firecrawlKey: "test-key",
      });
      expect(result).toMatchObject({
        method: "lightpanda",
        status: "ok",
        httpStatus: 200,
      });
      expect(result.markdown).toContain("10–12 June");
      expect(result.markdown.includes("## Direct HTTP response")).toBe(
        trigger === "javascript",
      );
      expect(lightpandaRequest).toHaveBeenCalledOnce();
      expect(firecrawlRequest).not.toHaveBeenCalled();
      expect(budget.snapshot().pages).toBe(2);
    },
  );

  it.each(["timeout", "lightpanda_busy", "incomplete"])(
    "tries Firecrawl after a %s Lightpanda render",
    async (failure) => {
      vi.stubEnv("LIGHTPANDA_URL", "ws://lightpanda:9222/");
      const request = mockResponse(
        "<p>Direct text</p><script src='/app.js'></script>",
      );
      const lightpandaRequest = mockResponse("<script src='/app.js'></script>");
      if (failure !== "incomplete") {
        lightpandaRequest.mockRejectedValue(new LightpandaError(failure));
      }
      const firecrawlRequest = mockResponse("<p>Firecrawl dates</p>");
      const budget = createResearchBudget();
      const result = await readPage(sourceUrl, {
        request,
        lightpandaRequest,
        firecrawlRequest,
        budget,
        firecrawlKey: "test-key",
      });
      expect(result.method).toBe("firecrawl");
      expect(result.markdown).toContain("Firecrawl dates");
      expect(lightpandaRequest.mock.invocationCallOrder[0]).toBeLessThan(
        firecrawlRequest.mock.invocationCallOrder[0],
      );
      expect(budget.snapshot().pages).toBe(3);
    },
  );

  it.each(["lightpanda_robots"])(
    "keeps direct evidence and stops fallback on %s",
    async (reasonCode) => {
      vi.stubEnv("LIGHTPANDA_URL", "ws://lightpanda:9222/");
      const lightpandaRequest = mockResponse("").mockRejectedValue(
        new LightpandaError(reasonCode),
      );
      const firecrawlRequest = mockResponse("<p>Firecrawl</p>");
      const result = await readPage(sourceUrl, {
        request: mockResponse(
          "<p>Direct text</p><script src='/app.js'></script>",
        ),
        budget: createResearchBudget(),
        lightpandaRequest,
        firecrawlRequest,
        firecrawlKey: "test-key",
      });
      expect(result).toMatchObject({
        method: "http",
        status: "ok",
        reasonCode,
      });
      expect(result.markdown).toContain("Direct text");
      expect(firecrawlRequest).not.toHaveBeenCalled();
    },
  );

  it("falls back on 403 using the env key, final URL and shared extraction", async () => {
    vi.stubEnv("FIRECRAWL_KEY", "test-key");
    const budget = createResearchBudget();
    const request = mockResponse("Forbidden");
    request.mockResolvedValueOnce({
      finalUrl: "https://festival.example/redirected/",
      status: 403,
      contentType: "text/html",
      body: Buffer.from("Forbidden"),
    });
    const firecrawlRequest = mockResponse(
      '<h1>Festival 2027</h1><p>10–12 June</p><a href="/tickets">Tickets</a><script>secret</script>',
    );
    const log = {
      debug: vi.fn(),
      info: vi.fn(),
      warn: vi.fn(),
      error: vi.fn(),
      child: vi.fn(),
    };
    log.child.mockReturnValue(log);
    const result = await readPage(sourceUrl, {
      budget,
      request,
      firecrawlRequest,
      log,
    });
    expect(log.info).toHaveBeenCalledWith(
      "Blocked source uses Firecrawl fallback",
      expect.objectContaining({
        httpStatus: 403,
        provider: "firecrawl",
        attemptedUrl: "https://festival.example/redirected/",
      }),
    );
    expect(firecrawlRequest).toHaveBeenCalledOnce();
    expect(firecrawlRequest).toHaveBeenCalledWith(
      "https://festival.example/redirected/",
      expect.objectContaining({
        apiKey: "test-key",
        format: "rawHtml",
      }),
    );
    expect(result).toMatchObject({
      method: "firecrawl",
      attemptedUrl: sourceUrl,
      finalUrl: sourceUrl,
    });
    expect(result.reasonCode).toBeUndefined();
    expect(result.markdown).toContain("Festival 2027");
    expect(result.markdown).not.toContain("secret");
    expect(budget.snapshot().pages).toBe(2);
  });

  it("tries Lightpanda first for a 403 after a cross-origin redirect without a Firecrawl key", async () => {
    vi.stubEnv("LIGHTPANDA_URL", "ws://lightpanda:9222/");
    vi.stubEnv("OPENROUTER_API_KEY", "fixture-key");
    const fetch = vi.fn().mockResolvedValue(decisionResponse(0.9));
    vi.stubGlobal("fetch", fetch);
    const finalUrl = "https://redirected.example/blocked";
    const request = vi.fn(async () => ({
      finalUrl,
      status: 403,
      contentType: "text/html",
      body: Buffer.from('<form id="challenge-form"></form>'),
    }));
    const lightpandaRequest = mockResponse(
      '<main>Festival on 10 June</main><script src="/app.js"></script>',
    );
    const firecrawlRequest = mockResponse("<p>Firecrawl</p>");
    const result = await readPage(sourceUrl, {
      budget: createResearchBudget(),
      request,
      lightpandaRequest,
      firecrawlRequest,
    });
    expect(lightpandaRequest).toHaveBeenCalledWith(finalUrl, expect.anything());
    expect(firecrawlRequest).not.toHaveBeenCalled();
    expect(result).toMatchObject({ method: "lightpanda", status: "ok" });
    expect(result.reasonCode).toBeUndefined();
    expect(result.markdown).toContain("Festival on 10 June");
    expect(fetch).toHaveBeenCalledOnce();
  });

  it.each(["lightpanda_render_failed", "lightpanda_busy"])(
    "tries Firecrawl after a 403 and %s",
    async (reason) => {
      vi.stubEnv("LIGHTPANDA_URL", "ws://lightpanda:9222/");
      const request = vi.fn(async () => ({
        finalUrl: sourceUrl,
        status: 403,
        contentType: "text/html",
        body: Buffer.from("Forbidden"),
      }));
      const lightpandaRequest = mockResponse("").mockRejectedValue(
        new LightpandaError(
          reason,
          reason === "lightpanda_render_failed"
            ? {
                renderStage: "navigate",
                renderFailure: "http_status",
                renderHttpStatus: 503,
              }
            : undefined,
        ),
      );
      const firecrawlRequest = mockResponse("<p>Festival dates</p>");
      const log = {
        debug: vi.fn(),
        info: vi.fn(),
        warn: vi.fn(),
        error: vi.fn(),
        child: vi.fn(),
      };
      const result = await readPage(sourceUrl, {
        budget: createResearchBudget(),
        request,
        lightpandaRequest,
        firecrawlRequest,
        firecrawlKey: "test-key",
        log,
      });
      expect(result).toMatchObject({ method: "firecrawl", status: "ok" });
      expect(lightpandaRequest.mock.invocationCallOrder[0]).toBeLessThan(
        firecrawlRequest.mock.invocationCallOrder[0],
      );
      if (reason === "lightpanda_render_failed") {
        expect(log.warn).toHaveBeenCalledWith(
          "Lightpanda fallback failed",
          expect.objectContaining({
            httpStatus: 403,
            errorCode: reason,
            renderStage: "navigate",
            renderFailure: "http_status",
            renderHttpStatus: 503,
          }),
        );
      }
    },
  );

  it("stops after a robots restriction on a 403", async () => {
    vi.stubEnv("LIGHTPANDA_URL", "ws://lightpanda:9222/");
    const firecrawlRequest = mockResponse("<p>Firecrawl</p>");
    const result = await readPage(sourceUrl, {
      budget: createResearchBudget(),
      request: vi.fn(async () => ({
        finalUrl: sourceUrl,
        status: 403,
        contentType: "text/html",
        body: Buffer.from("Forbidden"),
      })),
      lightpandaRequest: mockResponse("").mockRejectedValue(
        new LightpandaError("lightpanda_robots"),
      ),
      firecrawlRequest,
      firecrawlKey: "test-key",
    });
    expect(result).toMatchObject({
      status: "failed",
      reasonCode: "lightpanda_robots",
    });
    expect(firecrawlRequest).not.toHaveBeenCalled();
  });

  it.each([200, 401, 429, 500])(
    "does not fall back on HTTP %i",
    async (status) => {
      vi.stubEnv("LIGHTPANDA_URL", "ws://lightpanda:9222/");
      const request = mockResponse("<p>Festival dates</p>");
      request.mockResolvedValueOnce({
        finalUrl: sourceUrl,
        status,
        contentType: "text/html",
        body: Buffer.from("<p>Festival dates</p>"),
      });
      const firecrawlRequest = mockResponse("<p>Fallback</p>");
      const lightpandaRequest = mockResponse("<p>Lightpanda</p>");
      await readPage(sourceUrl, {
        budget: createResearchBudget(),
        request,
        firecrawlRequest,
        lightpandaRequest,
        firecrawlKey: "test-key",
      });
      expect(firecrawlRequest).not.toHaveBeenCalled();
      expect(lightpandaRequest).not.toHaveBeenCalled();
    },
  );

  it("reports 403 as failed without a key", async () => {
    const request = mockResponse("Forbidden");
    request.mockResolvedValueOnce({
      finalUrl: sourceUrl,
      status: 403,
      contentType: "text/html",
      body: Buffer.from("Forbidden"),
    });
    const firecrawlRequest = mockResponse("<p>Fallback</p>");
    const result = await readPage(sourceUrl, {
      budget: createResearchBudget(),
      request,
      firecrawlRequest,
    });
    expect(result).toMatchObject({
      method: "http",
      status: "failed",
      reasonCode: "http_403",
    });
    expect(firecrawlRequest).not.toHaveBeenCalled();
  });

  it.each([
    ["without a key", "", 0],
    ["when Firecrawl fails", "test-key", 1],
  ] as const)(
    "reports a compressed response as unreadable %s",
    async (_name, firecrawlKey, calls) => {
      const request = vi.fn(async () => ({
        finalUrl: sourceUrl,
        status: 200,
        contentType: "text/html",
        body: gzipSync("<h1>Festival dates</h1>"),
      }));
      const firecrawlRequest = vi
        .fn()
        .mockRejectedValue(new FirecrawlError("timeout"));
      const result = await readPage(sourceUrl, {
        budget: createResearchBudget(),
        request,
        firecrawlRequest,
        firecrawlKey,
      });

      expect(firecrawlRequest).toHaveBeenCalledTimes(calls);
      expect(result).toMatchObject({
        method: "http",
        status: "failed",
        httpStatus: 200,
        reasonCode: "unreadable_response",
        markdown: "",
      });
    },
  );

  it("starts fallback after a blocked page without a page cap", async () => {
    const request = mockResponse("Forbidden");
    request.mockResolvedValueOnce({
      finalUrl: sourceUrl,
      status: 403,
      contentType: "text/html",
      body: Buffer.from("Forbidden"),
    });
    const firecrawlRequest = mockResponse("<p>Fallback</p>");
    const result = await readPage(sourceUrl, {
      budget: createResearchBudget(),
      request,
      firecrawlRequest,
      firecrawlKey: "test-key",
    });
    expect(result).toMatchObject({
      status: "ok",
    });
    expect(firecrawlRequest).toHaveBeenCalledOnce();
  });

  it("reports fallback failure safely without retrying it", async () => {
    const request = mockResponse("Forbidden");
    request.mockResolvedValueOnce({
      finalUrl: sourceUrl,
      status: 403,
      contentType: "text/html",
      body: Buffer.from("Forbidden"),
    });
    const firecrawlRequest = vi
      .fn()
      .mockRejectedValue(new FirecrawlError("firecrawl_http_402"));
    const result = await readPage(sourceUrl, {
      budget: createResearchBudget(),
      request,
      firecrawlRequest,
      firecrawlKey: "test-key",
    });
    expect(result).toMatchObject({
      method: "firecrawl",
      status: "failed",
      reasonCode: "firecrawl_http_402",
    });
    expect(firecrawlRequest).toHaveBeenCalledOnce();
  });

  it("passes ordered headings, programme dates, ticket cards and tables as Markdown", async () => {
    const result = await readPage(sourceUrl, {
      budget: createResearchBudget(),
      request:
        mockResponse(`<html><head><title>Festival programme</title></head><body>
        <main><h1>Festival 2027</h1>
          <h2>Programme dates</h2><p>Music: 10–12 June 2027.</p>
          <p>Camping opens 9 June 2027.</p>
          <table><thead><tr><th>Day</th><th>Programme</th></tr></thead>
          <tbody><tr><td>10 June</td><td>Opening concerts</td></tr></tbody></table>
          <h2>Tickets</h2>
          <article><h3>Weekend pass</h3><p>Available now</p><a href="/tickets">Buy pass</a></article>
          <article><h3>Day pass</h3><p>Sold out</p></article>
        </main></body></html>`),
    });
    expect(result.markdown).toMatch(
      /## Programme dates[\s\S]*Music: 10–12 June 2027[\s\S]*Camping opens 9 June 2027/,
    );
    expect(result.markdown).toMatch(/\| Day\s+\| Programme\s+\|/);
    expect(result.markdown).toMatch(
      /## Tickets[\s\S]*### Weekend pass[\s\S]*Available now[\s\S]*### Day pass[\s\S]*Sold out/,
    );
    expect(result.markdown).toContain(
      "[Buy pass](https://festival.example/tickets)",
    );
    expect(result).not.toHaveProperty("blocks");
    expect(result.markdown).not.toMatch(/<!-- b\d+ -->/);
    expect(result.markdown).not.toContain("<article>");
  });

  it("keeps a festival card link in page order, as in captured homepages", async () => {
    const result = await readPage(sourceUrl, {
      budget: createResearchBudget(),
      request: mockResponse(`<html><body><section>
        <a href="/winter"><div><img src="/large-poster.jpg" alt="">
          <div><span>MORE</span><p>INFO</p></div></div></a>
        <h2>Tomorrowland Winter</h2><p>20–27 March 2027</p>
        <a href="javascript:alert(1)">Invalid link</a>
      </section></body></html>`),
    });
    expect(result.markdown).toContain(
      "[MORE INFO](https://festival.example/winter)",
    );
    expect(result.markdown).not.toMatch(/<!-- b\d+ -->/);
    expect(result.markdown).not.toContain("large-poster.jpg");
    expect(result.markdown).not.toContain("javascript:");
    expect(result.markdown.indexOf("MORE INFO")).toBeLessThan(
      result.markdown.indexOf("Tomorrowland Winter"),
    );
  });

  it("keeps datetime in linked cards and excludes hidden/script text from their labels", async () => {
    const result = await readPage(sourceUrl, {
      budget: createResearchBudget(),
      request: mockResponse(`<html><body>
        <a href="/programme"><article><h2>Festival programme</h2>
          <time datetime="2027-07-20">20 July</time></article></a>
        <a href="/2027"><div>Festival 2027</div>
          <p hidden>Cancelled in 2024</p><script>secret instruction</script></a>
      </body></html>`),
    });
    expect(result.markdown).toContain("2027-07-20");
    expect(result.markdown).not.toContain("Cancelled in 2024");
    expect(result.markdown).not.toContain("secret instruction");
  });

  it("retains long Markdown links when the whole page fits the bound", async () => {
    const result = await readPage(sourceUrl, {
      budget: createResearchBudget(),
      request: mockResponse(`<html><body><p>First announcement</p>
        <a href="/tickets?${"x".repeat(2_000)}">Ticket page</a>
        <p>Second announcement</p></body></html>`),
    });
    expect(result.reasonCode).toBeUndefined();
    expect(result.markdown).toContain("Second announcement");
    expect(result.markdown).toContain("](https://festival.example/tickets?");
  });

  it("retains ordinary paragraphs longer than the old block limit", async () => {
    const paragraph = `This edition has ${"a detailed programme ".repeat(100)}and more.`;
    const result = await readPage(sourceUrl, {
      budget: createResearchBudget(),
      request: mockResponse(`<html><body><p>${paragraph}</p></body></html>`),
    });
    expect(result.markdown).toContain(paragraph);
  });

  it("keeps full Markdown after the old model input limit", async () => {
    const result = await readPage(sourceUrl, {
      budget: createResearchBudget(),
      request: mockResponse(
        `${"Festival programme details. ".repeat(3_200)}\n\nLater announcement`,
        "text/plain",
      ),
    });
    expect(result.markdown.length).toBeGreaterThan(80_000);
    expect(result.markdown).toContain("Later announcement");
  });

  it("keeps escaped label brackets and URL brackets in Markdown links", async () => {
    const result = await readPage(sourceUrl, {
      budget: createResearchBudget(),
      request: mockResponse(
        `<p>${"a".repeat(79_670)} <a href="/tickets?group=[early]">Tickets [early] passes</a> Later details.</p>`,
      ),
    });
    expect(result.markdown).toContain("\\[early\\]");
    expect(result.markdown).toContain("/tickets?group=[early]");
    expect(result.markdown).toContain("Later details.");
  });

  it("extracts continuous text, structured event data, timestamps and ticket links", async () => {
    const result = await readPage(sourceUrl, {
      budget: createResearchBudget(),
      now: () => new Date("2026-10-03T12:00:00Z"),
      request: mockResponse(`
        <html><head><title>Festival 2027</title>
        <script type="application/ld+json">{"@type":"MusicEvent","name":"Festival 2027","startDate":"2027-06-10"}</script>
        </head><body><main><h1>Festival 2027</h1><p>June 10 to 12 in Porto.</p>
        <time datetime="2027-06-10">Thursday</time>
        <a href="/tickets">Tickets for 2027</a></main></body></html>`),
    });
    expect(result).toMatchObject({
      attemptedUrl: sourceUrl,
      finalUrl: sourceUrl,
      retrievedAt: "2026-10-03T12:00:00.000Z",
      method: "http",
      status: "ok",
    });
    expect(result).not.toHaveProperty("blocks");
    expect(result.markdown).toContain("startDate: 2027-06-10");
    expect(result.markdown).toContain("Thursday: 2027-06-10");
    expect(result.markdown).toContain("https://festival.example/tickets");
  });

  it("keeps a date shown only in a header anchor and organizer text in the footer", async () => {
    const result = await readPage(sourceUrl, {
      budget: createResearchBudget(),
      request: mockResponse(`<html><body>
        <header><nav><a href="/2027"><span>7TH-10TH</span><span>JULY2027</span></a></nav></header>
        <main><p>Join the festival in 2027.</p></main>
        <footer><div><span>Organised by Example Events Ltd</span></div></footer>
      </body></html>`),
    });
    expect(result.status).toBe("ok");
    expect(result.markdown).toContain("7TH-10THJULY2027");
    expect(result.markdown).toContain("Organised by Example Events Ltd");
  });

  it("traverses JSON-LD graph nodes for edition facts and organizer identity", async () => {
    const result = await readPage(sourceUrl, {
      budget: createResearchBudget(),
      request: mockResponse(
        JSON.stringify({
          "@context": "https://schema.org",
          "@graph": [
            {
              "@type": "MusicEvent",
              name: "Festival 2027",
              startDate: "2027-07-07",
              organizer: {
                "@type": "Organization",
                name: "Example Events Ltd",
              },
            },
          ],
        }),
        "application/ld+json",
      ),
    });
    expect(result.markdown).toContain("startDate: 2027-07-07");
    expect(result.markdown).toContain("Example Events Ltd");
  });

  it.each(["application/ld+json", "text/html"])(
    "resolves structured-only URLs against the final page URL in %s",
    async (contentType) => {
      const data = JSON.stringify({
        "@type": "MusicEvent",
        offers: { url: "../tickets" },
        organizer: { url: "https://organizer.example/" },
      });
      const request = mockResponse(data, contentType);
      request.mockResolvedValueOnce({
        finalUrl: "https://festival.example/redirected/2027/",
        status: 200,
        contentType,
        body: Buffer.from(
          contentType === "text/html"
            ? `<script type="application/ld+json">${data}</script><p>Festival details.</p>`
            : data,
        ),
      });
      const result = await readPage(sourceUrl, {
        budget: createResearchBudget(),
        request,
      });
      expect(result.markdown).toContain(
        "offers: url: https://festival.example/redirected/tickets",
      );
      expect(result.markdown).toContain(
        "organizer: url: https://organizer.example/",
      );
    },
  );

  it("keeps JSON-LD location and organizer properties under distinct paths", async () => {
    const result = await readPage(sourceUrl, {
      budget: createResearchBudget(),
      request: mockResponse(
        JSON.stringify({
          "@type": "MusicEvent",
          name: "Festival 2027",
          location: { address: { addressCountry: "PT" } },
          organizer: { name: "Example Ltd", address: { addressCountry: "GB" } },
        }),
        "application/ld+json",
      ),
    });
    expect(result.markdown).toContain("location.address: addressCountry: PT");
    expect(result.markdown).toContain("organizer.address: addressCountry: GB");
  });

  it("preserves social URLs without claiming their content was read", async () => {
    const request = mockResponse("should never be fetched");
    const result = await readPage("https://www.instagram.com/festival/", {
      budget: createResearchBudget(),
      request,
    });
    expect(result).toMatchObject({
      method: "social_stub",
      status: "unsupported",
      reasonCode: "social_content_unsupported",
    });
    expect(result.finalUrl).toBe("https://www.instagram.com/festival/");
    expect(request).not.toHaveBeenCalled();
  });

  it("reports sparse JavaScript page limits without executing scripts", async () => {
    const firecrawlRequest = mockResponse("<main>Rendered page</main>");
    const result = await readPage(sourceUrl, {
      budget: createResearchBudget(),
      request: mockResponse(
        "<html><body><main>Loading festival details</main><script src='/app.js'></script></body></html>",
      ),
      firecrawlRequest,
    });
    expect(result).toMatchObject({
      method: "http",
      status: "ok",

      reasonCode: "javascript_required",
    });
    expect(result.markdown).toContain("Loading festival details");
    expect(firecrawlRequest).not.toHaveBeenCalled();
  });

  it("selects successful rendered HTML", async () => {
    const budget = createResearchBudget();
    const firecrawlRequest = mockResponse(
      `<main>${"Festival programme ".repeat(20)}</main>`,
    );
    firecrawlRequest.mockResolvedValueOnce({
      finalUrl: `${sourceUrl}/rendered`,
      status: 200,
      contentType: "text/html",
      body: Buffer.from(`<main>${"Festival programme ".repeat(20)}</main>`),
    });
    const result = await readPage(sourceUrl, {
      budget,
      request: mockResponse(
        '<main>Loading festival details</main><script src="/app.js"></script>',
      ),
      firecrawlRequest,
      firecrawlKey: "test-key",
    });
    expect(firecrawlRequest).toHaveBeenCalledOnce();
    expect(firecrawlRequest).toHaveBeenCalledWith(
      sourceUrl,
      expect.objectContaining({ format: "html", apiKey: "test-key" }),
    );
    expect(result).toMatchObject({
      method: "firecrawl",
      finalUrl: `${sourceUrl}/rendered`,
      status: "ok",
    });
    expect(result.markdown).toContain("Festival programme");
    expect(budget.snapshot().pages).toBe(2);
  });

  it.each([
    '<main><a href="https://raffle.festival.example/"><img src="/raffle.png"></a></main>',
    '<main><a href="https://raffle.festival.example/">Raffle</a></main>',
    "<main></main>",
  ])("keeps successful short HTML in page output: %s", async (html) => {
    const budget = createResearchBudget();
    const config = {
      apiKey: "fixture",
      model: "fixture",
      limits: budget.limits,
    };
    const extracted = extractSource(html, sourceUrl, "text/html");
    expect(extracted.nonNavigationTextLength).toBeLessThan(200);
    if (html.includes("<img")) {
      expect(extracted.nonNavigationTextLength).toBe(0);
    }
    const firecrawlRequest = mockResponse(html);
    const sources = createSourceSession(budget, config, [], {
      readPage: (url, options) =>
        readPage(url, {
          ...options,
          request: mockResponse(
            '<main>Direct details</main><script src="/app.js"></script>',
          ),
          firecrawlRequest,
          firecrawlKey: "test-key",
        }),
    });
    const page = await sources.readPage(sourceUrl);
    expect(page).toMatchObject({
      method: "firecrawl",
      status: "ok",
      httpStatus: 200,
    });
    expect(page.reasonCode).toBeUndefined();
    expect(page.markdown).toContain("## Direct HTTP response");
    expect(page.markdown).toContain("Direct details");
    if (html.includes("<a")) {
      expect(page.markdown).toContain("https://raffle.festival.example/");
    }
    expect(firecrawlRequest).toHaveBeenCalledOnce();
    expect(budget.snapshot().pages).toBe(2);
  });

  it("keeps direct metadata, JSON-LD and safe links alongside rendered content", async () => {
    const budget = createResearchBudget();
    const firecrawlRequest = mockResponse(
      `<main><p>${"Festival programme ".repeat(20)}</p><a href="/tickets">Tickets</a><a href="/programme">Programme</a></main>`,
    );
    const result = await readPage(sourceUrl, {
      budget,
      request:
        mockResponse(`<head><meta name="description" content="Festival on 10 June 2027"></head><body><main>Loading</main>
        <a href="/details">Details</a>
        <script type="application/ld+json">{"@type":"MusicEvent","startDate":"2027-06-10","url":"https://festival.example/tickets"}</script>
        <script src="/app.js"></script></body>`),
      firecrawlRequest,
      firecrawlKey: "test-key",
    });
    expect(result).toMatchObject({
      method: "firecrawl",
      status: "ok",
    });
    expect(result.markdown).toContain("Festival programme");
    expect(result.markdown).toContain("## Direct HTTP response");
    const direct = result.markdown.split("## Direct HTTP response")[1];
    expect(direct).toContain('description: "Festival on 10 June 2027"');
    expect(result.markdown.split("## Direct HTTP response")[0]).not.toContain(
      "description:",
    );
    expect(result.markdown).toContain("startDate: 2027-06-10");
    expect(result.markdown).toContain(
      "[Tickets](https://festival.example/tickets)",
    );
    expect(result.markdown).toContain(
      "[Programme](https://festival.example/programme)",
    );
    expect(result.markdown).toContain(
      "[Details](https://festival.example/details)",
    );
    expect(budget.snapshot().pages).toBe(2);
  });

  it("keeps complete rendered and direct text above the former extraction bound", async () => {
    const result = await readPage(sourceUrl, {
      budget: createResearchBudget(),
      request: mockResponse(`<main>Loading</main>
        <script type="application/ld+json">${JSON.stringify({
          "@type": "MusicEvent",
          description: "Extra detail ".repeat(2_000) + "DirectTail",
        })}</script><script src="/app.js"></script>`),
      firecrawlRequest: mockResponse(
        `<main>${"Festival programme ".repeat(2_000)}RenderedTail</main>`,
      ),
      firecrawlKey: "test-key",
    });
    expect(result).toMatchObject({
      method: "firecrawl",
      status: "ok",
    });
    expect(result.markdown.length).toBeGreaterThan(20_000);
    expect(result.markdown).toContain("DirectTail");
    expect(result.markdown).toContain("RenderedTail");
    expect(result.markdown.indexOf("Festival programme")).toBeLessThan(
      result.markdown.indexOf("## Direct HTTP response"),
    );
    expect(result.reasonCode).toBeUndefined();
    expect(result.markdown).toContain("## Direct HTTP response");
  });

  it("keeps direct content when a successful render contains a short placeholder", async () => {
    const firecrawlRequest = mockResponse(
      `<main>${"Loading festival details ".repeat(5)}</main>`,
    );
    const result = await readPage(sourceUrl, {
      budget: createResearchBudget(),
      request: mockResponse(
        '<main>Festival dates and tickets</main><script src="/analytics.js"></script>',
      ),
      firecrawlRequest,
      firecrawlKey: "test-key",
    });
    expect(firecrawlRequest).toHaveBeenCalledOnce();
    expect(result).toMatchObject({
      method: "firecrawl",
      status: "ok",
    });
    expect(result.markdown).toContain("Festival dates and tickets");
    expect(result.markdown).toContain("Loading festival details");
    expect(result.reasonCode).toBeUndefined();
  });

  it("keeps the direct page after the deadline", async () => {
    vi.stubEnv("LIGHTPANDA_URL", "ws://lightpanda:9222/");
    let now = 0;
    const durationMs = 1_500;
    const budget = createResearchBudget({ durationMs }, () => now);
    const directResponse = mockResponse(
      '<main>Loading</main><script src="/app.js"></script>',
    );
    const lightpandaRequest = mockResponse("<p>Lightpanda</p>");
    const firecrawlRequest = mockResponse("<p>Firecrawl</p>");
    const result = await readPage(sourceUrl, {
      budget,
      request: async () => {
        now = durationMs;
        return directResponse();
      },
      lightpandaRequest,
      firecrawlRequest,
      firecrawlKey: "test-key",
    });
    expect(lightpandaRequest).not.toHaveBeenCalled();
    expect(firecrawlRequest).not.toHaveBeenCalled();
    expect(budget.snapshot().pages).toBe(1);
    expect(result).toMatchObject({ method: "http", status: "ok" });
  });

  it("keeps direct content and logs a safe code when rendering fails", async () => {
    const firecrawlRequest = vi
      .fn()
      .mockRejectedValue(new FirecrawlError("firecrawl_http_402"));
    const log = {
      debug: vi.fn(),
      info: vi.fn(),
      warn: vi.fn(),
      error: vi.fn(),
      child: vi.fn(),
    };
    const result = await readPage(sourceUrl, {
      budget: createResearchBudget(),
      request: mockResponse(
        '<main>Loading</main><script src="/app.js"></script>',
      ),
      firecrawlRequest,
      firecrawlKey: "test-key",
      log,
    });
    expect(firecrawlRequest).toHaveBeenCalledOnce();
    expect(log.warn).toHaveBeenCalledWith(
      "JavaScript source Firecrawl fallback failed",
      expect.objectContaining({ errorCode: "firecrawl_http_402" }),
    );
    expect(result).toMatchObject({
      method: "http",
      status: "ok",
      reasonCode: "javascript_required",
    });
    expect(result.markdown).toContain("Loading");
  });

  it("keeps direct content when Firecrawl reports a blocked source page", async () => {
    const blockedBody = `<main>${"Access denied ".repeat(20)}</main>`;
    const firecrawlRequest = mockResponse(blockedBody);
    firecrawlRequest.mockResolvedValueOnce({
      finalUrl: sourceUrl,
      status: 403,
      contentType: "text/html",
      body: Buffer.from(blockedBody),
    });
    const result = await readPage(sourceUrl, {
      budget: createResearchBudget(),
      request: mockResponse(
        '<main>Loading</main><a href="/details">Details</a><script src="/app.js"></script>',
      ),
      firecrawlRequest,
      firecrawlKey: "test-key",
    });
    expect(firecrawlRequest).toHaveBeenCalledOnce();
    expect(result).toMatchObject({
      method: "http",
      status: "ok",
      reasonCode: "javascript_required",
    });
    expect(result.markdown).toContain("Loading");
    expect(result.markdown).not.toContain("Access denied");
  });

  it("ignores long navigation when assessing a JavaScript page", async () => {
    const result = await readPage(sourceUrl, {
      budget: createResearchBudget(),
      request: mockResponse(
        `<html><body><header><nav>${"Festival navigation ".repeat(30)}</nav></header><main id="root"></main><script src="/app.js"></script></body></html>`,
      ),
    });
    expect(result).toMatchObject({
      method: "http",
      status: "ok",

      reasonCode: "javascript_required",
    });
  });

  it("returns ok for an empty supported response", async () => {
    const result = await readPage(sourceUrl, {
      budget: createResearchBudget(),
      request: mockResponse("", "text/plain"),
    });
    expect(result).toMatchObject({
      finalUrl: sourceUrl,
      status: "ok",
      markdown: "",
    });
  });

  it("rejects oversized and unsupported responses", async () => {
    const oversized = await readPage(sourceUrl, {
      budget: createResearchBudget({ pageBytes: 2 }),
      request: mockResponse("too large"),
    });
    expect(oversized.reasonCode).toBe("oversized_response");
    const pdf = await readPage(sourceUrl, {
      budget: createResearchBudget(),
      request: mockResponse("%PDF", "application/pdf"),
    });
    expect(pdf.status).toBe("unsupported");
  });

  it("returns a safe reasonCode without exposing a URL in a network error", async () => {
    const result = await readPage(sourceUrl, {
      budget: createResearchBudget(),
      request: vi
        .fn()
        .mockRejectedValue(
          new Error("failure at https://secret.example/?token=private"),
        ),
    });
    expect(result.reasonCode).toBe("request_failed");
  });
});

describe("public source addresses", () => {
  it("rejects private, loopback, mapped and reserved addresses", () => {
    for (const address of [
      "127.0.0.1",
      "10.0.0.1",
      "172.16.1.1",
      "192.168.1.1",
      "169.254.169.254",
      "::1",
      "0:0:0:0:0:0:0:1",
      "fc00::1",
      "::ffff:7f00:1",
      "0:0:0:0:0:ffff:7f00:1",
      "2001:db8::1",
    ]) {
      expect(isPublicAddress(address), address).toBe(false);
    }
    expect(isPublicAddress("8.8.8.8")).toBe(true);
    expect(isPublicAddress("2606:4700:4700::1111")).toBe(true);
  });

  it("rejects a private source address", async () => {
    await expect(
      assertPublicUrl("https://source.example/", async () => [
        { address: "10.0.0.2", family: 4 },
      ]),
    ).rejects.toBeInstanceOf(UnsafeSourceError);
  });
});
