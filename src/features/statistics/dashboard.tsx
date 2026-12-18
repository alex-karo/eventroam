import type { Statistics } from "@/statistics/read";
import { catalogs, modes, periods, type Filters } from "@/statistics/filters";
import styles from "./statistics.module.css";

const number = new Intl.NumberFormat("en-GB");
const decimal = new Intl.NumberFormat("en-GB", { maximumFractionDigits: 1 });
const format = (value: number | null) =>
  value === null ? "—" : number.format(value);
const ratio = (value: number, total: number) =>
  total ? `${decimal.format((100 * value) / total)}%` : "—";
const updatedTime = new Intl.DateTimeFormat("en-GB", {
  timeZone: "Europe/Lisbon",
  dateStyle: "medium",
  timeStyle: "short",
});
const labels = {
  all: "All",
  festivals: "Festivals",
  it: "IT",
  today: "Today",
  "7d": "7D",
  "30d": "30D",
  "90d": "90D",
  add: "Add",
  refresh: "Refresh",
};

type Tally = { total: number; measured: number };
function coverage(value: Tally, total: number) {
  return `${format(value.measured)} of ${format(total)} runs`;
}
function measured(value: Tally) {
  return value.measured ? format(value.total) : "—";
}
function Info({
  label,
  children,
}: Readonly<{ label: string; children: React.ReactNode }>) {
  return (
    <details className={styles.info}>
      <summary aria-label={`${label} details`}>
        <span aria-hidden="true">i</span>
      </summary>
      <div>{children}</div>
    </details>
  );
}
function Metric({
  label,
  value,
  note,
  explanation,
}: Readonly<{
  label: string;
  value: React.ReactNode;
  note?: string;
  explanation: string;
}>) {
  return (
    <article className={styles.metric}>
      <div className={styles.metricLabel}>
        {label}
        <Info label={label}>{explanation}</Info>
      </div>
      <strong>{value}</strong>
      {note && <small>{note}</small>}
    </article>
  );
}
function Panel({
  title,
  explanation,
  children,
}: Readonly<{
  title: string;
  explanation: string;
  children: React.ReactNode;
}>) {
  return (
    <article className={styles.panel}>
      <h3>
        {title}
        <Info label={title}>{explanation}</Info>
      </h3>
      {children}
    </article>
  );
}
function Rows({
  items,
  total,
}: Readonly<{
  items: { label: string; count: number; color?: string }[];
  total?: number;
}>) {
  const max = total ?? Math.max(0, ...items.map((item) => item.count));
  return (
    <ul className={styles.rows}>
      {items.map(({ label, count, color }) => (
        <li key={label}>
          <div>
            <span>{label}</span>
            <b>
              {format(count)}
              {total !== undefined && <small> · {ratio(count, total)}</small>}
            </b>
          </div>
          <div className={styles.track}>
            <span
              style={{
                width: `${max ? Math.min(100, (100 * count) / max) : 0}%`,
                background: color,
              }}
            />
          </div>
        </li>
      ))}
    </ul>
  );
}
type ChartPoint = {
  day: string;
  value: number | null;
  coverage?: string;
  incomplete?: boolean;
};
type ChartDay = Statistics["activity"]["days"][number];

function pagePoint(day: ChartDay): ChartPoint {
  return {
    day: day.day,
    value: day.pages.measured || !day.runs ? day.pages.total : null,
    coverage: coverage(day.pages, day.runs),
    incomplete: day.pages.measured < day.runs,
  };
}
function ChartBar({
  point,
  max,
}: Readonly<{ point: ChartPoint; max: number }>) {
  const { day, value, coverage, incomplete } = point;
  return (
    <div
      className={styles.chartSlot}
      title={[`${day}: ${format(value)}`, coverage].filter(Boolean).join(" · ")}
    >
      {value === null ? (
        <span className={styles.gap}>—</span>
      ) : (
        <span
          className={styles.chartBar}
          style={{
            height: `${value === 0 ? 0 : Math.max(1, (100 * value) / max)}%`,
            opacity: incomplete ? 0.55 : 1,
          }}
        />
      )}
    </div>
  );
}
function ChartBars({
  points,
  max,
}: Readonly<{ points: ChartPoint[]; max: number }>) {
  const dense = points.length > 30;
  return (
    <div className={styles.chart} aria-hidden="true">
      <div className={styles.chartScale}>
        <span>{format(max)}</span>
        <span>{format(max / 2)}</span>
        <span>0</span>
      </div>
      <div className={styles.chartScroll}>
        <div style={{ minWidth: points.length * (dense ? 3 : 8) }}>
          <div className={styles.chartBars} data-dense={dense}>
            {points.map((point) => (
              <ChartBar key={point.day} point={point} max={max} />
            ))}
          </div>
          <div className={styles.chartDates}>
            <span>{points[0]?.day}</span>
            {points.length > 1 && <span>{points.at(-1)?.day}</span>}
          </div>
        </div>
      </div>
    </div>
  );
}
function ChartValues({
  points,
  kind,
}: Readonly<{ points: ChartPoint[]; kind: "runs" | "pages" }>) {
  return (
    <details className={styles.chartValues}>
      <summary>Daily values</summary>
      <div>
        <table>
          <thead>
            <tr>
              <th>Date</th>
              <th>{kind === "runs" ? "Runs" : "Pages read"}</th>
              {kind === "pages" && <th>Measured runs</th>}
            </tr>
          </thead>
          <tbody>
            {points.map((point) => (
              <tr key={point.day}>
                <td>{point.day}</td>
                <td>{format(point.value)}</td>
                {kind === "pages" && <td>{point.coverage}</td>}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </details>
  );
}
function Chart({
  days,
  kind,
}: Readonly<{ days: ChartDay[]; kind: "runs" | "pages" }>) {
  const points =
    kind === "pages"
      ? days.map(pagePoint)
      : days.map((day) => ({ day: day.day, value: day.runs }));
  const known = points
    .map((point) => point.value)
    .filter((value) => value !== null);
  const peak = known.length ? Math.max(...known) : null;
  const peakDay = peak
    ? points.find((point) => point.value === peak)?.day
    : null;
  const max = Math.max(2, Math.ceil((peak ?? 0) / 2) * 2);
  return (
    <div>
      <p className={styles.chartPeak}>
        Peak recorded <b>{format(peak)}</b>
        {peakDay && <span> · {peakDay}</span>}
      </p>
      <ChartBars points={points} max={max} />
      <ChartValues points={points} kind={kind} />
    </div>
  );
}
function FiltersForm({
  filters,
  updated,
}: Readonly<{
  filters: Filters;
  updated: string;
}>) {
  return (
    <div className={styles.toolbar}>
      <form method="get" action="/" className={styles.filters}>
        <label>
          Catalog
          <select name="catalog" defaultValue={filters.catalog}>
            {catalogs.map((value) => (
              <option key={value} value={value}>
                {labels[value]}
              </option>
            ))}
          </select>
        </label>
        <label>
          Period
          <select name="period" defaultValue={filters.period}>
            {periods.map((value) => (
              <option key={value} value={value}>
                {labels[value]}
              </option>
            ))}
          </select>
        </label>
        <label>
          Mode
          <select name="mode" defaultValue={filters.mode}>
            {modes.map((value) => (
              <option key={value} value={value}>
                {labels[value]}
              </option>
            ))}
          </select>
        </label>
        <button type="submit">↻ Refresh</button>
      </form>
      <div className={styles.timestamp}>
        Updated {updatedTime.format(new Date(updated))} <span>Lisbon time</span>
      </div>
    </div>
  );
}
function Warnings({ data }: Readonly<{ data: Statistics }>) {
  const { activity: a, catalog: c, queue: q } = data;
  const items = [
    {
      count: a.results.failed,
      label: "Failed runs in this period",
      level: "error",
    },
    {
      count: a.missing,
      label: "Runs missing a final report",
      level: "warning",
    },
    {
      count: a.unsupported,
      label: "Unsupported or unreadable reports",
      level: "information",
    },
    {
      count: q.delayed,
      label: "Pending jobs older than 30 minutes",
      level: "warning",
    },
    {
      count: a.freshness[4].count,
      label: "Published events checked 90+ days ago",
      level: "warning",
    },
    {
      count: a.freshness[5].count,
      label: "Published events with unknown freshness",
      level: "information",
    },
    {
      count: c.withoutUpcoming,
      label: "Published events without an upcoming edition",
      level: "warning",
    },
  ].filter((item) => item.count);
  return (
    <div className={styles.warnings}>
      <h3>Attention</h3>
      {items.length ? (
        <ul>
          {items.map((item) => (
            <li key={item.label} data-level={item.level}>
              <b>{format(item.count)}</b>
              <span>{item.label}</span>
            </li>
          ))}
        </ul>
      ) : (
        <p>No warnings for the selected catalog and activity period.</p>
      )}
    </div>
  );
}
function Overview({ data }: Readonly<{ data: Statistics }>) {
  const { activity: a, catalog: c, queue: q } = data;
  const complete = a.results.successful + a.results.partial;
  const eligible = complete + a.results.failed;
  return (
    <section id="overview" className={styles.section}>
      <h2>Overview</h2>
      <div className={styles.metrics}>
        <Metric
          label="Total events"
          value={format(c.eventCount)}
          note="Current catalog"
          explanation="All publication states in the selected catalog."
        />
        <Metric
          label="Upcoming editions"
          value={format(c.upcomingCount)}
          note="Includes ongoing editions"
          explanation="Public discovery editions with an end date on or after today in their local time."
        />
        <Metric
          label="Ingestion runs"
          value={format(a.runs)}
          note="Apply attempts"
          explanation="Add and refresh attempts in the selected period and mode. Retries count separately."
        />
        <Metric
          label="Completion"
          value={ratio(complete, eligible)}
          note={`${format(complete)} of ${format(eligible)} known outcomes`}
          explanation="Successful and partial runs divided by successful, partial and failed runs. Skips, unknown and unfinished attempts are excluded."
        />
        <Metric
          label="Events added"
          value={format(a.changes.addedEvents)}
          explanation="Distinct events with confirmed creation in a selected Apply run."
        />
        <Metric
          label="Events updated"
          value={format(a.changes.updatedEvents)}
          explanation="Distinct existing events with confirmed Event or Edition changes. Creation and publication in one run count only as added."
        />
        <Metric
          label="Pages read"
          value={a.runs ? measured(a.pages) : "0"}
          note={coverage(a.pages, a.runs)}
          explanation="Distinct successful final URLs per attempt. Missing reports reduce coverage."
        />
        <Metric
          label="Pending / running"
          value={`${format(q.pending)} / ${format(q.running)}`}
          note="Current Apply queue"
          explanation={`Each queued job counts once. ${format(q.unknown)} jobs have unknown catalog scope across all catalogs.`}
        />
      </div>
      <Warnings data={data} />
    </section>
  );
}
function Ingestion({ data }: Readonly<{ data: Statistics }>) {
  const a = data.activity;
  const duration = a.duration.measured
    ? `${decimal.format(a.duration.total / a.duration.measured / 1000)} s`
    : "—";
  const meanPages = a.pages.measured
    ? decimal.format(a.pages.total / a.pages.measured)
    : "—";
  const resultLabels = {
    successful: "Successful",
    partial: "Partial",
    failed: "Failed",
    skipped: "Skipped",
    unknown: "Unknown",
    unfinished: "Unfinished",
  };
  return (
    <section id="ingestion" className={styles.section}>
      <div className={styles.sectionHeading}>
        <h2>Ingestion</h2>
        <span>Apply activity · selected period and mode</span>
      </div>
      <div className={styles.panels}>
        <Panel
          title="Runs over time"
          explanation="Attempts grouped by start day in Lisbon. Includes retries."
        >
          <Chart days={a.days} kind="runs" />
        </Panel>
        <Panel
          title="Pages read over time"
          explanation="Distinct successful URLs per attempt, grouped by start day. Dim bars have partial coverage. A dash shows missing data."
        >
          <Chart days={a.days} kind="pages" />
        </Panel>
        <Panel
          title="Run results"
          explanation="A failed saved attempt or research result takes precedence over other outcomes. Skipped and unknown results do not affect completion."
        >
          <Rows
            items={Object.entries(a.results).map(([key, count]) => ({
              label: resultLabels[key as keyof typeof resultLabels],
              count,
              color: (
                { failed: "var(--error)", partial: "var(--amber)" } as Record<
                  string,
                  string
                >
              )[key],
            }))}
            total={a.runs}
          />
        </Panel>
        <Panel
          title="Saved changes"
          explanation="Distinct subjects with confirmed audit changes linked to Apply attempts. A committed change remains countable after a host failure."
        >
          <Rows
            items={[
              { label: "Events added", count: a.changes.addedEvents },
              { label: "Events updated", count: a.changes.updatedEvents },
              { label: "Editions added", count: a.changes.addedEditions },
              { label: "Editions updated", count: a.changes.updatedEditions },
            ]}
          />
          <div className={styles.subline}>
            <span>
              Runs with changes <b>{format(a.changes.changed)}</b>
            </span>
            <span>
              Unchanged <b>{format(a.changes.unchanged)}</b>
            </span>
          </div>
          <div className={styles.subline}>
            Change rate{" "}
            <b>
              {ratio(
                a.changes.changed,
                a.changes.changed + a.changes.unchanged,
              )}
            </b>
            <small>
              {format(a.changes.changed + a.changes.unchanged)} known write
              results
            </small>
          </div>
        </Panel>
      </div>
      <div className={styles.metrics}>
        <Metric
          label="Add runs"
          value={format(a.add)}
          explanation="Selected Apply attempts in Add mode."
        />
        <Metric
          label="Refresh runs"
          value={format(a.refresh)}
          explanation="Selected Apply attempts in Refresh mode."
        />
        <Metric
          label="Mean duration"
          value={duration}
          note={coverage(a.duration, a.runs)}
          explanation="Mean of recorded attempt durations in seconds."
        />
        <Metric
          label="Searches"
          value={a.runs ? measured(a.searches) : "0"}
          note={coverage(a.searches, a.runs)}
          explanation="Sum of search attempts from supported reports."
        />
        <Metric
          label="Failed reads"
          value={a.runs ? measured(a.failedReads) : "0"}
          note={coverage(a.failedReads, a.runs)}
          explanation="Failed source fetches. Unsupported reads are excluded."
        />
        <Metric
          label="Open questions"
          value={a.runs ? measured(a.questions) : "0"}
          note={coverage(a.questions, a.runs)}
          explanation="Number of unresolved questions in saved reports."
        />
        <Metric
          label="Pages per run"
          value={meanPages}
          note={coverage(a.pages, a.runs)}
          explanation="Mean distinct successful URLs among attempts with a known page count."
        />
      </div>
    </section>
  );
}
function CatalogHealth({ data }: Readonly<{ data: Statistics }>) {
  const { catalog: c, activity: a } = data;
  const completeLabels = {
    coordinates: "Coordinates",
    price: "Known price",
    classification: "Classification",
    website: "Official website",
    social: "Social link",
    description: "Description",
  };
  const displayCountry = new Intl.DisplayNames(["en"], { type: "region" });
  return (
    <section id="catalog-health" className={styles.section}>
      <div className={styles.sectionHeading}>
        <h2>Catalog health</h2>
        <span>Current catalog · all retained checks</span>
      </div>
      <div className={styles.panels}>
        <Panel
          title="Event publication"
          explanation="All events in the selected catalog by publication state."
        >
          <Rows
            items={c.eventPublication.map((r) => ({
              label: r.state,
              count: r.count,
            }))}
            total={c.eventCount}
          />
          <div className={styles.subline}>
            <span>
              Published with upcoming editions <b>{format(c.upcomingEvents)}</b>
            </span>
            <span>
              Without <b>{format(c.withoutUpcoming)}</b>
            </span>
          </div>
        </Panel>
        <Panel
          title="Edition publication"
          explanation="All editions of events in the selected catalog by publication state."
        >
          <Rows
            items={c.editionPublication.map((r) => ({
              label: r.state,
              count: r.count,
            }))}
            total={c.editionPublication.reduce((n, r) => n + r.count, 0)}
          />
        </Panel>
        <Panel
          title="Last qualifying check"
          explanation="Latest successful or partial Apply Add, full or current refresh, even without changes. Age is measured in Lisbon days. Unknown has no eligible supported report."
        >
          <Rows
            items={a.freshness.map((r, i) => ({
              ...r,
              color: [
                undefined,
                undefined,
                undefined,
                undefined,
                "var(--amber)",
                "var(--muted)",
              ][i],
            }))}
            total={c.publishedEvents}
          />
        </Panel>
        <Panel
          title="Data completeness"
          explanation="Each qualifying upcoming or ongoing public edition counts once. Website, social link and description come from its parent event. Free admission counts as a known price."
        >
          <Rows
            items={Object.entries(c.completeness).map(([key, count]) => ({
              label: completeLabels[key as keyof typeof completeLabels],
              count,
            }))}
            total={c.upcomingCount}
          />
        </Panel>
        <Panel
          title="Geographic coverage"
          explanation="Countries and country/city pairs across published editions of published events. Each event counts once per country, and may count in several countries."
        >
          <div className={styles.geography}>
            <div>
              <strong>{format(c.geography.countries)}</strong>
              <span>Countries</span>
            </div>
            <div>
              <strong>{format(c.geography.cities)}</strong>
              <span>Cities</span>
            </div>
          </div>
          <details className={styles.chartValues}>
            <summary>Events by country</summary>
            <Rows
              items={c.geography.byCountry.map((r) => ({
                label: displayCountry.of(r.country) ?? r.country,
                count: r.count,
              }))}
            />
          </details>
        </Panel>
      </div>
    </section>
  );
}
export function Dashboard({
  data,
  filters,
}: Readonly<{
  data: Statistics;
  filters: Filters;
}>) {
  return (
    <main className={styles.dashboard}>
      <header className={styles.header}>
        <div>
          <p>EVENTROAM</p>
          <h1>Statistics</h1>
        </div>
        <nav aria-label="Sections">
          <a href="#overview">Overview</a>
          <a href="#ingestion">Ingestion</a>
          <a href="#catalog-health">Catalog health</a>
        </nav>
      </header>
      <FiltersForm filters={filters} updated={data.updated} />
      <Overview data={data} />
      <Ingestion data={data} />
      <CatalogHealth data={data} />
      <footer>Catalog database · Read-only · No automatic refresh</footer>
    </main>
  );
}
export function StatisticsError({ message }: Readonly<{ message: string }>) {
  return (
    <main className={styles.dashboard}>
      <h1>Statistics</h1>
      <p role="alert">{message}</p>
      <form method="get" action="/">
        <button type="submit">Return to Statistics</button>
      </form>
    </main>
  );
}
