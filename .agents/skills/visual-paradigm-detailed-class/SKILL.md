---
name: visual-paradigm-detailed-class
description: Designs, generates, routes, and verifies Visual Paradigm 16.1.1 Detailed Class Diagrams (4-package architecture covering Client .tsx + API + DTO modules, Model exact copy, NestJS MVC Backend, and AI-Service) with zero-overlap orthogonal routing and plain Association connectors. Activate when creating or updating detailed module class diagrams grounded in TalentPulse codebases.
---

# Visual Paradigm Detailed Class Diagram Skill

Use this skill whenever building or updating a **Detailed Class Diagram** (4-package or 3-package view covering UI, APIs, controllers, services, workers, DTOs, AI services, and entities) for a TalentPulse module.

Follow [visual-paradigm-uml](file:///.agents/skills/visual-paradigm-uml/SKILL.md) for base VP environment paths and [vp-detailed-xml-spec.md](./references/vp-detailed-xml-spec.md) for detailed XML tag rules.

---

## 1. Mandatory Pre-Design Alignment

Before generating XML, check scope and clarify ambiguous boundaries with the user (one question at a time via `ask_question` if unresolved):
1. **Package count & functional splitting**:
   - **4 `<Package>` containers** (`Client`, `Model`, `Backend`, `AI-Service`) when the module interacts with Python FastAPI `ai-service` (either boundary endpoints or internal matching/analysis scoring).
   - **3 `<Package>` containers** (`Client`, `Model`, `Backend`) when `ai-service` has zero participation in that workflow.
   - **Split large modules by cohesive user workflow** when a single combined diagram exceeds ~55–60 classes (for example, separating **Candidate Application & AI CV Matching** `[4 packages]` from **HR Review & Interview Scheduling** `[3 packages]`). Each split diagram MUST include only the UI components, frontend DTOs, backend controllers/services/DTOs, AI classes, and `Model` entities (along with exact intra-subset `Composited`/`Shared` associations) that participate in that specific workflow.
2. **Feature scope**: Confirm which sub-flows are included or explicitly excluded (for example, omitting WebRTC room/streaming gateways, or including full scoring logic vs endpoint boundary only inside `AI-Service`).
3. **Codebase verification**: Use [graphify](file:///.agents/skills/graphify/SKILL.md) first, then inspect real source signatures in `frontend/src/`, `backend/src/`, `ai-service/src/`, and the module's existing Entity Class Diagram XML. Never invent unverified UI controls, DTO fields, Spring Boot DAOs, or fake custom hooks.

---

## 2. Package & Class Design Rules (Strict TalentPulse Standards)

### 2.1 `Client` Package (Top-Left Quadrant)
- **File extension required on UI classes**: Every React UI page, tab, or modal class derived from a `.tsx` file MUST keep the `.tsx` suffix (for example: `JobDetailPage.tsx`, `JobApplyModal.tsx`, `CandidateManagementTab.tsx`, `InterviewCalendarTab.tsx`).
- **Inline modals**: By default, keep 1 class per real `.tsx` file and place inline modal UI controls as attributes on the parent `.tsx` class rather than inventing separate `.tsx` files.
- **UI control attribute prefixes (`docs/architecture/project.xml` standard)**:
  - `-tbl... : Table`
  - `-btn... : Button` / `Button[]`
  - `-in... : Input`
  - `-sel... : Select`
  - `-cb... : CheckBox`
  - `-modal... : Modal`
  - `-link... : Link`
- **Model & Frontend DTO state fields**: Include typed state attributes pointing either to `Model` entities (where shared directly, such as `-job : Job`, `-uploadedCvs : UserCV[]`, `-company : Company`) or to real Frontend Request/Response DTOs (`-applications : AppliedJobItem[]`, `-interviews : InterviewRoundItem[]`, `-result : MatchNarrative`).
- **API client modules**: Represent real `frontend/src/lib/*Api.ts` modules with stereotype `<<API>>` without `.tsx` (for example `cvApi`, `applicationsApi`, `employerApi`). Do **not** invent Spring/Next-style wrapper hooks or a fake `ClientController`. Connect `.tsx` -> `<<API>>` -> `Backend` `<<Controller>>`.
- **Frontend Request/Response DTOs (`<<DTO>>`)**: Include exported TypeScript Request/Payload and Response/View interfaces from `frontend/src/lib/*.ts` and `.tsx` modules (for example `CreateUserCVDto`, `CreateApplicationInput`, `AppliedJobItem`, `ApplicationItem`, `AIRankedCandidate`, `HRMatchingAnalysis`, `MatchNarrative`, `CreateInterviewRoundPayload`, `InterviewRoundItem`, `InterviewParticipantItem`, `AiCvMatchingConsentPolicy`, `AiCvMatchingConsent`) in rows beneath `<<API>>`, wired to `.tsx` and `<<API>>` via plain solid `Association` lines (and `<Generalization>` only where TypeScript genuinely declares `extends`).

### 2.2 `Model` Package (Bottom-Left Quadrant)
- **Exact lossless copy**: Copy all entity classes, **every PostgreSQL column attribute** (`-id : UUID`, etc.), and all `Composited` / `Shared` associations with multiplicities (`1`, `0..1`, `0..*`, `1..*`) verbatim from the module's verified Entity Class Diagram (`docs/vp/module-<name>/class-<module>.xml`).
- Never truncate or summarize columns inside `Model`. Audit TypeORM entity files beforehand so zero redundant associations or unrelated entities leak in.

### 2.3 `Backend` Package (Top-Right Quadrant — NestJS MVC + TypeORM)
- Represent actual **NestJS MVC** layers rather than Spring Boot templates:
  - `<<Controller>>`: Exact route handlers from `*.controller.ts` matching HTTP methods used in scope.
  - `<<Service>>`: Business services injecting TypeORM repositories directly via `-xxxRepo : Repository<Entity>` (do **not** invent custom `*Repository` or `JpaRepository` DAO classes when code uses `@InjectRepository(Entity)`).
  - `<<Processor>>`: BullMQ async queue workers (for example `CVProcessingProcessor`, `MailProcessor`).
  - `<<Gateway>>`: Socket.IO / WebSocket realtime gateways (`NotificationsGateway`).
  - `<<Helper>>`: Pure domain policies/state machines (`ApplicationStateMachine`).
  - `<<DTO>>`: Request DTO classes from `backend/src/*/dto/*.ts` with their validated properties.
  - **Compact Cross-Module Services**: External module services (`UsersService`, `JobsService`, `UserCVsService`, `OnlineCVsService`, `NotificationsService`, `MailService`) appear as compact `<<Service>>` boxes showing only the methods invoked by this module.

### 2.4 `AI-Service` Package (Bottom-Right Quadrant — FastAPI Python)
- Represent real FastAPI routers (`<<Router>>`, such as `CVAnalysisRouter`), services (`<<Service>>` `MatchService`, `MatchAnalysisService`), helper modules (`<<Helper>>` `SkillNormalizer`), typing protocols (`<<Protocol>>` `SemanticScorer`, `EmbeddingProvider`), and Pydantic models (`<<Schema>>` `MatchRequest`, `MatchResponse`, `CVProfile`, `JobProfile`, `MatchAnalysisRequest`, `MatchAnalysisResponse`).

---

## 3. Connector Semantics (Plain Associations Only Outside Model & Inheritance)

Unless the user explicitly requests otherwise:
1. **Non-`Model` connectors MUST be plain 2-ended solid `Association` lines without arrowheads**:
   - **Never emit `<Dependency>` dashed open arrows.**
   - **Never set `ShowNavigationArrows="1"` or one-sided navigability on `Client` / `Backend` / `AI-Service` links.**
   - Match the exact VP specification verified in `docs/demo/project.xml`:
     - Model `<Association>`: set **`Navigable="Navigable"`** and **`AggregationKind="None"`** and **`Multiplicity="Unspecified"`** on **BOTH** `<FromEnd>` and `<ToEnd>`.
     - Shape `<Association>`: set **`ShowNavigationArrows="0"`**, `ShowDirection="false"`, `HasMultiplicityAShape="false"`, `HasMultiplicityBShape="false"`.
2. **Preserve `Model` aggregations/compositions**: Keep `AggregationKind="Composited"` (filled diamond) and `AggregationKind="Shared"` (hollow diamond) with explicit multiplicity rectangles (`1`, `0..1`, `0..*`, `1..*`) and `ShowNavigationArrows="0"`.
3. **Inheritance / Realization only where code truly inherits/implements**:
   - Use `<Realization>` (dashed line + hollow triangle) or `<Generalization>` (solid line + hollow triangle) **only** when a class genuinely implements a protocol/interface or subclasses/extends another class or interface in code (for example `EmbeddingSemanticScorer` and `UnavailableSemanticScorer` implementing `<<Protocol>> SemanticScorer`, or `AiCvMatchingConsent` extending `AiCvMatchingConsentPolicy`).

---

## 4. Layout, VP XML Pitfalls & Verification Workflow

Read [vp-detailed-xml-spec.md](./references/vp-detailed-xml-spec.md) for XML tag details and reuse [detailed_class_builder.py](./scripts/detailed_class_builder.py) (`load_model_xml`, `PackageGridRouter`, `place_mult_rect`, `audit_detailed_xml`, `verify_with_vp_cli`) alongside [module_application_split_example.py](./examples/module_application_split_example.py) (4-package + 3-package split pattern) or [module_application_example.py](./examples/module_application_example.py), which enforce:
- **Disjoint `ZOrder` bands** (`Class`: `2..2N`, `Package`: `2N+100..`, `Connectors`: `2N+300..`) so opaque cyan `<Package>` containers never cover nested `<Class>` shapes.
- **Dynamic `<Caption>` heights** (`34` for stereotyped classes, `20` for plain classes) so line 2 class names never clip behind stereotypes.
- **Compact 2x2 / 3-Package Layout & Anti-Sprawl Rules**:
  - **Independent package sizing**: Never share global column widths across `Client` and `Model` (or `Backend` and `AI-Service`). Use per-row packing (`row_pack`) in `Client` and `Backend` so a wide `<<API>>` or `<<Service>>` box never forces giant horizontal gaps between neighboring UI `.tsx` or `Model` boxes, and cap wide `<<API>>` classes at ~2 per row.
  - **Tight spacing targets** (keeps a 30–50 class diagram near `~3500–4200px` wide/tall instead of sprawling past `5000px+`):
    - `Client` / `Backend` / `AI-Service`: `gap_x = 68px`, `gap_y = 64px` (5 routing lanes at `step = 9px` between boxes).
    - `Model`: `gap_x = 80px`, `gap_y = 78px` (room for diamonds and multiplicity labels `1`, `0..1`, `0..*`).
    - Package padding & inter-package highways: `outer_m = 80px`, `pkg_pad_x = 46px`, `pkg_pad_top = 56px`, `pkg_pad_bot = 44px`, `center_gap = 128px`, `inter_row_gap = 112px`.
  - **3-package balance**: When omitting `AI-Service`, keep `Backend` rows tightly packed (`gap_y = 64px`) instead of inflating vertical row gaps to match `Client + Model` height.
  - **Intra-package routing**: Use A* grid penalties so internal package connectors stay inside their package borders (`0` roof-looping connectors) and adjacent parallel lanes stay `>= 8px` apart.

### Mandatory Verification Steps
After running a module generator script (following [module_application_split_example.py](./examples/module_application_split_example.py) and `audit_detailed_xml` / `verify_with_vp_cli`):
1. Confirm geometry/XML audit prints: `non_ortho=0`, `box_hits=0`, `u_turns=0`, `col_overlaps=0`, `min_port_gap >= 12`.
2. Confirm exported PNG dimensions and visual spacing remain compact (no multi-hundred-pixel gaps between neighboring boxes in the same row/column).
3. Confirm Visual Paradigm CE CLI round-trip exits cleanly (`Import=0 Export=0`) using `ImportXML.bat -file` and `ExportXML.bat -simple` with `cwd="C:\Program Files\Visual Paradigm CE 17.2\scripts"`.
4. Inspect the actual **Visual Paradigm native exported PNG** (and high-resolution zoomed crops of each quadrant via Pillow + `read_file`) to confirm zero hidden classes, zero clipped text, `.tsx` UI names, and straight non-arrow `Association` wires.
5. Remind the user to open via `Project -> New -> Project -> Import -> XML...` without clicking **Auto Layout**.
