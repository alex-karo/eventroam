import type { MetadataRoute } from "next";
import {
  publicCountryCodes,
  publicUrlRecords,
} from "@/catalog/read/public-catalog";
import { openReadDatabase } from "@/db/connection";
import {
  byCountryPath,
  countryPath,
  editionPath,
  eventPath,
} from "@/site/site";
import { requestSite } from "@/site/server/public-request";

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const { site, origins } = await requestSite();
  const origin = origins[site];
  if (site === "apex") {
    return [
      { url: `${origin}/` },
      { url: `${origin}/data` },
      { url: `${origin}/custom-systems` },
      { url: `${origin}/api-mcp` },
      { url: `${origin}/privacy` },
    ];
  }
  const { client } = openReadDatabase();
  try {
    const paths = new Set(
      publicUrlRecords(client, site).flatMap(({ eventSlug, editionKey }) => [
        eventPath(eventSlug),
        editionPath(eventSlug, editionKey),
      ]),
    );
    return [
      { url: `${origin}/` },
      { url: `${origin}/privacy` },
      { url: `${origin}${byCountryPath}` },
      ...publicCountryCodes(client, site).map((code) => ({
        url: origin + countryPath(code),
      })),
      ...Array.from(paths, (path) => ({ url: `${origin}${path}` })),
    ];
  } finally {
    client.close();
  }
}
