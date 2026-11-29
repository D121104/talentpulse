---
name: visual-paradigm-uml
description: Generate, update, route, and validate Visual Paradigm 16.1.1 XML diagrams (Use Case, Class, ORM/ERD) and Chrome-rendered figures grounded in codebase entities and migrations. Activate when creating or updating thesis diagrams, mapping PostgreSQL ORM tables/foreign keys, exporting Visual Paradigm XML, verifying with ImportXML/ExportDiagramImage, or auditing TypeORM entity schemas.
---

# Visual Paradigm UML & ORM workflow

This skill covers building Visual Paradigm 16.1.1 (`Xml_structure="simple"`) XML diagrams (Use Case, Class, and Physical PostgreSQL ORM/ERD) and PNG previews directly from repository code. Never edit `.vpp` binary files as source of truth; generate `.xml` beside its companion `data.zip` and verify layouts visually before handoff.

## Core principles

1. **Ground every model in source code and migrations**:
   - Inspect TypeORM entities (`backend/src/**/*.entity.ts`), `backend/src/database/migrations/*.ts`, `backend/src/app.module.ts`, controllers, and services before modeling. Migration types and constraints take precedence when entities changed over time (for example `jobs.workingModel` and `jobs.education` at `varchar(100)`, or `jobs.salary` as `numeric`).
   - Run [scripts/extract_typeorm_entities.py](./scripts/extract_typeorm_entities.py) to dump verified columns.
   - Distinguish persistent storage from service/DTO helpers: classes in `ai-service/CLASS_DIAGRAM.md` are DTOs and runtime processors, not database tables. Persistent storage in `ai-service` is Qdrant (`job_vectors`) and LangGraph PostgreSQL checkpoint tables (`AgentCheckpointThread`).
2. **Preserve template skeletons and `data.zip`**:
   - Use `docs/vp/class-diagram/project.sample-backup.xml` for Use Case / Class diagrams and [project.xml](file:///d:/Workspace/Fullstack/talentpulse/docs/vp/class-diagram/project.xml) for ORM diagrams (`DefaultDatabase="256"`, `SupportDatabases="256"` for PostgreSQL). Never overwrite templates, and copy [data.zip](file:///d:/Workspace/Fullstack/talentpulse/docs/vp/data.zip) into the output folder.
3. **Apply diagram-specific modeling rules**:
   - **Class diagrams** ([references/vp-xml-spec.md](./references/vp-xml-spec.md)):
     - SQL types (`UUID`, `String`, `Integer`, `Long`, `Float`, `Decimal`, `Boolean`, `Date`, `DateTime`, `Geometry`, `Object`) and `id : UUID` PKs. Light blue `rgb(122, 207, 245)`, `Height = 25 + 15 * len(attrs)`.
     - **Composition vs Aggregation (OMG UML 2.5.1)**: Use `Composited` (filled diamond) for exclusive whole-part ownership with cascading lifecycle dependency (valid for `1..*`, `0..*`, or `0..1` parts, such as `InterviewRound -> InterviewParticipant`, `Application -> ApplicationAiConsentEvent`, `AiChatSession -> AiChatMessage`, `AiChatSession -> AgentCheckpointThread`, `ChatConversation -> ChatMessage`, `Subscriber -> SubscriberSkill`, `User -> CandidateCareerProfile`, `User -> AiCvConsent`, `User -> AiCandidateAssistantConsent`, `Job -> JobIndexOutbox`, `Job -> JobVectorPoint`). Use `Shared` (hollow diamond) for multi-owner transaction entities, soft-deleted standalone assets, or optional `SET NULL` references (`User -> Application`, `User -> PaymentOrder`, `User -> OnlineCV`, `User -> UserCV`, `Company -> Job`, `Application -> InterviewRound`, `AiCvConsent -> AiCvConsentEvent`).
     - **Multiplicity visibility**: Full-system Class diagrams omit multiplicity labels (`Multiplicity="Unspecified"`, showing only diamonds); module Class diagrams render explicit `1`, `0..1`, `0..*`, `1..*` labels with non-overlapping placement rectangles.
   - **ORM / physical ERD diagrams** ([references/vp-orm-spec.md](./references/vp-orm-spec.md)):
     - Map each entity class `EntityName` 1-to-1 to table `tblEntityName` (`tblUser`, `tblOnlineCV`, `tblPaymentOrder`), matching attribute count and column order cleanly. Warm orange `rgb(245, 182, 122)`, `Height = 22 + 18 * len(cols)` so Crow's Foot lines sit flush on table borders in Visual Paradigm.
     - Always orient `<DBForeignKey>` as **`From` = parent table (`1` / `0..1`, PK `id`)** and **`To` = child table (`0..*` / `1..*`, FK column + `<DBForeignKeyConstraint>`)**.
     - Match parent multiplicity to child FK nullability: `Nullable="true"` (`SET NULL`) uses `FromMultiplicity="0..1"`, while `Nullable="false"` uses `FromMultiplicity="1"`. Set `Unique="true"` and `Nullable="true"|"false"` accurately to drive `U` and `N` badges.
   - **Use Case diagrams (OMG UML 2.5.1)** ([references/vp-xml-spec.md](./references/vp-xml-spec.md)):
     - Draw only actor-observable Use Cases (`18.2.4`); keep locks, idempotency checks, cache evictions, and queue dispatches out of ovals.
     - Restrict `<<Include>>` to shared sub-flows (`>= 2` callers or max depth 1); keep VP XML polarity rules (`Extend` and `Generalization` use `From=base/parent -> To=extending/child`).
4. **Prevent diagonal snaps and overlapping lines**:
   - Compute orthogonal `<Points>` via `ZeroOverlapRouter` in [scripts/vp_ortho_router.py](./scripts/vp_ortho_router.py) with endpoints `1px` outside shape borders and spaced ports (`>= 13px`).

## Standard workflow

### Step 1: Audit schema and relationships

```powershell
python .agents/skills/visual-paradigm-uml/scripts/extract_typeorm_entities.py --audit-usage
```

For module diagrams (`docs/vp/module-<name>/`), also cross-check `backend/src/database/migrations/*.ts` and services (`create` / `transaction` blocks) to verify column types, unique indexes, nullability, FK `onDelete` actions, and `1 - 0..*` vs `1 - 1..*` semantics.

### Step 2: Generate XML and SVG preview

- **ORM diagrams**: Read [references/vp-orm-spec.md](./references/vp-orm-spec.md) and reuse helpers from [examples/orm_diagram_template.py](./examples/orm_diagram_template.py) (`col`, `SQL_TYPES`, `extract_orm_header`, `build_orm_diagram`) paired with `ZeroOverlapRouter`. Output XML to `docs/vp/module-<name>/orm-<name>.xml` and preview PNG to `docs/images/orm-<name>.png`.
- **Class diagrams**: Read [references/vp-xml-spec.md](./references/vp-xml-spec.md), match `Height = 25 + 15 * len(attrs)`, and run `ZeroOverlapRouter`.
- **Use Case diagrams**: Reference [examples/usecase_auth_template.py](./examples/usecase_auth_template.py).

### Step 3: Run script audits, Chrome preview, and Visual Paradigm CLI check

1. For ORM diagrams, validate constraints, FK orientation, nullability parity, height formula, and Class parity:
   ```powershell
   python .agents/skills/visual-paradigm-uml/scripts/audit_vp_orm.py `
     --orm docs/vp/module-payment-premium/orm-payment-premium.xml `
     --class-xml docs/vp/module-payment-premium/class-payment-premium.xml
   ```
2. Validate XML IDs and orthogonal routing for any diagram type:
   ```powershell
   python .agents/skills/visual-paradigm-uml/scripts/vp_ortho_router.py --audit-xml <path/to/diagram.xml>
   ```
3. Render headless Chrome PNG previews following [references/chrome-rendering.md](./references/chrome-rendering.md) and inspect them with `read_file`.
4. Verify in Visual Paradigm CE (`C:\Program Files\Visual Paradigm CE 17.2\scripts` with `Push-Location` so `..\bin` resolves):
   ```powershell
   Push-Location "C:\Program Files\Visual Paradigm CE 17.2\scripts"
   $env:HEADLESS = "true"
   cmd /c "ImportXML.bat -project C:\temp\vp_check.vpp -file d:\Workspace\Fullstack\talentpulse\<diagram.xml>"
   cmd /c "ExportDiagramImage.bat -project C:\temp\vp_check.vpp -out C:\temp\vp_img -diagram ""*"" -type png"
   cmd /c "ExportXML.bat -project C:\temp\vp_check.vpp -out C:\temp\vp_reexport -simple"
   Pop-Location
   ```
   Open the exported PNG with `read_file` to verify that connectors attach flush to box borders and badges/multiplicities do not clip.

### Step 4: Handoff instructions for Visual Paradigm import

Always include these import steps for the user:

- Open **Project -> New** first so Visual Paradigm starts from an empty workspace (importing into an open project duplicates shapes with suffix `2`).
- Select **Project -> Import -> XML...** pointing directly to the updated `.xml` file with `data.zip` in the same folder (avoid opening stale legacy `data.zip` or old `.jpg` files directly).
- Do not click Visual Paradigm's Auto Layout button afterward, because it collapses spaced orthogonal tracks and ports.
