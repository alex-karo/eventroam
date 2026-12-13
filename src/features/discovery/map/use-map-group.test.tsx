// @vitest-environment jsdom
import { act, cleanup, render, renderHook } from "@testing-library/react";
import type { Feature, Point } from "geojson";
import type { GeoJSONSource } from "mapbox-gl/esm";
import { afterEach, assert, expect, test, vi } from "vitest";
import { testFixtures } from "@/test/fixtures";
import type { FestivalGroup } from "./festival-map-groups";
import { useMapGroup } from "./use-map-group";

afterEach(cleanup);

function clusterMembers(...ids: string[]): Feature<Point>[] {
  return ids.map((id) => ({
    type: "Feature",
    geometry: { type: "Point", coordinates: [0, 0] },
    properties: { id },
  }));
}

test("a late response cannot update a group reopened with the same cluster ID", () => {
  const { getByRole } = render(<button type="button">Group</button>);
  const trigger = getByRole("button", { name: "Group" });
  assert(trigger instanceof HTMLButtonElement);
  const group: FestivalGroup = {
    id: 1,
    count: 2,
    trigger,
  };
  const { build } = testFixtures();
  const summaries = ["first", "second", "third"].map((id) =>
    build.summary({ id }),
  );
  const source = {
    getClusterLeaves: vi.fn<GeoJSONSource["getClusterLeaves"]>(),
  };
  const { result } = renderHook(() => useMapGroup(summaries, () => {}));

  act(() => result.current.toggleGroup(group, source));
  expect(trigger.getAttribute("aria-expanded")).toBe("true");
  act(() => result.current.toggleGroup(group, source));
  expect(result.current.group).toBeNull();
  expect(trigger.getAttribute("aria-expanded")).toBe("false");
  expect(document.activeElement).toBe(trigger);
  act(() => result.current.toggleGroup(group, source));

  const [first, second] = source.getClusterLeaves.mock.calls;
  act(() => first[3](null, clusterMembers("first", "second")));
  expect(result.current.group?.members).toBeNull();
  act(() => second[3](null, clusterMembers("third", "second")));
  expect(result.current.group?.members).toEqual(summaries.slice(1));
});

test("a closing animation cannot remove a reopened group", () => {
  const { build } = testFixtures();
  const summaries = ["first", "second"].map((id) => build.summary({ id }));
  const trigger = document.createElement("button");
  const group = { id: 1, count: 2, trigger };
  const source = {
    getClusterLeaves: vi.fn<GeoJSONSource["getClusterLeaves"]>(),
  };
  const { result } = renderHook(() => useMapGroup(summaries, () => {}));
  const toggle = () => act(() => result.current.toggleGroup(group, source));
  const load = () => {
    const request = source.getClusterLeaves.mock.calls.at(-1)!;
    act(() => request[3](null, clusterMembers("first", "second")));
  };

  toggle();
  load();
  toggle();
  const closing = result.current.group;
  assert(closing?.closing);
  expect(result.current.isGroupOpen()).toBe(false);
  expect(trigger.getAttribute("aria-expanded")).toBe("false");

  toggle();
  load();
  act(() => result.current.finishClose(closing));
  expect(result.current.group?.members).toEqual(summaries);
  expect(trigger.getAttribute("aria-expanded")).toBe("true");

  toggle();
  act(() => result.current.dismissGroup());
  expect(result.current.group).toBeNull();
});
