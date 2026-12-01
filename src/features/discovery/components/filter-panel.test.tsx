// @vitest-environment jsdom
import { useState } from "react";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { testFixtures } from "@/test/fixtures";
import {
  emptyFilters,
  parseFilters,
} from "@/features/discovery/model/discovery";
import { FilterPanel } from "./filter-panel";
import type { FilterGroup } from "./filter-groups";

beforeEach(() => {
  vi.stubGlobal("matchMedia", () => ({
    matches: false,
    addEventListener() {},
    removeEventListener() {},
  }));
  for (const name of ["show", "showModal", "close"] as const) {
    Object.defineProperty(HTMLDialogElement.prototype, name, {
      configurable: true,
      value(this: HTMLDialogElement) {
        this.open = name !== "close";
      },
    });
  }
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});
function Panel({ group }: { group: FilterGroup }) {
  const [pending, setPending] = useState(emptyFilters);
  return (
    <FilterPanel
      scope="festivals"
      group={group}
      onGroupChange={() => {}}
      pending={pending}
      setPending={setPending}
      summaries={[]}
      vocabulary={{ genres: [], topics: [], formats: [] }}
      onApply={() => {}}
      onCancel={() => {}}
      error={null}
      previewCount={0}
    />
  );
}

test("an invalid native date survives group changes and a duration shortcut", () => {
  const { rerender } = render(<Panel group="more" />);
  const from = screen.getByLabelText("From") as HTMLInputElement;
  // A custom native validity error models an unfinished date with an empty value.
  from.setCustomValidity("Unfinished date");
  fireEvent.input(from);
  expect(
    (screen.getByRole("button", { name: "Apply filters" }) as HTMLButtonElement)
      .disabled,
  ).toBe(true);
  rerender(<Panel group="genre" />);
  rerender(<Panel group="more" />);
  fireEvent.click(screen.getByRole("button", { name: "2–3 days" }));
  expect(from.validationMessage).toBe("Unfinished date");
  expect(
    (screen.getByRole("button", { name: "Apply filters" }) as HTMLButtonElement)
      .disabled,
  ).toBe(true);
  rerender(<Panel group="more" />);
  expect(screen.getByLabelText("From")).toBe(from);
  from.setCustomValidity("");
  fireEvent.input(from);
  expect(
    (screen.getByRole("button", { name: "Show 0 events" }) as HTMLButtonElement)
      .disabled,
  ).toBe(false);
});

test("IT has separate topic and technology pickers with independent searches", () => {
  const vocabulary = {
    topics: [
      { slug: "software", name: "Software", parentSlug: null },
      { slug: "frontend", name: "Frontend", parentSlug: "software" },
      { slug: "backend", name: "Backend", parentSlug: "software" },
    ],
    technologies: [
      { slug: "go", name: "Go", parentSlug: null, aliases: ["Golang"] },
      { slug: "rust", name: "Rust", parentSlug: null },
    ],
  };
  const summaries = [
    testFixtures().build.summary({
      topics: ["frontend"],
      technologies: ["go"],
    }),
  ];
  function ITPanel() {
    const [group, setGroup] = useState<FilterGroup>("topic");
    const [pending, setPending] = useState(
      parseFilters(new URLSearchParams("technology=rust"), vocabulary),
    );
    return (
      <FilterPanel
        scope="it"
        group={group}
        onGroupChange={setGroup}
        pending={pending}
        setPending={setPending}
        summaries={summaries}
        vocabulary={vocabulary}
        onApply={() => {}}
        onCancel={() => {}}
        error={null}
        previewCount={0}
      />
    );
  }
  render(<ITPanel />);
  expect(screen.getByRole("checkbox", { name: "Software" })).toBeTruthy();
  fireEvent.click(screen.getByRole("button", { name: "Expand Software" }));
  expect(screen.getByRole("checkbox", { name: "Frontend" })).toBeTruthy();
  expect(screen.queryByRole("checkbox", { name: "Backend" })).toBeNull();
  expect(screen.queryByRole("checkbox", { name: "Go" })).toBeNull();
  fireEvent.change(screen.getByRole("searchbox", { name: "Search topics" }), {
    target: { value: "Front" },
  });
  fireEvent.click(screen.getByRole("checkbox", { name: "Frontend" }));
  fireEvent.click(screen.getByRole("button", { name: "Tech" }));
  expect(screen.queryByRole("checkbox", { name: "Frontend" })).toBeNull();
  expect(screen.getByRole("checkbox", { name: "Go" })).toBeTruthy();
  const technologySearch = screen.getByRole<HTMLInputElement>("searchbox", {
    name: "Search technologies",
  });
  expect(technologySearch.value).toBe("");
  expect(
    screen.getByRole<HTMLInputElement>("checkbox", { name: "Rust" }).checked,
  ).toBe(true);
  fireEvent.change(technologySearch, { target: { value: "Golang" } });
  expect(screen.getByRole("checkbox", { name: "Go" })).toBeTruthy();
  fireEvent.click(
    screen.getByRole("button", { name: "Remove Rust selection" }),
  );
  fireEvent.change(technologySearch, { target: { value: "" } });
  expect(screen.queryByRole("checkbox", { name: "Rust" })).toBeNull();
  fireEvent.click(screen.getByRole("button", { name: "Topics" }));
  expect(
    screen.getByRole<HTMLInputElement>("searchbox", { name: "Search topics" })
      .value,
  ).toBe("Front");
  expect(
    screen.getByRole<HTMLInputElement>("checkbox", { name: "Frontend" })
      .checked,
  ).toBe(true);
});
