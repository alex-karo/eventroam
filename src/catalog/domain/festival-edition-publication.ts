import { defineEditionRules, editionPublicationMinimum } from "./edition-rules";

export const festivalEditionRules = defineEditionRules({
  requiredFields: editionPublicationMinimum,

  requiredFacetGroups: [
    { anyOf: ["event_type"], message: "Festival scope requires event type" },
    {
      anyOf: ["topic", "culture"],
      message: "Festival scope requires topic or culture",
    },
  ],
});
