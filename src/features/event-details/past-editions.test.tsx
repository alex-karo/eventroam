// @vitest-environment jsdom
import { cleanup, fireEvent, render, within } from "@testing-library/react";
import { afterEach, expect, test } from "vitest";
import { PastEditions } from "./past-editions";

afterEach(cleanup);

test("The archive expands a year and links to the full edition history", () => {
  const editions = [
    {
      year: 2025,
      key: "2025",
      title: "Field Days 2025",
      dates: "23 Aug 2025",
      status: null,
    },
    {
      year: 2024,
      key: "autumn",
      title: "Field Days Autumn",
      dates: "14 Sep 2024",
      status: "Cancelled",
    },
    {
      year: 2024,
      key: "summer",
      title: "Field Days Summer",
      dates: "22 Jun 2024",
      status: null,
    },
    {
      year: 2023,
      key: "2023",
      title: "Field Days 2023",
      dates: "19 Aug 2023",
      status: null,
    },
    {
      year: 2021,
      key: "2021",
      title: "Field Days 2021",
      dates: "21 Aug 2021",
      status: null,
    },
  ].map(({ key, ...edition }) => ({
    ...edition,
    href: `/events/field-days/${key}`,
  }));
  const showAllHref = "/events/field-days#editions";
  const view = render(
    <PastEditions editions={editions} showAllHref={showAllHref} />,
  );
  const archive = within(
    view.getByRole("navigation", { name: "Past editions" }),
  );
  expect(archive.getAllByRole("link").map((link) => link.textContent)).toEqual([
    "2025",
    "2023",
    "Show all",
  ]);
  const showAll = archive.getByRole("link", { name: "Show all" });
  expect(showAll.getAttribute("href")).toBe(showAllHref);
  expect(showAll.hasAttribute("target")).toBe(false);
  expect(archive.queryByRole("list")).toBeNull();

  const repeatedYear = archive.getByRole("button", { name: "2024" });
  expect(repeatedYear.querySelector('svg[aria-hidden="true"]')).toBeTruthy();
  expect(
    archive.getByRole("link", { name: "2025" }).querySelector("svg"),
  ).toBeNull();
  fireEvent.click(repeatedYear);
  expect(repeatedYear.getAttribute("aria-expanded")).toBe("true");
  const yearList = within(archive.getByRole("list"));
  expect(
    yearList
      .getByRole("link", { name: "Field Days Autumn, 14 Sep 2024" })
      .getAttribute("href"),
  ).toBe("/events/field-days/autumn");
  expect(yearList.getByText("Cancelled · 14 Sep 2024")).toBeTruthy();
  expect(
    yearList
      .getByRole("link", { name: "Field Days Summer, 22 Jun 2024" })
      .getAttribute("href"),
  ).toBe("/events/field-days/summer");

  fireEvent.click(repeatedYear);
  expect(repeatedYear.getAttribute("aria-expanded")).toBe("false");
  expect(archive.queryByRole("list")).toBeNull();

  view.rerender(
    <PastEditions editions={editions.slice(0, 4)} showAllHref={showAllHref} />,
  );
  expect(archive.queryByRole("link", { name: "Show all" })).toBeNull();
});
