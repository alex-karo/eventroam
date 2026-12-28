import type { HomeScope } from "@/catalog/domain/vocabulary";
import { z } from "zod";

const origin = z.url().transform((s) => new URL(s).origin);
export function siteOrigins(
  values: Record<string, string | undefined> = process.env,
) {
  return {
    apex: origin.parse(values.PUBLIC_APEX_ORIGIN ?? "http://localhost:3000"),
    festivals: origin.parse(
      values.PUBLIC_FESTIVALS_ORIGIN ?? "http://festivals.localhost:3000",
    ),
    it: origin.parse(values.PUBLIC_IT_ORIGIN || "http://it.localhost:3000"),
  };
}
export type Site = keyof ReturnType<typeof siteOrigins>;
export function siteForHost(
  host: string | null,
  origins = siteOrigins(),
): Site | null {
  if (!host) {
    return null;
  }
  const normalized = host.toLowerCase();
  const sites = Object.keys(origins) as Site[];
  return (
    sites.find((site) => new URL(origins[site]).host === normalized) ?? null
  );
}
export const eventPath = (slug: string) => `/events/${slug}`;
export const editionPath = (slug: string, key: string) =>
  `${eventPath(slug)}/${key}`;
export const byCountryPath = "/by-country";
export const countryPath = (code: string) =>
  `${byCountryPath}/${code.toLowerCase()}`;
export const markdownPath = (path: string) => `/markdown${path}`;

export const catalogLabels = {
  it: {
    title: "IT conferences",
    item: "conference",
  },
  festivals: {
    title: "Festivals",
    item: "festival",
  },
} as const satisfies Record<HomeScope, { title: string; item: string }>;
