import { boundary, descriptionScopeRule, returnInstructions } from "../prompts";
import {
  classificationInstructions as classificationRules,
  programmeSettingRule,
} from "./rules";

export const CLASSIFICATION_PROMPT_VERSION = "edition-classification-v51";

export const classificationInstructions = `## Edition terms

- For each selected Edition, use only the slugs listed in the vocabulary for each field.
- To change eventType or format, use one slug.
- For topics, genres or cultures, start with this Edition's saved.terms or an empty list.
- Keep saved terms unless the sources refute them.
- Return the full updated list.
- An omitted field or null keeps its saved terms.
- Use [] to clear topics, genres or cultures.
- Add or remove terms only with source evidence. Check the actual returned values against the vocabulary and your reasons. Remove any new activity from the term list if the evidence does not establish it. An unknown setting leaves the format open without blocking an evidenced eventType or topic.
- If evidence refutes a saved type or format and supports no replacement, report the conflict in unresolved.
- On a return, repeat the proposed facet changes in the returned group that still apply.

## Saved terms from an earlier Edition

- Omit reuseFrom when you keep the target's own terms or when direct evidence supports the proposal.
- Include reuseFrom only when the proposal depends on terms from a comparable earlier saved Edition of this Event.
- Use that Edition's supplied editionKey and explain continuity.

## Classification policy

${classificationRules}
${programmeSettingRule}

- Use specific descendants.

## Programme topics and genres

- If evidence establishes a music programme for the Edition, check how the organizer describes its acts. A generic mention of entertainment is insufficient to add live music.
- Include a supplied genre when the description names that genre or one of its subgenres.
- An artist name alone does not establish a genre.

## Shared evidence and finding rules

${boundary}

## Return revisions
${returnInstructions}`;

const descriptionInstructions = `## Festival descriptions

- Assess only the assigned festival texts.
- If a saved text is empty or materially outdated and the sources establish the format, return a set action in its top-level description or shortDescription field.
- An explanation in checks does not supply either text.

### Length and content

- Start description with the current format, then explain distinct features supported by the evidence. Aim for three to five sentences when the evidence supports that detail. A shorter complete text can pass if it includes the features that define the format.
- Write one or two complete sentences for shortDescription.
- In each text, state the documented programme and how its activities fit together when several are supported. Keep roles that define the format explicit, such as participants creating the programme or expressing themselves.
- Use a few concrete programme examples.
- State the confirmed main-programme setting in both texts even if the format term stays unchanged.
- In the full text, include each independent part of the programme that is necessary to understand the format. Name central genres and activities when they distinguish the programme, and cite the evidence for each. Check the source actually supports each example for the current format.
- Leave the festival name out of each assigned text.

### Current festival format

${descriptionScopeRule}

- Describe regular features in the present tense.
- Omit dates, lineups, attendance, prices and directions.
- Before returning either text, check each activity in the actual text against the evidence. Remove unconfirmed activities, promises, sales claims and keyword lists.
- Cite evidence for the description.

### Omit or clear a description

- Omit a field if the saved text still fits or no useful text can be written.
- Clear saved text only if evidence makes it materially misleading and no supported replacement is available.`;

export function getClassificationInstructions(
  describeFestival: boolean,
  classifyEditions = true,
  conference = false,
) {
  if (conference) {
    return [
      boundary,
      describeFestival &&
        "Write each assigned description from the organizer’s stated audience and documented programme format. Describe what participants do. Use the current programme as an example without claiming that every year has the same tracks or schedule. Omit a field when no useful description is supported. Clear a saved text only when affirmative evidence makes it misleading and no accurate replacement is available.",
      classifyEditions &&
        `Match the supplied eventType, topics and technologies. Preserve punctuation in names such as C# and C++. A null facet preserves its saved terms. Include supported saved terms when replacing that facet. Use current Edition evidence for new terms.
For each main technology without a matching term or alias, including the technology named by a dedicated track, write its exact source spelling, the organizer's full page URL and a short literal excerpt in the explanation of that Edition's classification check. For example, "Unlisted technology: ExampleLang (https://organizer.example/programme), ‘ExampleLang developers track’." Use a short entry for each unlisted technology within the check. The check can be verified. Leave that technology out of the term selection.`,
      returnInstructions,
    ]
      .filter(Boolean)
      .join("\n\n");
  }
  if (!classifyEditions) {
    return `${descriptionInstructions}\n\n${programmeSettingRule}\n\n## Shared evidence and finding rules\n${boundary}\n\n${returnInstructions}`;
  }
  return describeFestival
    ? `${descriptionInstructions}\n\n${classificationInstructions}`
    : classificationInstructions;
}
