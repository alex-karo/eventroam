import "server-only";
import { headers } from "next/headers";
import { after, userAgent } from "next/server";
import type { PostHog } from "posthog-node";
import type { HomeScope } from "@/catalog/domain/vocabulary";

let client: PostHog | undefined;

export async function capturePageRequest(
  catalog: HomeScope,
  eventId: string,
  editionId?: string,
) {
  const key = process.env.NEXT_PUBLIC_POSTHOG_KEY?.trim();
  const host = process.env.POSTHOG_HOST?.trim();
  if (!key || !host || !URL.canParse(host)) {
    return;
  }

  const request = await headers();
  const isPrefetch = ["purpose", "sec-purpose"].some((header) =>
    /prefetch/i.test(request.get(header) ?? ""),
  );
  if (isPrefetch || userAgent({ headers: request }).isBot) {
    return;
  }

  after(async () => {
    try {
      const { PostHog } = await import("posthog-node");
      client ??= new PostHog(key, {
        host,
        disableGeoip: true,
        requestTimeout: 1000,
        fetchRetryCount: 0,
      });
      await client.captureImmediate({
        distinctId: "eventroam-server",
        event: editionId ? "edition_page_requested" : "event_page_requested",
        options: { process_person_profile: false },
        properties: { catalog, event_id: eventId, edition_id: editionId },
      });
    } catch {
      // Delivery is optional. Do not retry a page request.
    }
  });
}
