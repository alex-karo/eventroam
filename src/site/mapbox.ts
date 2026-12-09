import type { RequestTransformFunction } from "mapbox-gl/esm";

export const mapboxRequest: RequestTransformFunction = (url) => {
  // Mapbox needs the site origin to check URL-restricted tokens.
  if (url.startsWith("https://api.mapbox.com/")) {
    return { url, referrerPolicy: "strict-origin" };
  }
  return { url };
};
