import Link from "next/link";
import { SiteHeader } from "@/components/site/site-header";
import { requestCountryPage } from "@/site/server/country-pages";
import { catalogMarkdownMetadata } from "@/site/server/metadata";
import { byCountryPath } from "@/site/site";
import styles from "./country-page.module.css";

type Props = Readonly<{ params: Promise<{ country?: string[] }> }>;

export async function generateMetadata({ params }: Props) {
  const { country } = await params;
  const page = await requestCountryPage(country?.join("/"));
  return catalogMarkdownMetadata(
    `${page.heading} | Eventroam`,
    page.description,
    page.origin,
    page.path,
    page.site,
  );
}

export default async function ByCountryPage({ params }: Props) {
  const { country } = await params;
  const page = await requestCountryPage(country?.join("/"));
  return (
    <>
      <SiteHeader scope={page.site} apexHref={page.apexHref} />
      <main className={styles.main}>
        {page.kind === "country" && (
          <Link href={byCountryPath}>Browse by country</Link>
        )}
        <h1 id="country-heading">{page.heading}</h1>
        {page.kind === "index" && (
          <div className={styles.regions}>
            {!page.groups.length && <p>No published editions.</p>}
            {page.groups.map(({ region, countries }) => (
              <section key={region} className={styles.region}>
                <h2>{region}</h2>
                <ul>
                  {countries.map(({ name, path }) => (
                    <li key={path}>
                      <Link href={path} prefetch={false}>
                        {name}
                      </Link>
                    </li>
                  ))}
                </ul>
              </section>
            ))}
          </div>
        )}
        {page.kind === "country" && (
          <>
            <p className={styles.tableHint}>
              Scroll sideways to see all columns.
            </p>
            <div
              className={styles.table}
              role="region"
              aria-labelledby="country-heading"
              tabIndex={0}
            >
              <table>
                <thead>
                  <tr>
                    {page.columns.map((column) => (
                      <th key={column} scope="col">
                        {column}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {page.rows.map((row) => (
                    <tr key={row.path}>
                      <th scope="row">
                        <Link href={row.path} prefetch={false}>
                          {row.name}
                        </Link>
                      </th>
                      <td>
                        {row.dates}
                        {row.dateLabel && (
                          <span className={styles.dateLabel}>
                            {row.dateLabel}
                          </span>
                        )}
                      </td>
                      <td>{row.city}</td>
                      <td>{row.topics}</td>
                      <td>{row.otherTerms}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        )}
      </main>
    </>
  );
}
