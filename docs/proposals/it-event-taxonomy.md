---
type: Proposal
title: IT event taxonomy
description: Proposed topics, technologies, attendance, travel dates, and ticket prices for IT conference Editions.
status: draft
tags: [taxonomy, it]
---

# IT event taxonomy

Visitors to `it.eventroam.org` can choose a conference by area of work or by a technology they use. The Event identifies the series and its home catalog, `it`. Give each Edition its own terms. A series can change its programme, talk languages, or attendance options from year to year.

## Edition fields

| Field | Values | Use |
| --- | --- | --- |
| Event type (`event_type`) | Up to one | Start with `conference`. The same field can later hold `meetup`, `hackathon`, or `camp`. |
| Topic (`topic`) | Any of the IT topics below | Select each area that the organizer presents as a main focus or a dedicated track. |
| Technology (`technology`) | Any named technologies from the catalog vocabulary | Select a language, framework, platform, or tool when the conference or a track focuses on it. |
| Talk languages (`languages`) | One or more, when known | Use the languages the organizer gives for talks or tracks. A translated website alone gives no evidence about talks. |
| Attendance mode (`attendanceMode`) | `in_person`, `hybrid`, `online_only`, or `null` | Use the ways a visitor can attend this Edition. The existing `format` field describes the physical setting, such as indoor or open-air. |

Leave a field empty when its value is unknown. A topic or technology list can also be empty when none of the terms apply. These fields are optional for publication. A product, design, or testing programme alone can qualify a conference for the IT catalog.

Use the organizer's description of the main event to select its type. WordCamp Europe is a conference about WordPress and fits the first release. Chaos Communication Camp is a camp with talks and workshops. It fits a later release that includes camps. [Organizer examples](../research/2026-12-01-it-taxonomy-coverage.md#event-type-and-technology)

A null attendance mode means the organizer’s attendance options are unknown. Visitors can see the known attendance on the Edition page and in the preview. This release has no visitor filter for attendance.

Use **In person** when the organizer announces attendance at a venue. Use **Hybrid** when attendees can also join online. A recording after the event gives no evidence of live online attendance. Use **Online only** when the organizer says the Edition takes place entirely online. For this release, skip that Edition during intake and leave it out of public results.

## Travel dates and ticket prices

Use one date range for each Edition. When the organizer gives separate dates for in-person and online attendance, use the first and last days of the in-person programme. Include in-person workshops that are part of the Edition, even if they have separate tickets. A separate online programme cannot extend the range. If attendance is unknown, use the conference dates the organizer announces.

For SmashingConf Amsterdam, the Edition range is 18–21 May 2027. It includes the workshops on the first and last days. Visitors can check the daily schedule on the organizer’s site. [Conference directory research](../research/2026-12-01-it-conference-directories.md#from-a-date-and-country-to-a-seat)

The base price is the price of an ordinary ticket for one person to attend the full in-person programme. Keep the seller's currency. Give the days covered, tax terms and material purchase conditions the organizer states. Supported shorter venue passes and group rates can appear as ticket options. Keep a stream-only offer in the source evidence. If only shorter passes, group rates or a stream price are known, the individual full-programme price is unknown.

## Topics

| Label | Slug | Programme focus |
| --- | --- | --- |
| General Tech | `general-tech` | The technology industry across fields, for audiences in several disciplines |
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

Assign a topic or technology from the vocabulary when the organizer's evidence applies to this Edition. Last year's track, a sponsor name or one talk in a general programme does not establish a new focus. Keep the Edition's saved terms when fresh evidence gives no reason to change them. For example, the UXDX EMEA 2026 programme supports both Product Management and UX & UI Design. EuroSTAR identifies software testing as its focus. A visitor can find it under Testing & QA even if the Edition has no technology tag. [UXDX agenda](https://uxdx.com/berlin/2026/agenda/) · [EuroSTAR](https://conference.eurostarsoftwaretesting.com/)

Use **General Tech** when the organizer presents the conference as a gathering across the technology industry. Web Summit brings founders, investors, policymakers and other professions together. Its Lisbon 2026 programme also supports Software Engineering, AI & Machine Learning and Security through dedicated tracks. QCon London has many tracks within software engineering. Track count alone does not establish General Tech. A new Edition can have empty topics when its focus is unknown. [Web Summit audience](https://about.websummit.com/) · [Web Summit programme](https://websummit.com/schedule/date/2026-11-12/page/10/) · [QCon London recap](https://qconlondon.com/recap/mar2026)

### Narrower topics

| Parent | Topic | Slug | Programme focus |
| --- | --- | --- | --- |
| Software Engineering | Frontend Development | `frontend-development` | Building web interfaces and browser applications |
| Software Engineering | Backend Development | `backend-development` | Building server applications, services, and APIs |
| Software Engineering | Mobile Development | `mobile-development` | Building apps for phones and other mobile devices |
| Software Engineering | Embedded Software | `embedded-software` | Building firmware or software for embedded devices |
| AI & Machine Learning | Machine Learning | `machine-learning` | Learning methods, training, tuning, or evaluating models |
| AI & Machine Learning | Applied AI | `applied-ai` | Integrating models into products or work processes, or evaluating how the resulting application works |

Assign the most specific topics the programme supports. An Edition can have two sibling topics if each has evidence. Save the parent on its own when the evidence supports only that broad topic. Selecting the parent finds Editions with either a direct assignment or a narrower topic. Selecting a child finds only Editions tagged with that child. A language such as JavaScript does not establish frontend or backend. Appdevcon 2026 supports Mobile Development and the Android and iOS technologies. [Appdevcon programme](https://appdevcon.nl/schedule-2026/)

A track on training an embedding model supports Machine Learning. A track on using embeddings in a search product supports Applied AI. An Edition with dedicated tracks in both areas gets both topics. An AI track with no narrower focus can keep the broad AI & Machine Learning topic. A normal classification refresh can make it more specific when the programme supports it. [Examples from conference programmes](../research/2026-12-01-it-taxonomy-coverage.md#ai-programmes)

## Technologies and search

Use one searchable list for programming languages, platforms, frameworks, and tools. Select starter terms by the same five-series rule used for later additions. The group labels below are for reading this proposal. [Evidence for each starter term](../research/2026-12-01-it-taxonomy-coverage.md#five-series-check)

| Kind | Starter terms |
| --- | --- |
| Languages | C#, C++, Go, Java, JavaScript, Kotlin, PHP, Python, Ruby, Rust, SQL, TypeScript |
| Platforms and infrastructure | Android, AWS, Google Cloud, iOS, Kubernetes, Microsoft Azure, VMware Cloud Foundation |
| Libraries, frameworks, and databases | Angular, PostgreSQL, React |

Use the same canonical term and aliases in ingestion and search. For example, `JS` maps to JavaScript, `Golang` to Go, `K8s` to Kubernetes, `Postgres` to PostgreSQL, and `VCF` to VMware Cloud Foundation. Use distinct slugs for C# (`csharp`) and C++ (`cpp`). iOS and Swift describe different things. A platform track supports a language tag only if the organizer also identifies that language as a focus.

The technology picker offers an approved term as soon as one public IT Edition in discovery uses it.

A visitor can use a topic or a technology on its own, or combine them for the same Edition. For example, PyCon US 2026 lists a security track and a Spanish-language Python track. Security is a topic, Python is a technology, and Spanish is a talk language. [PyCon US 2026 programme guidance](https://pycon-archive.python.org/2026/speaking/guidelines/)

## Vocabulary updates

Before adding a new IT topic or technology, check organizer sources for at least **five distinct conference series** with an in-person or hybrid Edition. Each series must name the subject as a main focus or give it a dedicated track. Count a series once across years, locations and tour stops. The five series can include conferences that Eventroam has yet to publish. An alias is another name for an approved term and can be added directly.

When a programme or dedicated track focuses on a technology missing from the list, Classification records the organizer's spelling, the Edition, and the supporting page in the private run report. It assigns the supported terms and finishes the run normally. A sponsor name or an isolated talk does not qualify as a suggestion. The report can distinguish a vocabulary gap from a genuine question about the event.

The operator can keep the first report as evidence and review further examples later. After a vocabulary change, sync the terms. A classification-only refresh can then tag the current or next Edition and the most recently completed Edition. For an older Edition, use the same source and add the canonical term to its saved terms with the existing direct edit. [Taxonomy sync](../infrastructure.md#local-database-maintenance) · [Ingestion design](../../openspec/changes/add-it-conference-ingestion/design.md#architecture)
