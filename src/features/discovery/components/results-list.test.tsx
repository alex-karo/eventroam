// @vitest-environment jsdom
import { cleanup, fireEvent, render, within } from "@testing-library/react";
import { afterEach, expect, test, vi } from "vitest";
import { testFixtures } from "@/test/fixtures";
import { ResultsList } from "./results-list";

afterEach(cleanup);

test("the full row selects the event for preview", () => {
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
    selectedId: null,
    error: null,
    onSelect,
    onClear: vi.fn(),
  };
  const view = render(<ResultsList {...props} />);
  const selection = view.getByRole("button", { name: /^Show on map:/ });
  expect(
    within(selection).getByText("Test Valley, Test Region, Portugal", {
      exact: true,
    }),
  ).toBeTruthy();
  expect(view.queryByRole("link")).toBeNull();
  expect(selection.textContent).toContain("30–31 Jan 2027");
  fireEvent.click(within(selection).getByText("≈60K"));
  expect(onSelect).toHaveBeenCalledExactlyOnceWith(edition.id);
  view.rerender(<ResultsList {...props} selectedId={edition.id} />);
  expect(selection.getAttribute("aria-pressed")).toBe("true");
});

test("an event without coordinates can be selected without a map claim", () => {
  const edition = testFixtures().build.summary({
    latitude: null,
    longitude: null,
  });
  const view = render(
    <ResultsList
      results={[edition]}
      selectedId={edition.id}
      error={null}
      onSelect={vi.fn()}
      onClear={vi.fn()}
    />,
  );
  expect(view.getByRole("button", { name: /^Select / })).toBeTruthy();
  expect(view.getByText("Not mapped")).toBeTruthy();
  expect(view.queryByRole("link")).toBeNull();
});
