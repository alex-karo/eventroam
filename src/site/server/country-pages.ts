import "server-only";
import { cache } from "react";
import { notFound } from "next/navigation";
import { openReadDatabase } from "@/db/connection";
import { isAssignedCountryCode } from "@/catalog/domain/country-codes";
import {
  publicCountryCodes,
  publicCountryEditions,
} from "@/catalog/read/public-catalog";
import { countryName, dateRange } from "@/components/catalog/format";
import {
  byCountryPath,
  catalogLabels,
  countryPath,
  editionPath,
} from "@/site/site";
import { requestSite } from "./public-request";

// World regions from https://unstats.un.org/unsd/methodology/m49/overview/.
const regions = {
  Africa:
    "AO BF BI BJ BW CD CF CG CI CM CV DJ DZ EG EH ER ET GA GH GM GN GQ GW IO KE KM LR LS LY MA MG ML MR MU MW MZ NA NE NG RE RW SC SD SH SL SN SO SS ST SZ TD TF TG TN TZ UG YT ZA ZM ZW",
  Americas:
    "AG AI AR AW BB BL BM BO BQ BR BS BV BZ CA CL CO CR CU CW DM DO EC FK GD GF GL GP GS GT GY HN HT JM KN KY LC MF MQ MS MX NI PA PE PM PR PY SR SV SX TC TT US UY VC VE VG VI",
  Antarctica: "AQ",
  Asia: "AE AF AM AZ BD BH BN BT CN CY GE HK ID IL IN IQ IR JO JP KG KH KP KR KW KZ LA LB LK MM MN MO MV MY NP OM PH PK PS QA SA SG SY TH TJ TL TM TR UZ VN YE",
  Europe:
    "AD AL AT AX BA BE BG BY CH CZ DE DK EE ES FI FO FR GB GG GI GR HR HU IE IM IS IT JE LI LT LU LV MC MD ME MK MT NL NO PL PT RO RS RU SE SI SJ SK SM UA VA",
  Oceania:
    "AS AU CC CK CX FJ FM GU HM KI MH MP NC NF NR NU NZ PF PG PN PW SB TK TO TV UM VU WF WS",
};
const regionByCountry = new Map(
  Object.entries(regions).flatMap(([region, codes]) =>
    codes.split(" ").map((code) => [code, region] as const),
  ),
);

function countryGroups(codes: string[]) {
  const groups = Map.groupBy(
    codes,
    (code) => regionByCountry.get(code) ?? "Other regions",
  );
  return [...Object.keys(regions), "Other regions"].flatMap((region) => {
    const regionCodes = groups.get(region);
    return regionCodes
      ? [
          {
            region,
            countries: regionCodes
              .map((code) => ({
                name: countryName(code),
                path: countryPath(code),
              }))
              .sort((a, b) => a.name.localeCompare(b.name, "en")),
          },
        ]
      : [];
  });
}

export const requestCountryPage = cache(async (country?: string) => {
  const { site, origins } = await requestSite();
  if (site === "apex") {
    notFound();
  }
  const code = country?.toUpperCase() ?? "";
  if (
    country !== undefined &&
    (!/^[a-z]{2}$/.test(country) || !isAssignedCountryCode(code))
  ) {
    notFound();
  }
  const origin = origins[site];
  const catalog = catalogLabels[site].title;
  const { client } = openReadDatabase();
  try {
    if (!code) {
      return {
        kind: "index" as const,
        site,
        apexHref: origins.apex,
        origin,
        path: byCountryPath,
        heading: `${catalog} by country`,
        description: `Browse published ${catalog.toLowerCase()} by country. Find countries by world region and open the list of editions for each country.`,
        groups: countryGroups(publicCountryCodes(client, site)),
      };
    }
    const editions = publicCountryEditions(client, site, code);
    if (!editions.length) {
      notFound();
    }
    const name = countryName(code);
    const lastFacet = site === "festivals" ? "genre" : "technology";
    return {
      kind: "country" as const,
      site,
      apexHref: origins.apex,
      origin,
      path: countryPath(code),
      heading: `${catalog} in ${name}`,
      description: `Find published ${catalog.toLowerCase()} in ${name}. See edition dates, cities, topics, and ${site === "festivals" ? "music genres" : "technologies"}.`,
      columns: [
        "Edition",
        "Dates",
        "City",
        "Topics",
        site === "festivals" ? "Genres" : "Technologies",
      ],
      rows: editions.map((edition) => {
        const dates = dateRange(edition.startsOn, edition.endsOn);
        const dateLabel = [
          edition.status === "postponed" ? "Postponed. Previous dates" : null,
          edition.status === "cancelled" ? "Cancelled" : null,
          edition.dateState === "provisional" ? "Tentative" : null,
        ]
          .filter(Boolean)
          .join(" · ");
        return {
          path: editionPath(edition.eventSlug, edition.key),
          name: edition.name ?? `${edition.eventName} ${edition.year}`,
          dates,
          dateLabel,
          city: edition.locality ?? "",
          topics: edition.terms
            .filter(({ facet }) => facet === "topic")
            .map(({ name }) => name)
            .join(", "),
          otherTerms: edition.terms
            .filter(({ facet }) => facet === lastFacet)
            .map(({ name }) => name)
            .join(", "),
        };
      }),
    };
  } finally {
    client.close();
  }
});
