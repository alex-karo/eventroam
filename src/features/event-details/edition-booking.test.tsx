import { load } from "cheerio";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, test } from "vitest";
import { publicEvent } from "@/catalog/read/public-catalog";
import { testDatabase } from "@/test/database";
import { testFixtures } from "@/test/fixtures";
import { EditionBooking } from "./edition-booking";

test("An inactive edition keeps a shared site and ticket URL in organizer links", () => {
  const client = testDatabase().client;
  const fixture = testFixtures(client).publishedEvent({
    editions: [{ startsOn: "2025-01-01", endsOn: "2025-01-01" }],
  });
  const [edition] = publicEvent(client, fixture.event.id)!.editions;
  const url = "https://example.org/shared";
  const html = renderToStaticMarkup(
    <EditionBooking
      scope="festivals"
      edition={{
        ...edition,
        links: [
          { kind: "official_site", url, label: null },
          { kind: "ticketing", url, label: null },
        ],
      }}
      past
      current={false}
      offer={null}
    />,
  );

  const $ = load(html);
  const links = $(".edition-booking a");
  expect($("aside[aria-label='Tickets']")).toHaveLength(0);
  expect(links).toHaveLength(1);
  expect(links.attr("href")).toBe(url);
  expect(links.text()).toBe("Website");
  expect($("nav[aria-label='Organizer links'] a")).toHaveLength(1);
});
