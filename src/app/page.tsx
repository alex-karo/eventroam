import type { Metadata } from "next";
import { headers } from "next/headers";
import { pageMetadata } from "@/site/server/metadata";
import { requestSite } from "@/site/server/public-request";
import { catalogLabels } from "@/site/site";
import { isAssignedCountryCode } from "@/catalog/domain/country-codes";
import {
  discoveryCatalog,
  discoveryVocabulary,
} from "@/catalog/read/discovery";
import {
  emptyFilters,
  parseFilters,
  serializeFilters,
} from "@/features/discovery/model/discovery";
import { openReadDatabase } from "@/db/connection";
import { Discovery } from "@/features/discovery/discovery";
import { ProjectPresentation } from "@/features/project-presentation/project-presentation";

type Props = {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};
function paramsFromRecord(
  record: Record<string, string | string[] | undefined>,
) {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(record)) {
    if (value === undefined) {
      continue;
    }
    const items = Array.isArray(value) ? value : [value];
    for (const item of items) {
      params.append(key, item);
    }
  }
  return params;
}
export async function generateMetadata({
  searchParams,
}: Props): Promise<Metadata> {
  const { site, origins } = await requestSite();
  if (site === "apex") {
    return pageMetadata(
      "Structured data and custom agent pipelines | Eventroam",
      "Get structured data for your product or build an agent pipeline to extract, check, and deliver updates from your sources.",
      `${origins.apex}/`,
    );
  }
  const it = site === "it";
  const image = it ? "eventroam" : "festivals";
  const params = paramsFromRecord(await searchParams);
  const { client } = openReadDatabase();
  let vocabulary;
  try {
    vocabulary = discoveryVocabulary(client, site);
  } finally {
    client.close();
  }
  try {
    const normalized = serializeFilters(
      parseFilters(params, vocabulary),
    ).toString();
    const query = normalized ? `?${normalized}` : "";
    return pageMetadata(
      `${catalogLabels[site].title} | Eventroam`,
      it
        ? "Find IT conferences by date, topic, and technology. Explore venues on the map and check dates and tickets."
        : "Find festivals by date, topic, music genre, format, duration, and estimated size. Explore the map and list, with links to published editions.",
      `${origins[site]}/${query}`,
      { index: !normalized, image },
    );
  } catch {
    return pageMetadata(
      `Invalid ${catalogLabels[site].item} filters | Eventroam`,
      it
        ? "Check or clear the conference filters."
        : "Check the festival filters or clear them to return to festival discovery.",
      `${origins[site]}/`,
      { index: false, image },
    );
  }
}
export default async function HomePage({ searchParams }: Readonly<Props>) {
  const { site, origins } = await requestSite();
  if (site === "apex") {
    return (
      <ProjectPresentation
        festivalsHref={origins.festivals}
        itHref={origins.it}
      />
    );
  }
  const { client } = openReadDatabase();
  let catalog;
  try {
    catalog = discoveryCatalog(client, site);
  } finally {
    client.close();
  }
  const raw = paramsFromRecord(await searchParams);
  let initial = emptyFilters();
  let error: string | null = null;
  try {
    initial = parseFilters(raw, catalog);
  } catch (caught) {
    error = caught instanceof Error ? caught.message : "Invalid filters.";
  }
  const country = (await headers()).get("cf-ipcountry");
  return (
    <main className="discovery-page">
      <Discovery
        apexHref={origins.apex}
        catalogHref={origins[site]}
        scope={site}
        initialCatalog={catalog}
        initialFilters={initial}
        initialError={error}
        initialNow={new Date().toISOString()}
        initialView={raw.get("view") === "list" ? "list" : "map"}
        initialCountry={
          country && isAssignedCountryCode(country) ? country : null
        }
      />
    </main>
  );
}
