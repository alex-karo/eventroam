import type { Metadata } from "next";
import { editionMetadata } from "@/site/server/metadata";
import { capturePageRequest } from "@/site/server/page-analytics";
import {
  editionStructuredData,
  serializeStructuredData,
} from "@/site/server/structured-data";
import { requestDetail, requestNow } from "@/site/server/public-request";
import { editionPath } from "@/site/site";
import { EditionDetailsPage } from "@/features/event-details/edition-page";

type Props = Readonly<{
  params: Promise<{ slug: string; key: string }>;
}>;

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { slug, key } = await params;
  const { event, edition, origin } = await requestDetail(
    editionPath(slug, key),
  );
  return edition ? editionMetadata(event, edition, origin, requestNow()) : {};
}

export default async function EditionPage({ params }: Props) {
  const { slug, key } = await params;
  const { event, edition, origin } = await requestDetail(
    editionPath(slug, key),
  );
  if (!edition) {
    return null;
  }
  const structuredData = editionStructuredData(event, edition, origin);
  await capturePageRequest(event.homeScope, event.id, edition.id);
  return (
    <>
      {structuredData && (
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{
            __html: serializeStructuredData(structuredData),
          }}
        />
      )}
      <EditionDetailsPage event={event} edition={edition} now={requestNow()} />
    </>
  );
}
