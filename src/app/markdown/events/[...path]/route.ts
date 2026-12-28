import { detailMarkdown } from "@/site/server/detail-markdown";
import { requestDetail, requestNow } from "@/site/server/public-request";

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ path: string[] }> },
) {
  const { path } = await params;
  const { event, edition, origin } = await requestDetail(
    `/events/${path.map(encodeURIComponent).join("/")}`,
    "markdown",
  );
  return new Response(detailMarkdown(event, edition, origin, requestNow()), {
    headers: {
      "Content-Type": "text/markdown; charset=utf-8",
      "Cache-Control": "private, no-store",
      Vary: "Accept",
    },
  });
}
