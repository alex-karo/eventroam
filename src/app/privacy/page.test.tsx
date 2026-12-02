import { load } from "cheerio";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, expect, test, vi } from "vitest";
import { siteOrigins } from "@/site/site";
import PrivacyPage from "./page";

vi.mock("@/site/server/public-request", () => ({
  requestSite: async () => ({ site: "apex", origins: siteOrigins() }),
}));

afterEach(() => vi.unstubAllEnvs());

test.each([undefined, "", "https://it.eventroam.org"])(
  "privacy lists IT controls only when the IT origin is configured (%s)",
  async (itOrigin) => {
    vi.stubEnv("PUBLIC_APEX_ORIGIN", "https://eventroam.org");
    vi.stubEnv("PUBLIC_FESTIVALS_ORIGIN", "https://festivals.eventroam.org");
    vi.stubEnv("PUBLIC_IT_ORIGIN", itOrigin);
    const page = load(renderToStaticMarkup(await PrivacyPage()));
    const controls = page("a[href$='/privacy?analytics=off']")
      .map((_, link) => page(link).attr("href"))
      .get();
    expect(controls).toEqual([
      "/privacy?analytics=off",
      "https://eventroam.org/privacy?analytics=off",
      "https://festivals.eventroam.org/privacy?analytics=off",
      ...(itOrigin ? [`${itOrigin}/privacy?analytics=off`] : []),
    ]);
  },
);
