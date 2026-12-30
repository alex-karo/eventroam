# Eventroam

Eventroam helps visitors find festivals and IT conferences. The catalog owner uses published sources to check and update event information.

## Language

### Events and editions

**Event** — The series that connects all **Editions** of a festival or conference. For example, Web Summit is an **Event** and Web Summit Lisbon 2027 is one **Edition**.

**Edition** — One occurrence of an **Event**. Two **Editions** can take place in the same year, and one **Edition** can span several weekends.

**Edition key** — The stable identifier of an **Edition** within its **Event**. A correction to the dates or year leaves the key unchanged.

**Catalog** — A collection of **Events** and their **Editions**. Eventroam has two catalogs, Festivals and IT.

**Home catalog** — The **Catalog** an **Event** belongs to. All its **Editions** share that catalog.

**Event alias** — Another name for the same **Event**.

**Public URL alias** — A public address reserved for an **Event** or **Edition**. After a rename, the old address still leads to the same record while it is visible.

### Publication and discovery

**Publication state** — The state of an **Event** or **Edition** in the catalog. Each record can be a draft, published, or withdrawn.

**Public visibility** — Whether visitors can open an **Event** or **Edition** on its public site. For example, the IT catalog hides an online-only **Edition** even if it is published.

**Discovery** — The list and map where visitors find **Editions** that match their filters. A cancelled **Edition** can still appear in the history of an **Event** after it leaves discovery.

**Edition preview** — A short summary of one **Edition** that a visitor opens from the list or map.

**Schedule status** — Whether an **Edition** is announced, scheduled, postponed, or cancelled. A scheduled **Edition** can have provisional dates.

**Date state** — How certain the dates of an **Edition** are. The dates can be unknown, provisional, or confirmed.

**Attendance mode** — The ways people can attend an IT **Edition** are in person, online only, or both (hybrid). A recording alone does not make an **Edition** hybrid.

### Classification and admission

**Taxonomy** — The vocabulary a catalog uses to classify **Editions**. It groups **Terms** by **Facet** and can organize them into broader and narrower terms.

**Facet** — One aspect of an **Edition**, such as music genre, topic, or technology.

**Term** — A named choice within a **Facet**. For example, JavaScript is a **Term** in the technology **Facet**.

**Ticket offer** — An admission option for an **Edition**, such as a day ticket or a group pass. Its terms or availability can be known even when its price is unknown.

**Base price** — The main admission price shown for an **Edition**. For IT conferences it covers one ordinary individual pass for the full venue programme, so a group discount alone cannot establish it.

### Ingestion and evidence

**Ingestion** — The process of checking sources, proposing facts, and validating changes for one **Event** and its **Editions**.

**Add** — An **Ingestion** request to create a new **Event**. A match with a saved **Event** can end the request without a change.

**Refresh** — An **Ingestion** request to check a saved **Event**. It can update existing **Editions** or add a new **Edition** to the same **Event**.

**Refresh scope** — The fields and targets that a **Refresh** covers. A request can cover the **Event** itself, selected **Editions**, or both.

**Current or next Edition** — The **Edition** in progress through its last local day, or the nearest announced future **Edition** if none is in progress. A cancellation or a postponement without new dates rules out that **Edition**.

**Latest completed Edition** — The most recent **Edition** that sources show took place. Past dates alone do not establish that it happened.

**Source** — A page consulted to check a fact about an **Event** or **Edition**, such as an organizer's announcement or a ticket seller's offer.

**Evidence** — An exact passage from a **Source**, with the context needed to interpret it. A passage can support a proposed fact or reveal a conflict.

**Field decision** — A proposal to set, keep, or clear a value, with its reason and any supporting **Evidence**.

**Catalog change** — An update that the catalog has saved. A **Field decision** can result in no change.

### Runs and jobs

**Ingestion run** — One attempt to process an **Add** or **Refresh** request. A run can start directly or from an **Ingestion job**.

**Ingestion job** — One queued request for an **Event**. If work starts again after an interruption, the same job can have several **Ingestion runs**.

**Batch** — A group of **Ingestion jobs** submitted together. All jobs in a batch use the same operation, either **Add** or **Refresh**.

**Ingestion preview** — An **Ingestion run** that reports proposed changes without saving them to the catalog.

**Apply run** — An **Ingestion run** authorized to save validated changes. It checks sources again, so the result can differ from an earlier **Ingestion preview**.
