import type { MetadataRoute } from "next";
import { headers } from "next/headers";
import { statisticsHost } from "@/statistics/filters";
import { requestSite } from "@/site/server/public-request";

export default async function robots(): Promise<MetadataRoute.Robots> {
  if ((await headers()).get("host") === statisticsHost) {
    return { rules: { userAgent: "*", disallow: "/" } };
  }
  const { site, origins } = await requestSite();
  return {
    rules: { userAgent: "*", allow: "/" },
    sitemap: `${origins[site]}/sitemap.xml`,
  };
}
