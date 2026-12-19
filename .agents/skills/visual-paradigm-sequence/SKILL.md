---
name: visual-paradigm-sequence
description: Designs, generates, verifies, and documents Visual Paradigm 16.1.1 Sequence Diagrams (paired Client and Server diagrams plus 1-to-1 numbered Vietnamese scenarios) grounded in TalentPulse Detailed Class diagrams and real codebase execution paths, including BullMQ queues, processors, optimized Activation bars, crisp Stroke borders, and AI-Service flows. Activate when creating or updating module sequence diagrams and interaction scenarios.
---

# Visual Paradigm Sequence Diagram Skill (Client & Server)

Use this skill whenever creating or updating **Sequence Diagrams** (`InteractionDiagram`) and numbered Vietnamese **Scenarios** (`scenario-*.md`) for a TalentPulse workflow.

Follow [visual-paradigm-uml](file:///.agents/skills/visual-paradigm-uml/SKILL.md) for Visual Paradigm CE CLI paths, [visual-paradigm-detailed-class](file:///.agents/skills/visual-paradigm-detailed-class/SKILL.md) for Detailed Class baselines, [anti-ai-writing](file:///.agents/skills/anti-ai-writing/SKILL.md) for scenario prose, and [vp-sequence-xml-spec.md](./references/vp-sequence-xml-spec.md) for XML tag semantics.

For CE 18 sequence numbering and activation scopes, use the rules below and the current `docs/vp/module-chatbot/project.xml` over older reference/builder conventions. In particular, do not apply an older fixed nesting limit or substitute a parent-to-child recursive loop with a dashed self-return.

---

## 1. Two-Diagram Split Architecture Per Workflow

For a full workflow deliverable, build **two** paired sequence diagrams inside `docs/vp/module-<name>/` alongside their Vietnamese scenarios. Respect narrower requests: a scenario-only revision does not regenerate XML/PNG, and a Server redraw does not regenerate Client. If preserving a previous version or producing a comparison, use a new filename suffix and leave the old artifacts untouched.

An existing user-edited sequence XML is the editing baseline, not disposable generator output. If the user protects the first N messages, preserve their IDs, labels, order, geometry, and activations, including relevant references. Patch only the authorized remainder; do not regenerate the whole diagram over those edits. Scope repairs may alter the protected prefix only after a later explicit user request authorizes that change.

1. **Client Sequence (`seq-<workflow>-client.xml` + `seq-<workflow>-client.png` + `scenario-<workflow>-client.md`)**:
   - Initiator on the far left: human `<InteractionActor>` (for example `Candidate`, `HR`, `Admin`).
   - Participants: match the in-scope classes from the `Client` package in `detailed-class-<workflow>.xml` (`*.tsx` UI classes, `<<API>>` clients, `<<DTO>>` interfaces).
   - Rightmost external boundary: **1 single `Server` lifeline** (`InteractionLifeLine`, stereotype `control`), matching `docs/demo/sequence/project.xml`.
   - Seed XML: `docs/demo/sequence/project.xml`.

2. **Server Sequence (`seq-<workflow>-server.xml` + `seq-<workflow>-server.png` + `scenario-<workflow>-server.md`)**:
   - Initiator on the far left: **`Client` lifeline** (`InteractionLifeLine`, stereotype `control`), matching `docs/demo/sequence/server/project.xml`.
   - Participants: match the in-scope classes from the `Backend`, `Model`, and `AI-Service` packages in `detailed-class-<workflow>.xml`, plus required async infrastructure lifelines (such as `BullMQQueue`).
   - Omit `AI-Service` lifelines completely if that workflow does not call FastAPI `ai-service` (for example, interview round scheduling and HR status confirmation).
   - Use an explicit `TypeORMRepository` lifeline when already modeled or requested by the user. It abstracts injected or per-transaction TypeORM repositories, not a new source class. Otherwise retain the existing entity-facing persistence abstraction; do not add arbitrary repository/database boxes.
   - Seed XML: `docs/demo/sequence/server/project.xml`.

---

## 2. Mandatory Pre-Design Code & Detailed-Class Alignment

Before generating XML:

1. **Verify 1-to-1 parity between code, Detailed Class, and Sequence**:
   - Parse `detailed-class-<workflow>.xml` (`Client`, `Backend`, `Model`, `AI-Service`) and inspect real frontend/backend/AI-service files (using [graphify](file:///.agents/skills/graphify/SKILL.md) first, then targeted `Select-String` / `read_file`).
   - **Do not invent classes or calls to force parity.** Omit classes unused by the selected path; separate out-of-scope classes from genuine mismatches with the code. Report genuine mismatches and update the Detailed Class only when the requested scope permits it.
2. **Resolve ambiguities one question at a time (`/grill-me` via `ask_question`)**:
   - Confirm sub-flow boundaries covered (`create`, `findByUser`, `opt` actions like `remindHR` / `withdraw`, `alt` branches like `UserCV` vs `OnlineCV` and `SemanticScorer` fallback).
   - Confirm async dispatch visibility (`BullMQQueue` -> `CVProcessingProcessor`) and right-hand/left-hand boundary style (`Server` vs Controllers on Client; `Client` vs Actor on Server).
   - When one success path is requested, document prerequisites separately, follow only that path, and do not emit `opt` or `alt` fragments. For polling, show the completed poll only when that is the agreed scope. Do not turn the initial `HTTP 202 Accepted` into the result of background processing.
   - For a functional `JOB_SEARCH` success path, honor explicit exclusions of unrelated shared-runtime internals, such as a `Company` read for `jobSourceVersion` or CV matching. Source-grounded does not require every shared implementation operation. Briefly explain the abstraction outside numbered steps; never imply application source was changed.
3. **Preserve `.tsx` suffix on UI lifelines**:
   - Every React page, tab, or modal lifeline derived from a `.tsx` file MUST include `.tsx` (`JobDetailPage.tsx`, `JobApplyModal.tsx`, `AppliedJobsPage.tsx`, `InterviewCalendarTab.tsx`). Correct sample omissions like `RaceResultPage` -> `RaceResultPage.tsx`.

---

## 3. Language & 1-to-1 Scenario Pairing Rules

1. **Diagram message labels must be concise and follow the requested/existing language**:
   - Use Vietnamese for a Vietnamese diagram or when requested: `Gọi`, `Đóng gói DTO`, `Trả về`, `Trả null` for an actual interparticipant null result.
   - Preserve exact identifiers and signatures such as `send()`, `findOne()`, and HTTP paths. Translate descriptive text, not symbols; do not force English labels onto a Vietnamese diagram.
2. **Scenario markdown (`scenario-<workflow>-client.md` / `scenario-<workflow>-server.md`) MUST be Vietnamese, 1-to-1 numbered**:
   - Follow the user's supplied sample, or use `docs/scenario.example.md` as the project prose template. Use one numbered line per call, internal action, or return. Name the caller, receiver, operation, and data as applicable.
   - If Client and Server share one Markdown file, start each section at `1.`. Match both views at the HTTP boundary: request order, methods, paths, response status codes, and payload meaning.
   - When drawing from an existing scenario, use its numbered lines as the source of truth. Bind each line to a single ordered row (sender, receiver, label, message type, Vietnamese text) without merging or skipping steps. When producing both artifacts, use the same ordered rows. Preserve supplied steps verbatim; a wording-only rewrite preserves count, order, numbering, and semantics.
   - Number messages contiguously `1..N` in visual top-down order, never dotted levels. Synchronize the full scenario or only the requested prefix as authorized; do not renumber a protected prefix or touch Client during a Server-only revision. If the requested numbering repair conflicts with protected content, obtain authorization rather than silently changing it.

### 3.0 CE 18 single-level automatic numbering

The current `docs/vp/module-chatbot/project.xml` uses `SequenceNumbering="1"` (Single Level), `SequenceNumberHandling="0"` (Automatic), `ShowSequenceNumbers="true"`, and `_requestRecalculateSequenceNumbers="true"` on `InteractionDiagram`. In CE 18, `SequenceNumbering="0"` means Nested Level, not Single Level. Copy verified values, not guessed enum meanings. Check both message `SequenceNumber` values and rendered vertical order; XML storage order alone is insufficient. Confirm these settings and contiguous numbering survive an import/export round-trip before delivering a diagram.

### 3.1 DTO and schema steps

Show each packaging, reading, or validation interaction as three separate numbered steps: caller sends data to the named DTO/schema, the DTO/schema lifeline performs the operation as a **self-message**, then the resulting data returns to the caller. For example:

1. `CareerProfilePage.tsx -> GenerateCareerProfileCvRequest`: pass template, locale, and profile version.
2. `GenerateCareerProfileCvRequest -> GenerateCareerProfileCvRequest`: `package DTO` into `templateType`, `locale`, and `expectedProfileVersion`.
3. `GenerateCareerProfileCvRequest --> CareerProfilePage.tsx`: return the packaged request.

Use this pattern for request, response, nested approval, and queue payloads where applicable. A TypeScript interface self-message is a **diagram convention**, not a runtime method or validation. Identify the actual validator when present (NestJS `ValidationPipe`, AI client validation function, or FastAPI/Pydantic). Do not invent DTO constructors or methods.

When the user prefers simple packaging prose, follow [scenario-writing](../scenario-writing/SKILL.md): caller -> DTO, self-packaging, DTO -> caller. Put modeling and actual-validation caveats in the preamble, outside numbered steps; do not imply the DTO itself supplies validation absent from source.

### 3.2 Database reads and entity mapping

If a DTO uses persisted data, show the source lookup and entity return **before** packaging the DTO. Without a separate repository lifeline, retain the existing entity-facing abstraction:

1. `OnlineCVsService -> OnlineCV`: `findOne(owned CV, write lock)` through the repository inside the approval transaction.
2. `OnlineCV -> OnlineCV`: `Map locked row to OnlineCV`, including the pending draft in `generationSnapshot`.
3. `OnlineCV --> OnlineCVsService`: return the mapped entity before the service checks the draft.

With an explicit `TypeORMRepository`, show service -> repository, the repository method as a self-message on its overlapping activation, repository -> entity for packaging/hydration when an entity is produced, entity self-packaging, entity -> repository, and repository -> service. The repository method scope spans its entity interaction and result reception, then ends implicitly. Do not bypass the repository on the entity return.

Entity packaging/hydration is a modeling convention, not an invented entity runtime method. Audit relevant reads in the selected path, including nested service reads and reads after writes, subject to the agreed abstraction scope. Preserve ownership filters and transaction/lock semantics. `create()` constructs an entity without persisting it; `save()` persists. A null lookup, `count()`, or `update()` result does not hydrate an entity; do not draw phantom mapping steps. Show a separate read only when source actually performs one.

---

## 4. Strict Diagram Quality & VP XML Rules

### 4.1 Activation Bar Optimization (No Redundant Stacking)

Use the current chatbot XML as the canonical convention; inspect actual activation ownership, references, and geometry rather than imposing every legacy builder attribute:

1. A normal invocation has one primary bar. Avoid redundant parallel/duplicate bars on forwarding calls. Existing `Width="8"` bars use `OverlappingExecutionOccurrence="false"` at the root and `true` for overlapping children.
2. A self-method is drawn **on the child overlapping activation**: both loop endpoints attach to that overlap, with model `FromActivation` and `ToActivation` referring to the child. The parent owns the child in the activation tree. Do not replace this with a from-parent/to-child `Recursive` pattern.
3. The child spans all downstream calls and their returns; it finishes implicitly. Never add a dashed self-return loop (including a `Trả null` loop) merely to close it. Keep explicit interparticipant call/return pairs and route each result to its actual caller scope. A parent must not close before its children finish.
4. Close sequential sibling scopes after their downstream returns and before the next sibling invocation. Allow deeper nesting when real nested invocations or re-entrant callbacks require it; there is no rigid maximum depth of one. Remove only redundant overlaps, not necessary scope.
5. Fire-and-forget asynchronous dispatch does not keep a dispatcher active for the whole worker run. Close its scope after its own work completes. A callback return closes only the callback invocation, not an outer invocation still awaiting completion.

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

For new diagrams, reuse [sequence_diagram_builder.py](./scripts/sequence_diagram_builder.py) (`build_sequence_diagram`, `verify_sequence_with_vp_cli`) and [module_sequence_example.py](./examples/module_sequence_example.py) where compatible with these rules. For user-edited XML, patch the existing document instead of wholesale regeneration. Do not change builder code unless the task requires it.

1. Build XML and scenario `.md`, asserting:
   - Every expected in-scope participant is used (`unused == set()`).
   - The numbered message models and diagram connectors match the scenario count and order. Spot-check sender, receiver, and message type for DTO self-messages, entity hydration, returns, and queue dispatch. Confirm there are no combined fragments when the requested success path has none.
   - Verify interparticipant call/return pairs, implicit self-scope completion, and correct caller/callee scope. Activation model and shape references must resolve to the correct lifeline and lifetime; check ownership, child containment, and absence of orphan/duplicate bars. Do not manufacture self-return arrows to balance scopes.
   - Compare protected prefix IDs, labels, geometry, activations, and unaffected Client content with the pre-edit baseline. Verify single-level automatic settings and top-down contiguous numbers, not just message count.
2. Verify with the installed Visual Paradigm CE CLI from its `scripts` directory. On Linux with CE 18.0 use `/opt/Visual_Paradigm_CE_18.0/scripts`, set `HEADLESS=true`, and invoke the `.sh` scripts with `bash`; on Windows use the corresponding `.bat` scripts.
   - Use a fresh temporary `.vpp` path; leave previous projects/artifacts and the source companion `data.zip` unchanged. Keep the companion available beside XML for import. Import with `ImportXML -project <tmp.vpp> -file <seq.xml>`.
   - Export the native image with `ExportDiagramImage -project <tmp.vpp> -out <exact.png> -diagram "<diag_name>" -type png_with_background`.
   - Round-trip through `ExportXML -project <tmp.vpp> -out <temp_dir> -simple` and compare the exported message numbers, labels, kinds, numbering settings, and activation references against the input.
   - Never pass unquoted `-diagram "*"` in PowerShell, and always pass an exact `.png` file path to `-out` with `-type png_with_background` so background renders solid white.
3. Inspect the exported PNG and high-resolution zoom crops via Pillow + `read_file`:
   - Confirm identical cyan-blue fill (`rgb(122, 207, 245)`) + black `1px` outline on every Activation bar.
   - Confirm clean Robustness icons (`Actor`, `boundary`, `control`, `entity`), zero clipped captions, open arrowheads on `Asynchronous="true"` edges, crisp dashed separators in `alt` boxes, and zero overlap on `[Guard]` or `Self Message` labels.
   - Inspect native-resolution PNG crops of modified areas, especially loop endpoints, activation boundaries, and caption geometry. For large diagrams, include a changed-area crop alongside the full PNG when useful for review.
4. Report exactly what was verified. CLI import/export and image inspection do not prove mouse-editing in the GUI; never claim GUI interaction was tested unless it was. Do not persist temporary verification frameworks. Give **Project -> New -> Project -> Import -> XML...** instructions when needed for handoff.
