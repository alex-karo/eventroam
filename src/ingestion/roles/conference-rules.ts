/** The assignment gives each owner and the Editor the same conference rules. */
export const conferenceRules = {
  dates:
    "Use the first and last days of the in-person programme, including workshops, tutorials and sprints that belong to this Edition. Exclude stream-only days when selecting the Edition and setting its dates.",
  attendanceMode:
    "Use hybrid when the organizer offers both venue and remote participation. Use in_person for a venue-only event and online_only for a fully remote event. An uploaded recording alone does not establish remote participation.",
  languages:
    "Record the organizer's stated languages of talks as canonical language codes. The website language and programming languages do not establish the language of talks.",
  description:
    "Describe the series in three to five sentences. Give its documented audience, programme format and how people take part. Leave out the Event name, sales claims, dates and topics specific to one Edition.",
  shortDescription:
    "Describe the documented series audience and programme format in one or two sentences. Leave out the Event name, dates and topics specific to one Edition.",
  classification:
    "Assign the conference event type and supported topics and technologies. Use the organizer's main focus or dedicated tracks. A single talk or sponsor does not qualify. General Tech is for a broad cross-industry programme by purpose and audience. Applied AI covers building or integrating AI into products. Routine mentions of AI do not qualify. Preserve supported saved terms. If a main technology has no term or alias, keep its spelling, organizer URL and supporting passage in this Edition's classification check.",
  location:
    "Use the place of this Edition. Confirm the town and country separately from venue details. Another Edition can take place in a different country. Use a matching town point at locality precision when the sources confirm the town and no venue point represents the Edition.",
  tickets:
    "List every observed pass and buyer tier that gives access to a physical venue activity. This includes shorter passes and business, group and concession rates. Keep the pass length, stated tax and purchase conditions with each offer. For the base price, choose the current ordinary individual pass for the full in-person programme. A self-funded personal pass qualifies. Compare its days with all venue days and keep its terms in basePrice.qualification. Use exact for a fixed current price. Use from only for an explicitly advertised starting price. A higher future rate, business tier or limited quantity does not change a fixed current price. Keep fully remote tickets in source evidence only, even when they include live panels, workshops or Q&A. With only remote offers, omit the ticket change and preserve the saved price.",
  "links.tickets":
    "Use the official ticket overview if it includes venue admission. If the pages are separate, use venue registration. Leave the slot empty if the only offer is for a stream. Replace or clear a saved stream-only link when evidence confirms its scope. Missing evidence preserves a saved link.",
};
