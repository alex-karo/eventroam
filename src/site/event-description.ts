import { catalogLabels } from "./site";
import type { PublicEvent } from "@/catalog/read/contracts";

export function eventDescription(
  event: Pick<
    PublicEvent,
    "homeScope" | "name" | "description" | "shortDescription"
  >,
): string {
  return (
    event.description?.trim() ||
    event.shortDescription?.trim() ||
    `${event.name} is a ${catalogLabels[event.homeScope].item} listed in the Eventroam catalog.`
  );
}

export function eventPreviewDescription(
  event: Pick<PublicEvent, "description" | "shortDescription">,
): string | null {
  return event.shortDescription?.trim() || event.description?.trim() || null;
}
