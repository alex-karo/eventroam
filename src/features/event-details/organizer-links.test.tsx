// @vitest-environment jsdom
import { cleanup, render, within } from "@testing-library/react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, expect, test, vi } from "vitest";
import { editionLinks } from "./edition-links";
import { OrganizerLinks } from "./organizer-links";

afterEach(cleanup);

const { organizers: links } = editionLinks(
  [
    { kind: "ticketing", url: "https://tickets.example.org/", label: null },
    { kind: "official_site", url: "https://example.org/", label: null },
    {
      kind: "official_site",
      url: "https://example.org/info",
      label: "Visitor information",
    },
    { kind: "facebook", url: "https://facebook.com/example", label: null },
    { kind: "x", url: "https://x.com/example", label: null },
  ],
  { current: true, soldOut: false },
);

test("The initial HTML includes the responsive row and its overflow", () => {
  const page = document.createElement("div");
  page.innerHTML = renderToStaticMarkup(<OrganizerLinks links={links} />);
  const row = page.querySelector(".edition-channel-row")!;
  const more = within(row as HTMLElement).getByRole("button", {
    name: "More organizer links",
  });
  const panel = page.querySelector("[popover]")!;

  expect(panel.id).toBe(more.getAttribute("popovertarget"));
  expect(more.style.getPropertyValue("--menu-display")).toBe(
    "var(--organizer-menu-4, flex)",
  );
  expect(
    Array.from(row.querySelectorAll(".edition-channel-item"), (item) =>
      (item as HTMLElement).style.getPropertyValue("--row-display"),
    ),
  ).toEqual([
    "var(--organizer-row-2, none)",
    "var(--organizer-row-3, none)",
    "var(--organizer-row-4, none)",
    "var(--organizer-row-4, none)",
  ]);
  expect(
    Array.from(panel.querySelectorAll("a"), (anchor) => anchor.textContent),
  ).toEqual(["Visitor information", "Facebook", "X (Twitter)"]);
});

test("Two links need no overflow button", () => {
  const view = render(<OrganizerLinks links={links.slice(0, 2)} />);
  expect(view.getAllByRole("link")).toHaveLength(2);
  expect(view.getByRole("link", { name: "Website" }).textContent).toBe(
    "Website",
  );
  const info = view.getByRole("link", { name: "Visitor information" });
  expect(info.getAttribute("href")).toBe("https://example.org/info");
  expect(info.textContent).toBe("");
  expect(info.querySelector('svg[aria-hidden="true"]')).not.toBeNull();
  expect(view.queryByRole("button")).toBeNull();
  expect(view.container.querySelector("[popover]")).toBeNull();
});

test("Leaving the organizer links closes the popover", () => {
  const view = render(
    <>
      <OrganizerLinks links={links} />
      <button type="button">Outside</button>
    </>,
  );
  const panel = view.container.querySelector<HTMLElement>("[popover]")!;
  const hidePopover = vi.fn();
  Object.defineProperty(panel, "hidePopover", { value: hidePopover });
  // jsdom does not open popovers.
  panel.style.display = "grid";
  panel.querySelector("a")!.focus();
  view.getByRole("button", { name: "Outside" }).focus();
  expect(hidePopover).toHaveBeenCalledOnce();
});
