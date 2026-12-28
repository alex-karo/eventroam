import { detailMarkdown } from "@/site/server/detail-markdown";
import { markdownResponse } from "@/site/server/markdown";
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
  return markdownResponse(detailMarkdown(event, edition, origin, requestNow()));
}
