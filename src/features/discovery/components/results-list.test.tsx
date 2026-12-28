// @vitest-environment jsdom
import { cleanup, fireEvent, render, within } from "@testing-library/react";
import { afterEach, expect, test, vi } from "vitest";
import { testFixtures } from "@/test/fixtures";
import { ResultsList } from "./results-list";

afterEach(cleanup);

const now = new Date("2026-12-13T12:00:00Z");

test("the row can open details or select the event for preview", () => {
  const edition = testFixtures().build.summary({
    latitude: 38,
    longitude: -9,
    locality: "Test Valley",
    administrativeArea: "Test Region",
    venueName: "Long festival venue name at the old market",
    startsOn: "2027-01-30",
    endsOn: "2027-01-31",
    sizeEstimate: 60000,
  });
  const onSelect = vi.fn();
  const props = {
    results: [edition],
    now,
    topics: [],
    selectedId: null,
    error: null,
    onSelect,
    onClear: vi.fn(),
  };
  const view = render(<ResultsList {...props} />);
  const selection = view.getByRole("button", { name: /^Show on map:/ });
  const place = within(selection).getByText(
    "Test Valley, Test Region, Portugal",
    {
      exact: true,
    },
  );
  expect(
    view
      .getByRole("link", { name: "Details for Test Event 2027" })
      .getAttribute("href"),
  ).toBe("/events/test-event/2027");
  expect(selection.textContent).toContain("30–31 Jan");
  expect(selection.textContent).not.toContain("≈60K");
  fireEvent.click(place);
  expect(onSelect).toHaveBeenCalledExactlyOnceWith(edition.id, selection);
  view.rerender(<ResultsList {...props} selectedId={edition.id} />);
  expect(selection.getAttribute("aria-pressed")).toBe("true");
});

test.each([
  ["2026-12-13", "2026-12-13", "13 Dec"],
  ["2026-12-29", "2027-01-01", "29 Dec–1 Jan"],
  ["2027-12-13", "2027-12-13", "13 Dec"],
  ["2027-12-13", "2027-12-14", "13–14 Dec 2027"],
  ["2026-12-12", "2026-12-13", "12–13 Dec 2026"],
])("the list date range from %s to %s reads %s", (startsOn, endsOn, label) => {
  const edition = testFixtures().build.summary({
    startsOn,
    endsOn,
    timeZone: "UTC",
  });
  const view = render(
    <ResultsList
      results={[edition]}
      now={now}
      topics={[]}
      selectedId={null}
      error={null}
      onSelect={vi.fn()}
      onClear={vi.fn()}
    />,
  );
  const time = view.getByRole("button").querySelector("time");
  expect(time?.dateTime).toBe(startsOn);
  expect(time?.parentElement?.textContent).toBe(label);
});

test("an event without coordinates can be selected without a map claim", () => {
  const edition = testFixtures().build.summary({
    latitude: null,
    longitude: null,
  });
  const view = render(
    <ResultsList
      results={[edition]}
      now={now}
      topics={[]}
      selectedId={edition.id}
      error={null}
      onSelect={vi.fn()}
      onClear={vi.fn()}
    />,
  );
  expect(view.getByRole("button", { name: /^Select / })).toBeTruthy();
  expect(view.getByText("Not mapped")).toBeTruthy();
  expect(
    view
      .getByRole("link", { name: "Details for Test Event 2027" })
      .getAttribute("href"),
  ).toBe("/events/test-event/2027");
});

test("festival badges use genres in place of Music and count hidden categories", () => {
  const edition = testFixtures().build.summary({
    topics: ["arts", "music", "wellness"],
    genres: ["deep-house", "tech-house", "rock"],
  });
  const view = render(
    <ResultsList
      results={[
        edition,
        { ...edition, id: "music-only", genres: [] },
        { ...edition, id: "more-genres", genres: [...edition.genres!, "folk"] },
      ]}
      now={now}
      topics={[
        { slug: "arts", name: "Arts" },
        { slug: "music", name: "Music" },
        { slug: "wellness", name: "Wellness" },
      ]}
      genres={[
        { slug: "electronic", name: "Electronic" },
        { slug: "deep-house", name: "Deep House", parentSlug: "electronic" },
        { slug: "tech-house", name: "Tech House", parentSlug: "electronic" },
        { slug: "rock", name: "Rock" },
        { slug: "folk", name: "Folk" },
      ]}
      selectedId={null}
      error={null}
      onSelect={vi.fn()}
      onClear={vi.fn()}
    />,
  );
  const [withGenres, withoutGenres, moreGenres] = view.getAllByRole("button");
  expect(within(withGenres).getByTitle("Arts")).toBeTruthy();
  expect(within(withGenres).queryByTitle("Music")).toBeNull();
  expect(within(withoutGenres).getByTitle("Music")).toBeTruthy();
  expect(within(withGenres).getByTitle("Deep House, Tech House")).toBeTruthy();
  expect(
    within(withGenres).getByTitle("Rock").querySelector("svg"),
  ).toBeTruthy();
  expect(within(withGenres).queryByText("+1")).toBeNull();
  expect(within(moreGenres).getByTitle("Rock, Folk").textContent).toBe("+2");
  expect(
    view.getByRole("button", {
      description: "Categories: Arts, Wellness, Deep House, Tech House, Rock",
    }),
  ).toBeTruthy();
});

test("conference badges show topics without technologies or empty badges", () => {
  const edition = testFixtures().build.summary({
    topics: ["testing-qa"],
    technologies: ["kubernetes"],
  });
  const view = render(
    <ResultsList
      results={[edition, { ...edition, id: "uncategorized", topics: [] }]}
      now={now}
      topics={[{ slug: "testing-qa", name: "Testing & QA" }]}
      selectedId={null}
      error={null}
      onSelect={vi.fn()}
      onClear={vi.fn()}
    />,
  );
  expect(view.getAllByTitle("Testing & QA")).toHaveLength(1);
  expect(view.queryByTitle("kubernetes", { exact: false })).toBeNull();
  const rows = view.getAllByRole("button");
  expect(rows[1].hasAttribute("aria-describedby")).toBe(false);
});
