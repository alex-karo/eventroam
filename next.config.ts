import type { NextConfig } from "next";

const detailRoute = "/events/:slug/:key?";
const countryRoute = "/by-country/:country?";
const nextConfig: NextConfig = {
  agentRules: false,
  experimental: { agentUpgrade: false },
  output: "standalone",
  async rewrites() {
    return {
      beforeFiles: [
        "/events/:slug",
        "/events/:slug/:key",
        "/by-country",
        "/by-country/:country",
      ].map((source) => ({
        source,
        has: [
          { type: "header", key: "accept" as const, value: "text/markdown" },
        ],
        destination: `/markdown${source}`,
      })),
    };
  },
  async headers() {
    return [
      ...[detailRoute, countryRoute].map((source) => ({
        source,
        headers: [
          { key: "Vary", value: "Accept" },
          { key: "Cache-Control", value: "private, no-store" },
        ],
      })),
      {
        source: "/stats",
        headers: [
          { key: "Cache-Control", value: "private, no-store" },
          { key: "X-Robots-Tag", value: "noindex, nofollow" },
        ],
      },
    ];
  },
};

export default nextConfig;
