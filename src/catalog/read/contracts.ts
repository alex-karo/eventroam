import type { AttendanceMode, HomeScope } from "@/catalog/domain/vocabulary";

export type PublicEdition = {
  id: string;
  eventId: string;
  attendanceMode?: AttendanceMode | null;
  languages?: string[];
  key: string;
  eventSlug: string;
  eventName: string;
  shortDescription: string | null;
  name: string | null;
  year: number;
  startsOn: string;
  endsOn: string;
  dateState: "confirmed" | "provisional";
  status: "announced" | "scheduled" | "postponed" | "cancelled";
  soldOut: boolean;
  ticketCategories: {
    label: string;
    amount?: number;
    currency?: string;
    terms?: string;
    availability?: "unknown" | "available" | "sold_out" | "closed";
  }[];
  venueName: string | null;
  venueAddress: string | null;
  locality: string | null;
  administrativeArea: string | null;
  countryCode: string;
  latitude: number | null;
  longitude: number | null;
  coordinatePrecision: string;
  timeZone: string | null;
  sizeEstimate: number | null;
  priceKind: string | null;
  priceCurrency: string | null;
  priceMinMinor: number | null;
  priceMaxMinor: number | null;
  priceCoverage: string | null;
  priceQualification: string | null;
  terms: { facet: string; name: string }[];
  links: { kind: string; url: string; label: string | null }[];
};
export type PublicEvent = {
  homeScope: HomeScope;
  id: string;
  slug: string;
  name: string;
  description: string | null;
  shortDescription: string | null;
  editions: PublicEdition[];
};

export type DiscoveryTerm = {
  slug: string;
  name: string;
  parentSlug?: string | null;
  aliases?: string[];
};
export type DiscoveryFacets<T> = {
  genres?: T[];
  technologies?: T[];
  topics: T[];
  formats?: T[];
};
export type DiscoveryVocabulary = DiscoveryFacets<DiscoveryTerm>;
export type DiscoverySummary = DiscoveryFacets<string> & {
  id: string;
  eventSlug: string;
  eventName: string;
  aliases: string[];
  name: string | null;
  year: number;
  key: string;
  startsOn: string;
  endsOn: string;
  dateState: "confirmed" | "provisional";
  status: "announced" | "scheduled";
  countryCode: string;
  locality: string | null;
  administrativeArea: string | null;
  venueName: string | null;
  latitude: number | null;
  longitude: number | null;
  coordinatePrecision: string;
  timeZone: string | null;
  sizeEstimate: number | null;
};
export type DiscoveryCatalog = DiscoveryVocabulary & {
  summaries: DiscoverySummary[];
};

export type SimilarFestival = {
  edition: Omit<DiscoverySummary, keyof DiscoveryVocabulary> & {
    genres: string[];
  };
  sharedGenreName: string;
};
