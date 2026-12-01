---
name: visual-paradigm-sequence
description: Designs, generates, verifies, and documents Visual Paradigm 16.1.1 Sequence Diagrams (paired Client and Server diagrams plus 1-to-1 numbered Vietnamese scenarios) grounded in TalentPulse Detailed Class diagrams and real codebase execution paths, including BullMQ queues, processors, optimized Activation bars, crisp Stroke borders, and AI-Service flows. Activate when creating or updating module sequence diagrams and interaction scenarios.
---

# Visual Paradigm Sequence Diagram Skill (Client & Server)

Use this skill whenever creating or updating **Sequence Diagrams** (`InteractionDiagram`) and numbered Vietnamese **Scenarios** (`scenario-*.md`) for a TalentPulse workflow.

Follow [visual-paradigm-uml](file:///.agents/skills/visual-paradigm-uml/SKILL.md) for Visual Paradigm CE CLI paths, [visual-paradigm-detailed-class](file:///.agents/skills/visual-paradigm-detailed-class/SKILL.md) for Detailed Class baselines, [anti-ai-writing](file:///.agents/skills/anti-ai-writing/SKILL.md) for scenario prose, and [vp-sequence-xml-spec.md](./references/vp-sequence-xml-spec.md) for XML tag semantics.

---

## 1. Two-Diagram Split Architecture Per Workflow

For every functional workflow (for example, *Candidate Apply* or *HR Review & Interview*), build **two** paired sequence diagrams stored together inside `docs/vp/module-<name>/` alongside their companion Vietnamese scenarios:

1. **Client Sequence (`seq-<workflow>-client.xml` + `seq-<workflow>-client.png` + `scenario-<workflow>-client.md`)**:
   - Initiator on the far left: human `<InteractionActor>` (for example `Candidate`, `HR`, `Admin`).
   - Participants: **exact 1-to-1 match** with the `Client` package in `detailed-class-<workflow>.xml` (`*.tsx` UI classes, `<<API>>` clients, `<<DTO>>` interfaces).
   - Rightmost external boundary: **1 single `Server` lifeline** (`InteractionLifeLine`, stereotype `control`), matching `docs/demo/sequence/project.xml`.
   - Seed XML: `docs/demo/sequence/project.xml`.

2. **Server Sequence (`seq-<workflow>-server.xml` + `seq-<workflow>-server.png` + `scenario-<workflow>-server.md`)**:
   - Initiator on the far left: **`Client` lifeline** (`InteractionLifeLine`, stereotype `control`), matching `docs/demo/sequence/server/project.xml`.
   - Participants: **exact 1-to-1 match** with `Backend`, `Model`, and `AI-Service` packages from `detailed-class-<workflow>.xml`, plus required async infrastructure lifelines (such as `BullMQQueue` for `'cv-processing'` or `'mail-queue'`).
   - Omit `AI-Service` lifelines completely if that workflow does not call FastAPI `ai-service` (for example, interview round scheduling and HR status confirmation).
   - Omit standalone `*Repository` or `Database` boxes unless explicitly modeled in the Detailed Class diagram; NestJS TypeORM services (`@InjectRepository(Entity)`) interact directly with `Model` entities (`Application`, `CVMatchResult`, `Notification`, etc.).
   - Seed XML: `docs/demo/sequence/server/project.xml`.

---

## 2. Mandatory Pre-Design Code & Detailed-Class Alignment

Before generating XML:

1. **Verify 1-to-1 parity between code, Detailed Class, and Sequence**:
   - Parse `detailed-class-<workflow>.xml` (`Client`, `Backend`, `Model`, `AI-Service`) and inspect real frontend/backend/AI-service files (using [graphify](file:///.agents/skills/graphify/SKILL.md) first, then targeted `Select-String` / `read_file`).
   - **Never silently drop or invent classes in a Sequence diagram.** If code audit reveals an invalid link or unused class in the Detailed Class diagram (for example, an AI consent toggle residing on `MyCVPage.tsx` rather than `AppliedJobsPage.tsx`), report the gap and update **both** Detailed Class and Sequence together so they stay 1-to-1 synchronized.
2. **Resolve ambiguities one question at a time (`/grill-me` via `ask_question`)**:
   - Confirm sub-flow boundaries covered (`create`, `findByUser`, `opt` actions like `remindHR` / `withdraw`, `alt` branches like `UserCV` vs `OnlineCV` and `SemanticScorer` fallback).
   - Confirm async dispatch visibility (`BullMQQueue` -> `CVProcessingProcessor`) and right-hand/left-hand boundary style (`Server` vs Controllers on Client; `Client` vs Actor on Server).
3. **Preserve `.tsx` suffix on UI lifelines**:
   - Every React page, tab, or modal lifeline derived from a `.tsx` file MUST include `.tsx` (`JobDetailPage.tsx`, `JobApplyModal.tsx`, `AppliedJobsPage.tsx`, `InterviewCalendarTab.tsx`). Correct sample omissions like `RaceResultPage` -> `RaceResultPage.tsx`.

---

## 3. Language & 1-to-1 Scenario Pairing Rules

1. **Diagram message labels (`SequenceNumber="1..N"`) MUST be concise English**:
   - Actor/User trigger: descriptive action (`Access job detail page`, `Click Apply button`, `Confirm withdraw`).
   - Method calls: exact Self Message signature (`loadJobData()`, `create()`, `handleProcessCV()`, `package & validate DTO`).
   - **Mandatory Entity / Schema Packaging & Persistence Self-Messages (Zero Empty Entity Bars)**: Every active `Model` Entity or `Schema` (`UserCV`, `OnlineCV`, `Job`, `Company`, `User`, `Application`, `Notification`, `CVMatchResult`, `CVProfile`, `JobProfile`, `MatchResponse`) MUST execute a Self Message inside its activation rather than returning immediately on an empty bar:
     - **Queries / Reads**: `Service -> Entity : call` -> `Entity -> Entity : package <Entity>()` -> `Entity -> Service : return`.
     - **Entity Creation / Update before DB Save** (e.g., `repo.create()` then `repo.save()`): FIRST package the entity (`call create()` -> `package <Entity>()` -> `return`), THEN persist (`call save()` -> `save()` -> `return`); for direct atomic `.update()` / `.delete()`, run `update & save()` / `delete()`.
   - Inter-object calls: short `call`, or `POST /applications`, `GET my-applications` across spans to `Server` / `ApplicationsController` / `CVAnalysisRouter`.
   - Returns: `return` (or concise UI/HTTP outcome such as `Render job details`, `return 201 Created`, `return MatchResponse`).
2. **Scenario markdown (`scenario-<workflow>-client.md` / `scenario-<workflow>-server.md`) MUST be Vietnamese, 1-to-1 numbered**:
   - Match the exact numbering and style of `docs/demo/sequence/scenario.md` (`1.`, `2.`, ..., `N.`), plain technical prose following `.agents/rules/anti-ai-writing.md` (zero AI clichés, zero backticks cluttering prose).
   - Always generate both XML and `.md` from the same ordered `RAW_STEPS` structure in Python so step numbers never drift.

---

## 4. Strict Diagram Quality & VP XML Rules

### 4.1 Activation Bar Optimization (No Redundant Stacking)

Fix the over-nested activation stacks seen in `docs/demo/sequence/project.xml`:

1. **One flat bar per normal call (`depth=0`)**: An ordinary incoming request creates a single `Width="8"` bar (`OverlappingExecutionOccurrence="false"`, centered at `cx - 4`).
2. **Nested bar (`depth=1`, `+4px` right) ONLY for `Self Message`**: Create a nested child `<Activation>` (`OverlappingExecutionOccurrence="true"`, `X = cx`) **strictly** when that lifeline calls a `Self Message`. Never nest `depth >= 2` or stack child bars on simple forwarding calls (`Server`, DTO returns without self-calls, or pass-through APIs).
3. **Sequential sibling closure**: Close an active `depth=1` self-call bar cleanly when its downstream return finishes before the next sibling `Self Message` opens on the same lifeline.
4. **Asynchronous dispatch closure**: On async triggers (`Asynchronous="true"`, such as `BullMQQueue -> CVProcessingProcessor`), close the sender's activation bar right after dispatching (`y + 20`) instead of spanning the whole downstream worker run.

### 4.2 `<Stroke />` Requirement & Color Consistency

Visual Paradigm CE 17.2 omits rectangle outlines if `<Line>` has no `<Stroke />` child, making Activation bars appear pale and borderless compared to the Actor bar:

- Always emit `<Line Cap="0" Color="rgb(0, 0, 0)" Transparency="0" Weight="1.0"><Stroke /></Line>` on **every** shape (`Activation`, `InteractionActor`, `InteractionLifeLine`, `CombinedFragment`, `InteractionOperand`) and every `<Message>` connector.
- Verify all `<Activation>` shapes fill `rgb(122, 207, 245)` with `rgb(0, 0, 0)` `1px` border.

### 4.3 CombinedFragments (`opt` / `alt`), Spacing & Collision Prevention

- Use **compact lifeline spacing (`98-148 px` / `2.6-3.9 cm` max center-to-center)**: compute `_compute_lifelines(min_gap=98, max_gap=148)` strictly from header widths so even a `35`-lifeline Server diagram stays readable (~`4100-4400 px` wide) without `6-8 cm` gaps between components.
- Keep 1-hop labels concise (`POST /applications`, `GET my-applications`, `POST remind HR`, `POST withdraw`, `POST /cv/match`) while putting full URLs in the Vietnamese scenario markdown; allow Self Message labels (`Caption Width` = full single-line width, no manual `\n`) to extend cleanly across adjacent inactive dashed lifelines instead of inflating column spacing.
- Enforce `FRAG_PAD_TOP = 64`, `ALT_DIV_PAD = 52`, `FRAG_PAD_BOT = 22` and `left_pad = 125` on internal mid-diagram fragments so `[Guard]` labels sit clearly in open whitespace above arrows and outside vertical bars.
- Place `<Message>` models inside `<ModelRelationshipContainer Name="relationships"><ModelChildren><ModelRelationshipContainer Name="Message"><ModelChildren>`, referenced by `<Idref>` inside `<InteractionOperand><Messages>`.

---

## 5. Generation & Visual Paradigm Verification Workflow

Reuse [sequence_diagram_builder.py](./scripts/sequence_diagram_builder.py) (`build_sequence_diagram`, `verify_sequence_with_vp_cli`) and [module_sequence_example.py](./examples/module_sequence_example.py):

1. Build XML and scenario `.md`, asserting:
   - Every expected class from `detailed-class-<workflow>.xml` is an active participant (`unused == set()`).
   - Exact count parity (`N` XML `<Message>` elements == `N` numbered lines in `scenario-*.md`).
   - `nested_for_self <= self_messages` and zero `depth >= 2` activations.
2. Verify in Visual Paradigm CE 17.2 CLI (run with `cwd="C:\Program Files\Visual Paradigm CE 17.2\scripts"`):
   - Delete stale temporary `.vpp` first.
   - `ImportXML.bat -project <tmp.vpp> -file <seq.xml>` exits `0`.
   - `ExportDiagramImage.bat -project <tmp.vpp> -out <exact.png> -diagram "<diag_name>" -type png_with_background` exits `0`.
   - Never pass unquoted `-diagram "*"` in PowerShell, and always pass an exact `.png` file path to `-out` with `-type png_with_background` so background renders solid white.
3. Inspect the exported PNG and high-resolution zoom crops via Pillow + `read_file`:
   - Confirm identical cyan-blue fill (`rgb(122, 207, 245)`) + black `1px` outline on every Activation bar.
   - Confirm clean Robustness icons (`Actor`, `boundary`, `control`, `entity`), zero clipped captions, open arrowheads on `Asynchronous="true"` edges, crisp dashed separators in `alt` boxes, and zero overlap on `[Guard]` or `Self Message` labels.
4. Remind the user to open XML files in Visual Paradigm via **Project -> New -> Project -> Import -> XML...**.
