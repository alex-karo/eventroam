---
type: Reference
title: IT event taxonomy
description: Current fields, classification rules, and vocabulary for IT conference Editions.
status: stable
tags: [taxonomy, it]
---

# IT event taxonomy

The IT catalog covers conferences, including events about product management, design and testing. An Event identifies the series. Set its home catalog to `it` when you create it. Each Edition has its own terms, talk languages and attendance mode. A series can change its programme or attendance options from year to year.

## Edition fields

| Field | Values | Use |
| --- | --- | --- |
| Event type (`event_type`) | `conference`, when assigned | Use the organizer's description of the main event. |
| Topic (`topic`) | Any of the IT topics below | Select each area that the organizer presents as a main focus or a dedicated track. |
| Technology (`technology`) | Any named technologies from the catalog vocabulary | Select a language, framework, platform, or tool when the conference or a track focuses on it. |
| Talk languages (`languages`) | One or more, when known | Use the languages the organizer gives for talks or tracks. A translated website alone gives no evidence about talks. |
| Attendance mode (`attendanceMode`) | `in_person`, `hybrid`, `online_only`, or `null` | Use the ways a visitor can attend this Edition. |

The writer requires a year, date range and country for publication. Attendance mode, talk languages and classification are optional. The catalog reserves the public path when both the Event and the Edition are public. A rename preserves the previously reserved public paths. [Edition publication rules](../src/catalog/domain/edition-publication.ts) · [Public routing](project-structure.md#routes-and-scope)

WordCamp Europe is a conference about WordPress. Chaos Communication Camp is a camp with talks and workshops. Standalone camps, meetups and hackathons are outside the current intake. A conference can include workshops or a hackathon. [Organizer examples](research/2026-12-01-it-taxonomy-coverage.md#event-type-and-technology)

Use **In person** for venue-only participation and **Hybrid** when attendees can also join live online. A recording alone does not establish live participation. Use **Online only** when the organizer says the Edition takes place entirely online. Leave the mode empty when attendance options are unknown. See the [conference intake rules](ingestion-process.md#it-conference-fields) and [public visibility rules](project-structure.md#routes-and-scope).

## Travel dates and ticket prices

Use the full venue programme for the Edition range, including related in-person workshops and sprints. The base price covers the ordinary individual pass for that programme. Shorter and group passes can appear as venue offers. See [conference ingestion](ingestion-process.md#it-conference-fields) for the selection and price update rules.

## Topics

| Label | Slug | Programme focus |
| --- | --- | --- |
| General Tech | `general-tech` | The technology industry across fields, for audiences in several disciplines |
| Tech Startups | `tech-startups` | Starting and growing technology companies, including scaleups |
| Software Engineering | `software-engineering` | Software development and architecture |
| Cloud & DevOps | `cloud-devops` | Cloud infrastructure, delivery, platform operations, and reliability |
| Data & Databases | `data-databases` | Data engineering, storage, databases, and analytics |
| AI & Machine Learning | `ai-machine-learning` | Artificial intelligence, including machine learning and its use |
| Security | `security` | Protecting applications, infrastructure, and information |
| Testing & QA | `testing-qa` | Software testing, test automation, and quality assurance |
| Product Management | `product-management` | Product discovery, strategy, prioritization, and delivery |
| UX & UI Design | `ux-ui-design` | User research, interaction design, interfaces, and accessibility |
| Engineering Leadership | `engineering-leadership` | Leading engineering teams and organizations |
| Open Source | `open-source` | Developing and maintaining open source projects, including licensing and community management |
| Networks | `networks` | Designing and operating computer networks and internet infrastructure |
| ITSM | `itsm` | Managing IT services, including service desks, service incidents, and changes |
| Documentation | `documentation` | Writing and maintaining technical documentation such as API references and developer guides |
| Agile & Delivery | `agile-delivery` | Agile practices and team processes for planning and delivering software |
| Game Dev | `game-dev` | Video game programming, design, production, and development tools |
| Blockchain & Web3 | `blockchain-web3` | Blockchain networks, cryptocurrencies, smart contracts, and decentralized applications |

Assign a topic or technology from the vocabulary when the organizer's evidence applies to this Edition. Last year's track, a sponsor name or one talk in a general programme does not establish a new focus. Keep the Edition's saved terms when fresh evidence gives no reason to change them. For example, the UXDX EMEA 2026 programme supports both Product Management and UX & UI Design. EuroSTAR identifies software testing as its focus. A visitor can find it under Testing & QA even if the Edition has no technology tag. [UXDX agenda](https://uxdx.com/berlin/2026/agenda/) · [EuroSTAR](https://conference.eurostarsoftwaretesting.com/)

Use **General Tech** when the organizer presents the conference as a gathering across the technology industry. Web Summit brings founders, investors, policymakers and other professions together. Its Lisbon 2026 programme also supports Software Engineering, AI & Machine Learning and Security through dedicated tracks. QCon London has many tracks within software engineering. Track count alone does not establish General Tech. A new Edition can have empty topics when its focus is unknown. [Web Summit audience](https://about.websummit.com/) · [Web Summit programme](https://websummit.com/schedule/date/2026-11-12/page/10/) · [QCon London recap](https://qconlondon.com/recap/mar2026)

### Tech Startups

Assign **Tech Startups** when the organizer names starting or growing technology companies as a main focus of this Edition or announces a dedicated programme on that subject. A dedicated programme must offer talks, panels, or workshops that attendees can book or attend without an invitation or selection. Use the organizer's announcement for this Edition if the full schedule is still in preparation and the announcement establishes the subject and access.

The topic covers testing a business idea, launching a product, finding first customers, raising capital, and entering new markets. Startup pitches, exhibitor lists, investor meetings, and networking alone are insufficient. Add **General Tech** or **Product Management** when the Edition also meets the rule for that topic. Assess a separately listed co-located conference by its own programme. [TechChill 2027](https://www.techchill.co/faq) · [South Summit Madrid 2027](https://www.southsummit.io/content/madrid-what-to-do) · [4YFN 2027 programme tracks](https://www.4yfn.com/call-for-speakers/)

### Narrower topics

| Parent | Topic | Slug | Programme focus |
| --- | --- | --- | --- |
| Software Engineering | Frontend Development | `frontend-development` | Building web interfaces and browser applications |
| Software Engineering | Backend Development | `backend-development` | Building server applications, services, and APIs |
| Software Engineering | Mobile Development | `mobile-development` | Building apps for phones and other mobile devices |
| Software Engineering | Embedded Software | `embedded-software` | Building firmware or software for embedded devices |
| Cloud & DevOps | Platform Engineering | `platform-engineering` | Building and operating internal developer platforms with shared services and self-service tools |
| Cloud & DevOps | SRE & Observability | `sre-observability` | Keeping production services reliable or understanding their behaviour |
| Data & Databases | Data Engineering | `data-engineering` | Building and operating data pipelines for ingestion, streaming, transformation, and quality checks |
| AI & Machine Learning | Machine Learning | `machine-learning` | Learning methods, training, tuning, or evaluating models |
| AI & Machine Learning | Applied AI | `applied-ai` | Integrating models into products or work processes, or evaluating how the resulting application works |

Assign the most specific topics the programme supports. An Edition can have two sibling topics if each has evidence. Save the parent on its own when the evidence supports only that broad topic. Selecting the parent finds Editions with either a direct assignment or a narrower topic. Selecting a child finds only Editions tagged with that child. A language such as JavaScript does not establish frontend or backend. Appdevcon 2026 supports Mobile Development and the Android and iOS technologies. [Appdevcon programme](https://appdevcon.nl/schedule-2026/)

A track on training an embedding model supports Machine Learning. A track on using embeddings in a search product supports Applied AI. An Edition with dedicated tracks in both areas gets both topics. An AI track with no narrower focus can keep the broad AI & Machine Learning topic. A normal classification refresh can make it more specific when the programme supports it. [Examples from conference programmes](research/2026-12-01-it-taxonomy-coverage.md#ai-programmes)

### SRE & Observability

Assign **SRE & Observability** when the organizer names site reliability engineering, observability, or a related practice as a main focus or dedicated track of this Edition. The programme must cover keeping production services reliable or understanding their behaviour. Qualifying subjects include setting service-level objectives, responding to service failures, and using metrics, logs, or traces to detect and diagnose problems. For example, a track on instrumenting production services supports **SRE & Observability**. A track on building self-service tools for developers supports **Platform Engineering**. If the programme supports both topics, assign both. [SREday Warsaw 2027](https://sreday.com/2027-warsaw-q1/) · [DevOpsCon Observability & Reliability track](https://devopscon.io/monitoring-traceability-diagnostics/)

## Technologies and search

IT uses one searchable list for programming languages, platforms, frameworks and tools. The application reads terms and aliases from the [catalog vocabulary](../src/catalog/taxonomy.json). [Vocabulary evidence](research/2026-12-01-it-taxonomy-coverage.md#five-series-check)

| Kind | Terms |
| --- | --- |
| Languages | C#, C++, Go, Java, JavaScript, Kotlin, PHP, Python, Ruby, Rust, SQL, TypeScript |
| Platforms and infrastructure | .NET, Android, AWS, Google Cloud, iOS, Kubernetes, Microsoft Azure, VMware Cloud Foundation |
| Libraries, frameworks, and databases | Angular, PostgreSQL, React |

Use the same canonical term and aliases in ingestion and search. For example, `JS` maps to JavaScript, `Golang` to Go, `K8s` to Kubernetes, `Postgres` to PostgreSQL, and `VCF` to VMware Cloud Foundation. Use distinct slugs for .NET (`dotnet`), C# (`csharp`), and C++ (`cpp`). A platform track supports a language tag only if the organizer also identifies that language as a focus. This applies to .NET and C#, and to iOS and Swift.

The Tech panel offers an approved term as soon as one public IT Edition in discovery uses it. Shared URLs use the term's canonical slug.

A visitor can use a topic or a technology on its own, or combine them for the same Edition. For example, PyCon US 2026 lists a security track and a Spanish-language Python track. Security is a topic, Python is a technology, and Spanish is a talk language. [PyCon US 2026 programme guidance](https://pycon-archive.python.org/2026/speaking/guidelines/)

## Vocabulary updates

Before adding a new IT topic or technology, check organizer sources for at least **five distinct conference series** with an in-person or hybrid Edition. Each series must name the subject as a main focus or give it a dedicated track. Count a series once across years, locations and tour stops. The five series can include conferences that Eventroam has yet to publish. An alias is another name for an approved term and can be added directly.

When a programme or dedicated track focuses on a technology missing from the list, Classification records the organizer's spelling, the source URL and a short passage in the Edition's private check. It assigns the supported terms and finishes the run normally. Review the evidence before adding a term.

After a vocabulary change, [sync the terms](infrastructure.md#local-database-maintenance). A classification-only refresh can tag the current or next Edition and the most recently completed Edition. For an older Edition, use [direct edit](ingestion-tools.md#studio-catalog-assistant) to add the new term to its saved terms.
