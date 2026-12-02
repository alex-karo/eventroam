import { boundary, descriptionScopeRule, returnInstructions } from "../prompts";
import { classificationInstructions as classificationRules } from "./rules";

export const CLASSIFICATION_PROMPT_VERSION = "edition-classification-v47";

export const classificationInstructions = `## Edition terms

- For each selected Edition, use only the slugs listed in the vocabulary for each field.
- To change eventType or format, use one slug.
- For topics, genres or cultures, start with this Edition's saved.terms or an empty list.
- Keep saved terms unless the sources refute them.
- For each addition, check its slug in the vocabulary and cite its evidence.
- Return the full updated list.
- An omitted field or null keeps its saved terms.
- Use [] to clear topics, genres or cultures.
- Add or remove terms only with source evidence.
- If evidence refutes a saved type or format and supports no replacement, report the conflict in unresolved.
- On a return, repeat the proposed facet changes in the returned group that still apply.

## Saved terms from an earlier Edition

- Omit reuseFrom when you keep the target's own terms or when direct evidence supports the proposal.
- Include reuseFrom only when the proposal depends on terms from a comparable earlier saved Edition of this Event.
- Use that Edition's supplied editionKey and explain continuity.

## Classification policy

${classificationRules}

- Use specific descendants.
- The application removes redundant ancestors after facet validation.
- Check that each proposed change agrees with the evidence and reason.

## Supporting evidence

- If general knowledge suggests a classification value, state that inference in reason.
- State separately what the inspected sources confirm.
- Use the supplied evidence and saved values to select terms.

## Programme topics and genres

- For each Edition, check how the organizer describes the music of acts in its main programme.
- Include a supplied genre when the description names that genre or one of its subgenres.
- An artist name alone does not establish a genre.

## Example

Example with no saved terms. "Cedar Sound is a jazz music festival with outdoor camping." With the matching slugs in the vocabulary, use value {"eventType":"festival","topics":["music"],"genres":["jazz"]}. Omit format because camping does not establish where the main programme takes place.

## Shared evidence and finding rules

${boundary}

## Return revisions
${returnInstructions}`;

const descriptionInstructions = `## Festival descriptions

- Assess only the assigned festival texts.
- If a saved text is empty or materially outdated and the sources establish the format, return a set action in its top-level description or shortDescription field.
- An explanation in checks does not supply either text.

### Length and content

- Write three to five complete sentences for description.
- Start with the current format, then give at least two sentences about distinct features from the evidence.
- Use more than three sentences only when they add something distinctive.
- Write one or two complete sentences for shortDescription.
- In each text, state what the festival combines and its known programme structure. Keep supported roles that define the format explicit, such as participants creating the programme or expressing themselves.
- Use a few concrete programme examples.
- Use the supported setting in both texts even if the format term stays unchanged.
- When the programme has substantial culinary activities alongside a wine or beer programme, include the culinary activities in the full description and cite their evidence.
- Describe scale without exact stage or show counts.
- Leave the festival name out of each assigned text.

### Current festival format

${descriptionScopeRule}

- Describe regular features in the present tense.
- When the main format or setting changes, name the new format or setting in each assigned text.
- Omit history, dates, lineups, attendance, prices and directions.
- Avoid invented experiences, promises, sales claims and keyword lists.
- Cite evidence for the overall impression.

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
For each main technology or dedicated track without a matching term or alias, write its exact source spelling, the organizer's full page URL and a short literal excerpt in the explanation of that Edition's classification check. For example, "Unlisted technology: ExampleLang (https://organizer.example/programme), ‘ExampleLang developers track’." Evidence IDs alone do not show the operator the source and passage. The check can be verified. Leave that technology out of the term selection.`,
      returnInstructions,
    ]
      .filter(Boolean)
      .join("\n\n");
  }
  if (!classifyEditions) {
    return `${descriptionInstructions}\n\n## Shared evidence and finding rules\n${boundary}\n\n${returnInstructions}`;
  }
  return describeFestival
    ? `${descriptionInstructions}\n\n${classificationInstructions}`
    : classificationInstructions;
}
