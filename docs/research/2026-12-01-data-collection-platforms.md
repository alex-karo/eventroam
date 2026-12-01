---
type: Research
title: Competitors for agent-built data catalogs
description: How thirteen products and frameworks define a catalog, collect evidence, update records, and expose filtered views.
status: stable
tags: [research, competitors, ingestion]
---

# Competitors for agent-built data catalogs

Kadoa is the closest reference for turning a description into a web collection pipeline. Baserow is the closest for building linked tables and filtered views in a conversation. Both cover enough of the proposed product to serve as comparisons before building a framework. The question for Eventroam is whether an owner can describe how to resolve conflicting sources, keep the same record across updates, and reuse those rules in a second catalog. [Kadoa dataset guide](https://docs.kadoa.com/docs/datasets) · [Baserow schema and view creation](https://baserow.io/user-docs/ai-assistant) · [Eventroam field decisions](../ingestion-process.md#preserve-or-replace-values)

The review on 1 December 2026 used product documentation, public code, and working examples. The database check below measures one published snapshot. Accuracy, operating cost, and the time needed to configure each product still need a shared trial. The [event data competitor study](2026-11-26-event-data-competitors.md) covers suppliers that sell event records or run collection for a customer.

## Closest example of a complete catalog

In Kadoa's jobs example, the owner asks an agent to find source sites and selects which ones to use. A shared, versioned template holds the prompt, typed fields, record key, checks, and schedule. The owner approves samples and creates one workflow per site. The service can deliver the latest records across those workflows in a Snowflake view. A classification field can use categories the owner defines. [Dataset walkthrough](https://docs.kadoa.com/docs/datasets) · [Classification](https://www.kadoa.com/changelog/2025-classify-function)

On each run, Kadoa compares a source's records with its previous results. If the key matches, a changed field counts as an update. A changed key produces a removal and an addition. A festival that changes its ticket URL illustrates why the choice of key matters. Matching two sites that use different URLs for the same edition is a separate test. [Matching rules and change history](https://docs.kadoa.com/docs/change-detection)

Kadoa's World Mining Monitor lets readers filter production figures by commodity and period and inspect company reports. An owner can rebuild the view from the public SQLite snapshot, database builder, and browser interface. Kadoa lists its report extraction and pipeline management code as future additions to that repository. [Live catalog](https://www.kadoa.com/mining) · [Contents of the published repository](https://github.com/kadoa-org/world-mining-monitor/tree/409a9b8dbc05e5a6ceffa1613c45db0f6aaf65e6)

**Evidence in the published data.** Of 19,719 production rows, 19,208 had an HTTP source URL and 12,479 had a nonblank source excerpt. The difference matters to an editor who needs to find the passage behind a number. The query checks whether those fields contain data. Verifying that a passage supports the number requires reading the report. [SQLite snapshot used for the count](https://github.com/kadoa-org/world-mining-monitor/blob/409a9b8dbc05e5a6ceffa1613c45db0f6aaf65e6/public/data/mining.db)

```sql
SELECT count(*) AS records,
       sum(source_url LIKE 'http%') AS with_http_source,
       count(nullif(trim(source_excerpt), '')) AS with_excerpt
FROM production;
```

## Building a database and its views

| Product | What the owner can build | What to check for a catalog |
| --- | --- | --- |
| Baserow | Kuma creates tables, relationships, and filtered views from a request. Agent Builder documents web search, page reading, scheduled runs, and row updates. | Agent Builder lists version 3.0 for self-hosting. The latest public release at review time was 2.4.3. Confirm the deployment version before relying on scheduled agents on your own server. [Kuma](https://baserow.io/user-docs/ai-assistant) · [Agent Builder](https://baserow.io/user-docs/agent-builder) · [Release history](https://github.com/baserow/baserow/releases) |
| Airtable | Omni builds tables and interfaces and edits filters on existing views. A scheduled automation can search the web, produce a list with typed fields, and create or update records. | The owner creates new grid views and defines how to match rows. A Field Agent includes its sources when it uses the web and works on one record at a time. [Omni](https://support.airtable.com/articles/1744327578-Using-Omni-AI-in-Airtable) · [Scheduled trigger](https://support.airtable.com/articles/5624289784-airtable-automation-trigger-at-scheduled-time) · [Structured research results](https://support.airtable.com/articles/6538309955-Airtable-automation-actions%3A-Generate-with-AI) · [Field Agents](https://support.airtable.com/articles/8052242094-using-airtable-ai-in-fields) |
| Clay | Sculptor builds a research table from a request. Scheduled imports can append rows or update an existing row with the same identifier and run its research columns again. | Clay's research guide shows how to ask for a source URL and supporting evidence. Check which identifier each source uses to match existing rows. [Sculptor](https://university.clay.com/docs/sculptor) · [Update settings](https://university.clay.com/docs/table-management-settings) · [Evidence in a research column](https://www.clay.com/guides/how-to-use-claygent-for-prospect-research) |
| Structify | Its published SDK describes a graph with typed properties and named relationships. An owner can select exact, probabilistic, or relationship-based rules for merging entities. The source API shows the URL and location of evidence for an entity. | The current commercial offer starts with a team that builds an application for the customer. Confirm access to the collection API before choosing it for a self-service catalog. [Schema and merge rules](https://structify.readthedocs.io/en/latest/python_client/datasets.html) · [Source records](https://structify.readthedocs.io/en/latest/python_client/backsourcing.html) · [Current offer](https://www.structify.ai/blueprint) |

## Services for finding records and checking for changes

| Service | What a repeat run does | What reaches the catalog |
| --- | --- | --- |
| Exa Websets | A monitor repeats a search with stated criteria. It can add matches or replace the result set. | Items can include references for each selection criterion and enrichment column. The product supplies a table and CSV or API access. Updating a field on an existing festival edition needs a separate identity and update rule. [Product](https://exa.ai/products/websets) · [Monitor API](https://exa.ai/docs/websets/api/monitors/create-a-monitor) · [Item and references](https://exa.ai/docs/websets/api/websets/items/get-an-item) |
| Parallel | A FindAll refresh starts a new search and can exclude known candidates. A separate Snapshot Monitor repeats a research task and compares its output with the previous run. | A monitor event includes the previous output and evidence for the changed fields. The receiving application decides whether to apply the change. This gives a catalog a way to send a disputed date for review. [FindAll refresh](https://docs.parallel.ai/findall-api/features/findall-refresh) · [Snapshot events](https://docs.parallel.ai/monitor-api/quickstart-snapshot#step-3-receive-and-retrieve-events) |
| Diffbot | Its hosted graph combines records from multiple sources. Enhance can revisit a matched entity's source pages and return refreshed facts. | Queries expose linked entities and fact origins. Buyers work with Diffbot's published entity types. Check that they express the necessary domain distinctions, such as a festival series and its annual editions. [Graph construction](https://www.diffbot.com/technology) · [Ontology](https://www.diffbot.com/docs/ontology/) · [Origins in query results](https://www.diffbot.com/products/knowledge-graph/dql/tutorials/quickstart) · [Refresh mode](https://www.diffbot.com/docs/enhance/get#refresh-mode) |

**Cost of collection.** Kadoa quotes a price based on usage. The Exa Websets V2 usage plan charges for compute and search volume, including work on candidates that fail the criteria. Parallel FindAll charges per run and per match, with a further charge for optional enrichment. A trial should record spend on discovery and on checking existing records separately. [Kadoa pricing](https://www.kadoa.com/pricing) · [Websets V2 billing](https://exa.ai/blog/websets-v2) · [FindAll pricing](https://parallel.ai/products/findall)

## Open-source projects and what can be reused

| Project | Reusable part | Work left for the catalog owner |
| --- | --- | --- |
| Enrichable | A self-hosted research sheet finds companies, people, or websites from a prompt. Research cells retain sources and can run again when inputs or prompts change. Users can filter rows and export their view with evidence. | Its agent interface executes one batch per request. An external process must start and continue recurring work. Test custom entity links if the catalog needs more than a sheet. [Sheet operations](https://github.com/context-dot-dev/enrichable/blob/6f6890fddff1f185c7706eeef7151fe4ec6b690f/docs/usage.md) · [Agent execution model](https://github.com/context-dot-dev/enrichable/blob/6f6890fddff1f185c7706eeef7151fe4ec6b690f/docs/mcp.md) |
| DataScout | A description produces a reviewable extraction schema and web queries. For each data point the library checks that its quoted text occurs on the page. It flags possible inconsistencies for review. | Connect these Python stages to persistent records and implement rules for accepting or rejecting changes. A matching quotation still needs to refer to the correct edition. [Tagged release and worked example](https://github.com/tberkane/DataScout/tree/v0.1.0) · [Authors' evaluation](https://aclanthology.org/2025.findings-emnlp.674/) |
| DocETL | A coding-agent skill can draft an editable pipeline. YAML or Python defines processing steps, prompts, and output schemas. The runner can reuse cached model results. | The configuration describes a processing job. The application supplies record identity, publication rules, and reader views. [Authoring workflow](https://github.com/ucbepic/docetl) · [Pipeline format and reruns](https://ucbepic.github.io/docetl/concepts/pipelines/) |
| sift-kg | A model can draft a domain schema in YAML from sample documents. The owner can edit types and allowed relations. The tool links graph facts to source passages, proposes duplicate merges, and provides a browser with filters. | Supply the source documents and add new ones for later runs. JSON, SQLite, and graph exports make the results available to other applications. [Schema, review, and exports](https://github.com/juanceresa/sift-kg/tree/5f353de3f3dc03ba706d3597018b784934a35f31) · [Working graph views](https://juanceresa.github.io/sift-kg/) |
| Neo4j Labs LLM Knowledge Graph Builder | A user can supply a schema or ask the model to propose one, then extract nodes and relationships from files or selected URLs into Neo4j. The app links entities to source passages and lets users inspect the graph and merge duplicate nodes. | Supply web discovery and recurring collection. This is a useful comparison when a separate graph database is part of the deliverable. Neo4j labels the app experimental. [Builder features](https://neo4j.com/developer/genai-ecosystem/llm-graph-builder-features/) · [Repository and project status](https://github.com/neo4j-labs/llm-graph-builder) |

## A comparison for Eventroam

Use the same saved pages in each trial and record where the owner had to write code or resolve a case by hand. Keep open-web discovery as a separate exercise so that all competitors see the same evidence in the update test. Eventroam already uses fixed sources in its ingestion evaluations. [Evaluation guide](../ingestion-evals.md)

1. **Create and query.** Describe a festival series with annual editions, venues, and genres. Give the system two editions and two sites that mention the same edition. Check the record IDs and the result of a filter for outdoor jazz festivals in Portugal in 2027.
2. **Update a disputed fact.** Give the system an organizer's notice that moves the 2027 edition from 12 to 19 June. Keep the old ticket listing and last year's festival page available. A passing result keeps the edition ID, shows 19 June in the calendar, and links the change to the organizer's notice. If that notice later becomes unavailable, the catalog should keep the last supported date and record that the check could not finish.
3. **Move the rules and change the domain.** Export the schema, prompts, update rules, and view definitions. Record which parts an owner can restore in a fresh installation. Then describe a grant program with several calls, applicant countries, and deadlines. Check whether moving a deadline needs a change to the collection engine.

Measure duplicate editions, incorrect overwrites, accepted changes with a supporting passage, manual decisions, setup time, and cost per correct update. These results would help decide whether to build a new framework, extend an open-source project, or configure a hosted product.
