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
    ring: { shown: [], overflow: false, colors: [], activeOtherNames: "" },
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
  expect(first.slice(0, 3)).toEqual([group.id, group.count, 0]);
  expect(second.slice(0, 3)).toEqual([group.id, group.count, 0]);
  act(() => first[3](null, clusterMembers("first", "second")));
  expect(result.current.group?.members).toBeNull();
  act(() => second[3](null, clusterMembers("third", "second")));
  expect(result.current.group?.members).toEqual(summaries.slice(1));
});
