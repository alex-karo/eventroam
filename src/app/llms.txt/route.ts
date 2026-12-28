import { requestSite } from "@/site/server/public-request";
import { byCountryPath, catalogLabels } from "@/site/site";

export async function GET() {
  const { site, origins } = await requestSite();
  const catalog = site === "it" ? "IT conferences" : "festivals";
  const guide =
    site === "apex"
      ? `# Eventroam

> Eventroam maintains catalogs of festivals and IT conferences.

## Catalogs

- [Festivals](${origins.festivals}/)
- [IT conferences](${origins.it}/)

## Project

- [About Eventroam](${origins.apex}/)
- [Data services](${origins.apex}/data)
- [API and MCP plans](${origins.apex}/api-mcp)
`
      : `# Eventroam ${catalogLabels[site].title}

> A worldwide catalog of ${catalog}.

An Event is a festival or conference. An Edition is one occurrence of that Event.
Use the Edition page for dates and location. Check its status before planning a visit.
Tentative dates are unconfirmed. A postponed Edition can show its previous dates.
Past dates do not predict the dates of future Editions.

Send \`Accept: text/markdown\` to an Event, Edition, or country page URL for Markdown.
The HTML page also links to a direct Markdown URL.

## Catalog

- [Browse ${catalog}](${origins[site]}/)
- [Browse by country](${origins[site]}${byCountryPath})
- [Sitemap of published pages](${origins[site]}/sitemap.xml)
- [About Eventroam](${origins.apex}/)
`;

  return new Response(guide, {
    headers: { "Content-Type": "text/plain; charset=utf-8" },
  });
}
