import type { Metadata } from "next";
import { eventMetadata } from "@/site/server/metadata";
import { capturePageRequest } from "@/site/server/page-analytics";
import {
  requestDetail,
  requestSimilarFestivals,
} from "@/site/server/public-request";
import { eventPath } from "@/site/site";
import { EventDetailsPage } from "@/features/event-details/event-page";
type Props = Readonly<{
  params: Promise<{ slug: string }>;
}>;

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { slug } = await params;
  const { event, origin } = await requestDetail(eventPath(slug));
  return eventMetadata(event, origin);
}

export default async function EventPage({ params }: Props) {
  const { slug } = await params;
  const { event } = await requestDetail(eventPath(slug));
  await capturePageRequest(event.homeScope, event.id);
  return (
    <EventDetailsPage
      event={event}
      alternatives={
        event.homeScope === "festivals" ? requestSimilarFestivals(event) : []
      }
    />
  );
}
