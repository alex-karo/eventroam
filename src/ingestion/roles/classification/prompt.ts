import { boundary, descriptionScopeRule, returnInstructions } from "../prompts";
import {
  classificationInstructions as classificationRules,
  programmeSettingRule,
} from "./rules";

export const CLASSIFICATION_PROMPT_VERSION = "edition-classification-v64";

const termFinding = `Compare the resulting terms, including saved terms, with all applicable literal passages and their context. Include material terms that clearly match the assigned vocabulary. If you omit a classification change, explain in the classification check what the passages establish.`;

const descriptionFinding = `Check each assigned text against the applicable literal passages and their context. Include the features that define the current programme within the length of that text. If you omit a text, explain in its check what the evidence establishes about the current format and why the saved value can stay as it is.`;

export const classificationInstructions = `## Edition terms

- For each selected Edition, use only the slugs listed in the vocabulary for each field.
- To change eventType or format, use one slug.
- For topics, genres or cultures, start with this Edition's saved.terms or an empty list.
- Keep saved terms unless the sources refute them.
- Return the full updated list.
- An omitted field or null keeps its saved terms.
- Use [] to clear topics, genres or cultures.
- Check eventType first. Read the identity and classification passages for the organizer's stated type. Use it when the selected Edition of the same Event is confirmed and sources show no change of type. A statement that gives the same type to several distinct Events applies to each Event it identifies. Cite the passage that states the type. Set eventType even if the detailed programme or setting is unknown.
- Select the matching format when official evidence identifies the main programme setting. An official source that describes the selected festival as outdoors supports open-air if stronger evidence gives no different setting. When both enclosed indoor and open-air settings host substantial parts and neither is primary, select the matching mixed format from the vocabulary. A null value keeps the saved format.
- Add or remove terms only with source evidence. Check that the actual returned values include each term you give as a supported change in your reason. An unknown facet leaves other supported facets in place.
- For a previous Edition, use passages that cover that Edition, including a dated official recap. Use the recap title and context for the event type or a substantial activity it names. Use programme evidence for the main setting.
- If evidence refutes a saved type or format and supports no replacement, report the conflict in unresolved.
- On a return, repeat the proposed facet changes in the returned group that still apply.
- ${termFinding}

## Saved terms from an earlier Edition

- Omit reuseFrom when you keep the target's own terms or when direct evidence supports the proposal.
- Include reuseFrom only when the proposal depends on terms from a comparable earlier saved Edition of this Event.
- Use that Edition's supplied editionKey and explain continuity.

## Classification policy

${classificationRules}
${programmeSettingRule}

- Use specific descendants.

## Programme topics and genres

- After setting the type and format, check whether a substantial programme activity supports a topic. For an announced Edition without a detailed programme, use the organizer's current recurring programme when the continuity rules apply. If the recurring programme explicitly includes music, include the music topic even if the new lineup is not published. A generic mention of entertainment does not establish music.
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
- ${descriptionFinding}

### Length and content

- Start description with the current format, then explain distinct features supported by the evidence. Aim for three to five sentences when the evidence supports that detail. A shorter complete text can pass if it includes the features that define the format.
- Write one or two complete sentences for shortDescription.
- In each text, state the documented programme and how its activities fit together when several are supported. Keep roles that define the format explicit, such as participants creating the programme or expressing themselves.
- Use a few concrete programme examples.
- Include the main programme setting in both texts when the sources establish it. Leave an unknown setting out of the public copy. Put evidence gaps in the check explanation.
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
        `Write each assigned description from the organizer's stated audience and documented programme format. Describe what participants do. Omit the Event name in both texts. Use the current programme as an example without claiming that every year has the same tracks or schedule.
Check the scope of each claim in both texts. Use statements about experience level, eligibility or access only for the activity or audience named in the source. Keep limits such as past workshops or selected sessions. On a return, remove an unsupported detail or limit it to what the source states. Keep an accurate, shorter description when the remaining facts establish the format.
When a saved text is empty or materially outdated and the evidence establishes the format, set that text. Omit a field when no useful description is supported. Clear a saved text only when affirmative evidence makes it misleading and no accurate replacement is available.
${descriptionFinding}`,
      classifyEditions &&
        `Match the supplied eventType, topics and technologies. Preserve punctuation in names such as C# and C++. A null facet preserves its saved terms. Include supported saved terms when replacing that facet. Use current Edition evidence for new terms.
For each main technology without a matching term or alias, including the technology named by a dedicated track, write its exact source spelling, the organizer's full page URL and a short literal excerpt in the explanation of that Edition's classification check. For example, "Unlisted technology: ExampleLang (https://organizer.example/programme), ‘ExampleLang developers track’." Use a short entry for each unlisted technology within the check. The check can be verified. Leave that technology out of the term selection.
${termFinding}`,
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
