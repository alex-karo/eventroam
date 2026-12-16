import { preserveDates } from "../../changes";
import type { RegressionCaseDefinition } from "../../regression";
import { researchStatus, omittedEventFields } from "../../research";
import { check } from "../../checks";
import { scopeEdition, scopeFixture } from "../scope-fixture";

export const scopeCurrentStableKeyCase: RegressionCaseDefinition = {
  moduleUrl: import.meta.url,
  fixture: scopeFixture(
    "scope-current-stable-key",
    "Check scope current stable key case",
    "current",
    [
      scopeEdition("imported-weekend", 2025, "2026-10-04", "2026-10-05"),
      scopeEdition("second-weekend", 2026, "2026-10-11", "2026-10-12"),
    ],
  ),
  evaluate(context) {
    const { changes, data, report } = context;
    const selected = report.scopeResults.targets.currentOrNextEdition;
    return [
      researchStatus(context, "success"),
      check(
        "research.previousEdition",
        report.scopeResults.targets.previousEdition.status === "not_requested",
      ),
      check(
        "research.currentOrNextEdition",
        selected.status === "resolved" &&
          selected.editionKey === "imported-weekend",
      ),
      check(
        "catalog.imported-weekend.year",
        changes.edition(
          { key: "imported-weekend" },
          "edition_year",
          (year) => year === 2026,
        ),
        "Correct the year on the saved key.",
      ),
      ...preserveDates(changes, "imported-weekend"),
      ...preserveDates(changes, "second-weekend"),
      ...omittedEventFields(data),
    ];
  },
};
