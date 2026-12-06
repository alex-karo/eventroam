export type ReadPageStatus = "ok" | "unsupported" | "failed";

export interface ReadPageResult {
  attemptedUrl: string;
  finalUrl: string;
  retrievedAt: string;
  method: "http" | "lightpanda" | "firecrawl" | "social_stub";
  status: ReadPageStatus;
  reasonCode?: string;
  /** Host-only retrieval diagnostic, excluded from model tool output. */
  httpStatus?: number;
  /** Ordered Markdown extracted from the fetched page. */
  markdown: string;
}

/** Inspectable retrieval metadata; page text stays in the source session. */
export type SourceReadMetadata = Omit<ReadPageResult, "markdown">;
