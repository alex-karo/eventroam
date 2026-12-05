// @vitest-environment jsdom
import {
  act,
  cleanup,
  fireEvent,
  render,
  within,
} from "@testing-library/react";
import { afterEach, expect, test, vi } from "vitest";
import { namedLinks } from "@/components/catalog/external-links";
import { OrganizerLinks } from "./organizer-links";

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

test("The organizer row reserves More only when needed and keeps a fitting prefix", () => {
  let width = 280;
  let websiteWidth = 60;
  let resize: () => void = () => {};
  vi.stubGlobal(
    "ResizeObserver",
    class {
      constructor(callback: () => void) {
        resize = callback;
      }
      observe() {}
      disconnect() {}
    },
  );
  vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockImplementation(
    function (this: HTMLElement) {
      if (this.classList.contains("edition-channel-row")) {
        return new DOMRect(0, 0, width, 36);
      }
      const isWebsite =
        this.matches("a > span") && this.textContent === "Website";
      return new DOMRect(0, 0, isWebsite ? websiteWidth : 75, 36);
    },
  );
  const websiteUrl = "https://example.org/";
  const links = namedLinks([
    { kind: "official_site", url: websiteUrl, label: "Website" },
    {
      kind: "official_site",
      url: "https://example.org/info",
      label: "Visitor information",
    },
    { kind: "facebook", url: "https://facebook.com/example", label: null },
    { kind: "instagram", url: "https://instagram.com/example", label: null },
    { kind: "tiktok", url: "https://tiktok.com/@example", label: null },
    { kind: "x", url: "https://x.com/example", label: null },
    { kind: "youtube", url: "https://youtube.com/@example", label: null },
  ]);
  const view = render(
    <>
      <style>{".edition-channel-more { min-width: 36px; }"}</style>
      <OrganizerLinks links={links} websiteUrl={websiteUrl} />
      <button type="button">Outside</button>
    </>,
  );
  const organizer = view.getByRole("navigation", { name: "Organizer links" });
  const more = within(organizer).getByRole("button", {
    name: "More organizer links",
  });
  const panel = document.getElementById(more.getAttribute("aria-controls")!)!;
  const shown = () =>
    Array.from(
      organizer.querySelectorAll(
        ".edition-channel-item:not([data-outside-row]) a",
      ),
      (link) => link.getAttribute("aria-label"),
    );

  expect(shown()).toEqual([
    "Website",
    "Visitor information",
    "Facebook",
    "Instagram",
    "TikTok",
    "X (Twitter)",
    "YouTube",
  ]);
  expect(
    within(organizer)
      .getByRole("link", { name: "Website" })
      .querySelector("svg"),
  ).toBeNull();
  expect(more.hasAttribute("inert")).toBe(true);
  within(organizer).getByRole("link", { name: "TikTok" }).focus();
  width = 216;
  act(resize);
  expect(shown()).toEqual([
    "Website",
    "Visitor information",
    "Facebook",
    "Instagram",
  ]);
  expect(more.hasAttribute("inert")).toBe(false);
  expect(document.activeElement).toBe(more);

  websiteWidth = 75;
  act(resize);
  expect(shown()).toEqual(["Website", "Visitor information", "Facebook"]);
  websiteWidth = 60;
  act(resize);

  fireEvent.click(more);
  expect(panel.hidden).toBe(false);
  expect(within(panel).getByRole("link", { name: "TikTok" })).toBe(
    document.activeElement,
  );
  expect(within(panel).getByRole("link", { name: "YouTube" }).textContent).toBe(
    "YouTube",
  );
  fireEvent.keyDown(document.activeElement!, { key: "Escape" });
  expect(panel.hidden).toBe(true);
  expect(document.activeElement).toBe(more);

  fireEvent.click(more);
  fireEvent.pointerDown(view.getByRole("button", { name: "Outside" }));
  expect(panel.hidden).toBe(true);

  fireEvent.click(more);
  width = 280;
  act(resize);
  expect(panel.hidden).toBe(true);
  expect(more.hasAttribute("inert")).toBe(true);
  expect(within(organizer).getByRole("link", { name: "TikTok" })).toBe(
    document.activeElement,
  );
});
