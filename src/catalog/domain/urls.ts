/** Canonical identity for catalog links; path and query remain significant. */
export function normalizeCatalogUrl(value: string): string {
  const parsed = new URL(value);
  parsed.hash = "";
  parsed.hostname = parsed.hostname.toLowerCase();
  if (
    (parsed.protocol === "https:" && parsed.port === "443") ||
    (parsed.protocol === "http:" && parsed.port === "80")
  ) {
    parsed.port = "";
  }
  return parsed.toString();
}

type CatalogLink<Kind extends string = string> = {
  kind: Kind;
  url: string;
  label?: string | null;
  official: boolean;
};

export function normalizeCatalogLinks<Kind extends string>(
  links: readonly CatalogLink<Kind>[],
) {
  return links
    .map(({ kind, url, label, official }) => ({
      kind,
      url: normalizeCatalogUrl(url),
      label: label ?? null,
      official,
    }))
    .sort((a, b) => `${a.kind}:${a.url}`.localeCompare(`${b.kind}:${b.url}`));
}

type NormalizedLinks = ReturnType<typeof normalizeCatalogLinks>;

export function sameNormalizedCatalogLinks(
  left: NormalizedLinks,
  right: NormalizedLinks,
): boolean {
  return JSON.stringify(left) === JSON.stringify(right);
}
