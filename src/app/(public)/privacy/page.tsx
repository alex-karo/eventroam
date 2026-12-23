import type { Metadata } from "next";
import Link from "next/link";
import { SiteHeader } from "@/components/site/site-header";
import { pageMetadata } from "@/site/server/metadata";
import { requestSite } from "@/site/server/public-request";

export async function generateMetadata(): Promise<Metadata> {
  const { site, origins } = await requestSite();
  return pageMetadata(
    "Privacy policy | Eventroam",
    "How Eventroam uses website data and how to control analytics.",
    `${origins[site]}/privacy`,
    { image: site === "apex" ? "eventroam" : site },
  );
}

export default async function PrivacyPage() {
  const { site, origins } = await requestSite();
  const itOrigin = process.env.PUBLIC_IT_ORIGIN ? origins.it : null;
  const policy = (
    <main className="catalog privacy-page">
      {site === "apex" && (
        <nav aria-label="Breadcrumb">
          <Link href="/">Back to Eventroam</Link>
        </nav>
      )}
      <h1>Privacy policy</h1>
      <p>Last updated: 10 December 2026</p>
      <p className="privacy-summary">
        We use basic statistics to improve Eventroam. Allow cookies enables
        return-visit analysis and browser error reports. You can also disable
        analytics. We do not create person profiles or record sessions.
      </p>
      <section>
        <h2>Who runs this website</h2>
        <p>
          Aleksandr Ivanov runs Eventroam and decides how website data is used.
          For privacy questions or requests, email{" "}
          <a href="mailto:hello@eventroam.org">hello@eventroam.org</a>.
        </p>
      </section>
      <section>
        <h2>Why we use data</h2>
        <p>
          We use request data to deliver and protect the website. On the
          festival and conference sites, we use the country that Cloudflare
          estimates from your IP address to choose the first map view.
        </p>
        <p>
          We use basic usage statistics to understand which pages and features
          are useful and to improve the catalog. We use a persistent analytics
          identifier only with your consent.
        </p>
        <p>
          If you join the API and MCP waitlist by email, we use your address to
          tell you when access opens. To leave the waitlist, email us at the
          address above.
        </p>
      </section>
      <section>
        <h2 id="feedback">Feedback and event suggestions</h2>
        <p>
          We store your message, any links, the site and any related event in
          our catalog database. You can give us an email address if you want a
          reply. We use this information to review suggestions, check reports
          and improve Eventroam. We do not publish your contact details or send
          form entries to analytics.
        </p>
        <p>
          The operator can review messages with AI tools, including OpenAI
          Codex. Selected content can go to these providers for review. We keep
          submissions and database backups without a fixed deletion date for
          individual messages. You can request deletion at{" "}
          <a href="mailto:hello@eventroam.org">hello@eventroam.org</a>.
        </p>
        <p>
          We temporarily use a network address to limit repeated requests. We do
          not save it in the feedback table.
        </p>
      </section>
      <section>
        <h2>Website analytics</h2>
        <p>
          PostHog counts page views and actions in the catalog. It also measures
          visit duration and page performance. Events include page paths,
          referring sources, campaign details, browser and device data, and
          action counts. We exclude search text and remove query strings and
          fragments from analytics URLs. Cloudflare and our host Hetzner handle
          analytics requests sent through this site to PostHog.
        </p>
        <p>
          Before you choose and with Basic statistics, analytics uses no
          persistent tracking identifier in your browser. PostHog receives your
          IP address and browser data and uses a daily identifier to count
          visitors and link events within a day. This does not make the data
          fully anonymous. Allow cookies enables a random browser ID in cookies
          and local storage, with session data in session storage, to measure
          return visits.
        </p>
        <p>
          Allow cookies also enables browser error reports. A report contains an
          error category and a location in the website code. We exclude the
          original error message and use the same random browser ID as for
          return-visit analysis.
        </p>
      </section>
      <section>
        <h2>Your analytics choice</h2>
        <p>
          <a href="/privacy?analytics=off">Disable analytics</a>,{" "}
          <a href="/privacy?analytics=basic">use basic statistics</a>, or{" "}
          <a href="/privacy?analytics=on">allow cookies</a>. You can change your
          choice at any time. We save it in local storage, separately for{" "}
          <a href={`${origins.apex}/privacy?analytics=off`}>eventroam.org</a>
          {itOrigin ? ", " : " and "}
          <a href={`${origins.festivals}/privacy?analytics=off`}>
            festivals.eventroam.org
          </a>
          {itOrigin && (
            <>
              , and{" "}
              <a href={`${itOrigin}/privacy?analytics=off`}>it.eventroam.org</a>
            </>
          )}
          . Basic statistics removes the stored analytics identity. Disable
          analytics also stops new analytics events. Events collected before the
          change can finish delivery and are not deleted. If browser storage is
          blocked, your choice applies only to the current page. These controls
          affect PostHog analytics; hosting, security, and map requests still
          operate.
        </p>
      </section>
      <section>
        <h2>Website storage and providers</h2>
        <p>
          Discovery uses session storage to restore filters and navigation in
          the current tab. The providers below process data to operate the site.
        </p>
        <div className="privacy-table-scroll">
          <table>
            <caption>Website service providers</caption>
            <thead>
              <tr>
                <th scope="col">Provider</th>
                <th scope="col">Purpose</th>
                <th scope="col">Data processed</th>
              </tr>
            </thead>
            <tbody>
              <tr>
                <th scope="row">
                  <a
                    href="https://posthog.com/privacy"
                    target="_blank"
                    rel="noopener noreferrer"
                  >
                    PostHog
                  </a>
                </th>
                <td>Website analytics, EU project</td>
                <td>
                  Usage events, request data, and browser ID and error reports
                  after Allow cookies
                </td>
              </tr>
              <tr>
                <th scope="row">
                  <a
                    href="https://www.hetzner.com/legal/privacy-policy/"
                    target="_blank"
                    rel="noopener noreferrer"
                  >
                    Hetzner
                  </a>
                </th>
                <td>Website hosting</td>
                <td>Server and network request data</td>
              </tr>
              <tr>
                <th scope="row">
                  <a
                    href="https://www.cloudflare.com/privacypolicy/"
                    target="_blank"
                    rel="noopener noreferrer"
                  >
                    Cloudflare
                  </a>
                </th>
                <td>Content delivery, protection, and country detection</td>
                <td>IP address, web request data, and estimated country</td>
              </tr>
              <tr>
                <th scope="row">
                  <a
                    href="https://www.mapbox.com/legal/privacy"
                    target="_blank"
                    rel="noopener noreferrer"
                  >
                    Mapbox
                  </a>
                </th>
                <td>Maps, when available</td>
                <td>IP address, browser details, and map requests</td>
              </tr>
            </tbody>
          </table>
        </div>
      </section>
      <section>
        <h2>Storage and your rights</h2>
        <p>
          Analytics events are available for analysis for up to one year in
          PostHog. This is not a guaranteed deletion period. Server logs support
          operation and security and currently have no fixed deletion period.
        </p>
        <p>
          You can request access, correction, deletion, or limits on the use of
          your personal data at{" "}
          <a href="mailto:hello@eventroam.org">hello@eventroam.org</a>. Where
          applicable, you can object to processing based on legitimate interests
          and complain to your data protection authority. We may be unable to
          link cookieless events to you.
        </p>
      </section>
    </main>
  );
  return (
    <>
      {site !== "apex" && <SiteHeader scope={site} apexHref={origins.apex} />}
      {policy}
    </>
  );
}
