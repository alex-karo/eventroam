import type { Metadata } from "next";
import { ApiAccessPage } from "@/features/project-presentation/project-presentation";
import { pageMetadata } from "@/site/server/metadata";
import { requestApexSite } from "@/site/server/public-request";

export async function generateMetadata(): Promise<Metadata> {
  const { origins } = await requestApexSite();
  return pageMetadata(
    "API and MCP | Eventroam",
    "Join the waitlist for API and MCP access to Eventroam's festival and IT conference catalogs.",
    `${origins.apex}/api-mcp`,
  );
}

export default async function ApiMcpPage() {
  await requestApexSite();
  return <ApiAccessPage />;
}
