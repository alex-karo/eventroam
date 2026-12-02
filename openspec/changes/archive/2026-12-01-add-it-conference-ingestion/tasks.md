# Tasks

Complete the [catalog change](../2026-12-01-add-it-conference-catalog/proposal.md) first. Use its operations and vocabulary throughout these stages.

## 1. Add and refresh one conference through the CLI

- [x] 1.1 Before editing shared prompts, capture the festival baseline on the fixtures, model and settings in the [eval plan](design.md#ingestion-evals). Keep the experiment IDs for comparison.
- [x] 1.2 Pass the CLI add input through the existing Studio workflow endpoint to the Event draft. On refresh, resolve the saved home catalog and field assignment. Pass the catalog to the term and identity lookups and to the publication check in the operation planner. Check the effective catalog and fields in the saved run and report.
- [x] 1.3 Select the common and catalog-specific instructions and checks in the assignment, shared search, roles, Editor and repair. Check that a dates-only request skips unassigned fields and a festival request for an IT-only field fails before the first provider call.
- [x] 1.4 Check CLI add and refresh against a test catalog. Preview a conference, add it with `--apply`, then refresh by the Event ID from the write receipt. Check the IT catalog, Edition and source-backed changes in the report.
- [x] 1.5 Add the [EuroPython 2025 main case](design.md#ingestion-evals). Run it during development and use the report and saved Edition to check each conference rule as it becomes available.

## 2. Other inputs and conference rules

- [x] 2.1 Check direct Studio submission and carry the same add input through the existing batch add tool. After a worker restart, verify that a queued conference creates an IT Event and its run report identifies the submitted note and catalog. Check separately that the existing job reader treats an old string note as a festival submission and that the batch query still shows the note for both formats. Use an IT draft and a legacy festival draft for the [mixed batch checks](proposal.md#acceptance-criteria). Update [ingestion tools](../../../../docs/ingestion-tools.md).
- [x] 2.2 Check catalog selection in the existing early duplicate lookup. Run the same-name festival and conference check from the [acceptance criteria](proposal.md#acceptance-criteria).
- [x] 2.3 Use the catalog vocabulary in IT role replies. Resolve aliases, assign supported topics and record an unlisted technology in the private report. Check that a classification-only refresh can use a newly synced term and preserves the saved attendance mode.
- [x] 2.4 Apply the conference intake rule in General and before create. Check that a known online-only candidate creates no Event or Edition, including when review changes the proposed mode. Check that a normal refresh updates the saved next Edition from `hybrid` to `online_only` when the organizer moves it online. A dates-only refresh skips a saved online-only Edition and leaves its mode unchanged. Unknown attendance and missing labels allow normal publication.
- [x] 2.5 Select the festival-only country checks at context load, in General and in Location. Check that geocoding uses the IT Edition’s country. Run the existing festival conflict and concurrent-update checks. Describe the catalog-specific checks in the [ingestion process](../../../../docs/ingestion-process.md).
- [x] 2.6 Use venue dates for Edition selection and storage when the Edition has a venue. Check the saved travel dates against the programme in the main case.
- [x] 2.7 Use the venue admission rules in Tickets, Links, Editor and repair. Check the full-programme pass, ticket terms and venue registration link against the ticket page in the main case.

## 3. Ingestion acceptance

- [x] 3.1 Run the [EuroPython main case](design.md#ingestion-evals) three times with automated checks on facts and publication. Read the short and full descriptions in the results and compare them with the organizer's programme. Compare the affected festival results with the baseline. Record the experiment IDs and explain failed or incomplete runs. Check the [ingestion acceptance criteria](proposal.md#acceptance-criteria).
- [x] 3.2 Verify selection before attendance and the ticket replacement rule with focused tests. Run the EuroPython case once with the revised price requirements. Inspect the saved price, terms and publication.

The festival baseline uses commit `469e8c31`, `openai/gpt-6-luna` and the default settings. The `it-integrated` run used the same festival fixtures, model and settings. The main rows below count only festival cases.

| Group | Baseline | Integration |
| --- | --- | --- |
| Main | 2/5, `0018eaf0-52a1-4b79-9520-24e017ecabdf` | 2/5, `b0f9e1cc-183b-4b7b-bc42-7b5f4c79da74` |
| Pipeline regressions | 28/32, `a661ec9b-d0b0-4427-a14e-235421fd631a` | 29/32, `853c53c0-f046-4ecd-bbea-f576504c0778` |
| Editor | 9/10, `5462d100-7a33-4bc9-8046-e7f5686627f0` | 10/10, `bf45a66f-2560-4ca4-90b5-2538e364a6b7` |
| Location | 13/13, `175e46cf-c941-4add-a72d-5232f0c072ce` | 13/13, `2cadae41-716f-4355-bb4a-19af4d3bf2da` |
| Reader | 3/3, `a516926b-75fb-4322-b593-0af2e0a6fa90` | 3/3, `1493bc7d-b230-43c9-ae59-76a20c5a791a` |
| Classification | 6/6, `ae25508e-8bf7-4f15-a43a-5a3d456987fd` | 6/6, `da9c44bd-5f66-4616-bdcf-ba8e021435d8` |

Rise and Sziget missed publication in both runs. Roskilde, the ambiguous current Edition, and Wacken add passed on both versions in separate repeat runs. The first Wacken add request did not supply the country filter used in the fixed geocoder fixture. General returned different identity decisions for Harbor Echo on both versions. Clean main reproduced the failed decision in run `c00eadb5-85c3-4fa0-8387-85a60a96ab3b` with the same model request. No Harbor Echo run wrote a change.

EuroPython experiment `df716d2a-4bb6-454e-9e55-1b49adaf3b02` passed three times with the same model and settings. Each attempt passed all 21 checks and published the 2025 Edition in its temporary IT catalog. A manual review confirmed both descriptions against the programme and FAQ, all nine venue prices, the source for the unlisted summits, and the write receipts. The fixed sources do not cover a previous completed Edition, so each report marks research as partial.

In the full run, a Location return dropped the proposed city and country. The Edition stayed a draft. The IT Editor and Location instructions now keep supported locations on a return and allow a confirmed city point. The festival instructions stayed the same. EuroPython passed three times after the change in experiment `ce1561ff-0857-4ae6-a0c9-f1047fd1a25a`. A separate replay of the failed return kept Prague, CZ and the city point. Experiment `6ada08d8-9e48-46ee-9574-0d259c892df1` also passed. Its saved catalog served EuroPython in IT discovery, preview, detail and sitemap. The festival host redirected the detail URL to IT.

With the revised price rules, experiment `d1006691-7c79-43e6-ab3c-feca3c344a33` published the Edition but left out the self-funded terms. The next attempt, `ab2e884f-01bc-4b4d-994c-21a13a8edd93`, stopped at a Reader error before review or write. The final experiment `6bf36c7c-3df4-4586-8f12-6c8cf7a93dae` passed all 20 checks. The published record has one €450 Combined Personal offer for people paying their own way, with the full venue dates and the 27 June sale cutoff. The report confirms the saved ticket source and write receipts.
