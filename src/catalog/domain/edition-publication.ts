import { defineEditionRules, editionPublicationMinimum } from "./edition-rules";
import { festivalEditionRules } from "./festival-edition-publication";
import { fullProgrammePrice } from "./price";
import type { HomeScope } from "./vocabulary";

const itEditionRules = defineEditionRules({
  requiredFields: editionPublicationMinimum,
  requiredFacetGroups: [],
  basePrice: fullProgrammePrice,
});

export function editionRulesFor(homeScope: HomeScope | null) {
  return homeScope === "it" ? itEditionRules : festivalEditionRules;
}
