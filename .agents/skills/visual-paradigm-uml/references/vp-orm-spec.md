# Visual Paradigm 16.1.1 ORM / physical ERD reference

Applies to Visual Paradigm PostgreSQL physical ORM diagrams (`ORMDiagram`, `ExporterVersion="16.1.1"`, `Xml_structure="simple"`).

## 1. Template seeding and PostgreSQL dialect

- Seed `<Project ...>` header and `<DataType .../>` entries from [project.xml](file:///d:/Workspace/Fullstack/talentpulse/docs/vp/class-diagram/project.xml), not from raw empty projects. Never overwrite the template file.
- Copy `data.zip` from [docs/vp/data.zip](file:///d:/Workspace/Fullstack/talentpulse/docs/vp/data.zip) into the same folder as the output `orm-<module>.xml`.
- Replace `<OrmInfo DefaultDatabase="1" SupportDatabases="0"/>` in `<ProjectInfo>` with `<OrmInfo DefaultDatabase="256" SupportDatabases="256"/>` (`256` selects the PostgreSQL dialect in Visual Paradigm).
- Keep output files in their corresponding module directory: XML at `docs/vp/module-<name>/orm-<name>.xml` and rendered PNG preview at `docs/images/orm-<name>.png`.

## 2. Source-code and Class-diagram parity

Before authoring any ORM table:

1. Extract every `@Entity` column from `backend/src/**/*.entity.ts` using [extract_typeorm_entities.py](../scripts/extract_typeorm_entities.py).
2. Inspect `backend/src/database/migrations/*.ts` for alterations that tighten or change column definitions relative to entity decorators (for example, `jobs.workingModel` and `jobs.education` altered to `varchar(100)`, and `jobs.salary` stored as `numeric`). Migration constraints and altered column types take precedence over stale entity comments or markdown summaries.
3. Exclude DTOs, service classes, and request/response schemas (such as classes listed in `ai-service/CLASS_DIAGRAM.md`) from ORM tables. In `ai-service`, persistent storage consists only of Qdrant vector collections (`job_vectors`) and LangGraph PostgreSQL checkpoint state (`AgentCheckpointThread`).
4. When a companion module Class diagram (`docs/vp/module-<name>/class-<name>.xml`) exists, keep 1-to-1 parity:
   - Every `ClassName` maps to table `tbl<ClassName>` (`tblUser`, `tblOnlineCV`, `tblPaymentOrder`, `tblInterviewRound`).
   - Column names and order match the Class attribute list (`cattrs == tcols`), using `id` in ORM/Class diagrams for TypeORM's `_id` primary key.

## 3. PostgreSQL column attribute encoding

Each `<DBColumn>` belongs inside `<DBTable><ModelChildren>`. Key XML attributes verified against Visual Paradigm `lib01.jar` (`v/bdm/b.class`) and CLI re-export:

| Kind | `Type` | `Type_internalValue` | `Length` | `Scale` | `UserType` | `IdGenerator` | Display label |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| Primary key | `uuid` | `57` | `0` | `0` | _(omit)_ | `uuid.string` | `uuid` |
| Foreign key | `uuid` | `57` | `0` | `0` | _(omit)_ | `native` | `uuid` |
| Bounded string | `varchar` | `27` | `20`..`500` | `0` | _(omit)_ | `native` | `varchar(n)` |
| Long text | `text` | `34` | `0` | `0` | _(omit)_ | `native` | `text` |
| 32-bit int | `int4` | `9` | `0` | `0` | _(omit)_ | `native` | `int4` |
| 64-bit int | `int8` | `16` | `0` | `0` | _(omit)_ | `native` | `int8` |
| Decimal | `numeric` | `15` | `0` or `12` | `0` | _(omit)_ | `native` | `numeric` / `numeric(12, 0)` |
| Double | `float8` | `6` | `0` | `0` | _(omit)_ | `native` | `float8` |
| Boolean | `bool` | `1` | `0` | `0` | _(omit)_ | _(omit)_ | `bool` |
| Date | `date` | `17` | `0` | `0` | _(omit)_ | `native` | `date` |
| Time | `time` | `19` | `0` | `0` | _(omit)_ | `native` | `time` |
| Timestamp | `timestamp` | `22` | `0` | `0` | _(omit)_ | `native` | `timestamp` |
| Timestamptz | `timestamp($l) with time zone` | `54` | `0` | `0` | _(omit)_ | `native` | `timestamptz` |
| Binary | `bytea` | `23` | `0` | `0` | _(omit)_ | `native` | `bytea` |
| JSONB | `text` | `34` | `0` | `0` | `jsonb` | `native` | `text (jsonb)` |
| Text array | `text` | `34` | `0` | `0` | `text[]` | `native` | `text (text[])` |
| PostGIS point | `text` | `34` | `0` | `0` | `geometry` | `native` | `text (geometry)` |

Column constraint attributes:

- `PrimaryKey="true"` on `id` only, paired with `Nullable="false"` and `IdGenerator="uuid.string"`.
- `Nullable="true"|"false"` matching database schema/migrations (Visual Paradigm renders the `N` badge for `Nullable="true"`).
- `Unique="true"` on unique columns (for example `tblUser.email`, `tblPremiumPackage.code`, `tblCompany.name`, `tblPaymentOrder.orderCode`, `tblInterviewRound.roomId`) so Visual Paradigm draws the red `U` badge.

## 4. Foreign keys, direction, and Crow's Foot multiplicity

Foreign key orientation errors invert Crow's Foot symbols (`1 - N` rendered backwards) and break Visual Paradigm constraint binding. Follow these invariants on every relationship:

1. **Parent on `From`, Child on `To`**:
   - `<DBForeignKey From="<parent_tbl_id>" To="<child_tbl_id>" .../>`
   - Parent holds `<PrimaryKey="true">` column `id`.
   - Child holds the FK column (named `<parent>Id` or explicit role FK such as `userCvId`, `onlineCvId`, `jobId`).
2. **Three-way XML symmetry**:
   - `<DBForeignKey>` lives inside `<ModelRelationshipContainer Name="DBForeignKey"><ModelChildren>` with `MasterView` pointing to the diagram `<DBForeignKey>` connector.
   - Parent `<DBTable>` lists `<FromSimpleRelationships><DBForeignKey Idref="<fk_id>"/></FromSimpleRelationships>`.
   - Child `<DBTable>` lists `<ToSimpleRelationships><DBForeignKey Idref="<fk_id>"/></ToSimpleRelationships>`.
   - Child FK `<DBColumn>` nests `<ForeignKeyConstraints><DBForeignKeyConstraint ForeignKey="<fk_id>" RefColumn="<parent_pk_col_id>" .../></ForeignKeyConstraints>`.
3. **Nullability matches `FromMultiplicity`**:
   - Child FK `Nullable="true"` (`onDelete: 'SET NULL'`, optional link such as `tblOnlineCV.jobId` or `tblUser.companyId`) requires `FromMultiplicity="0..1"` and `OnDelete="Set null"`.
   - Child FK `Nullable="false"` (`NOT NULL` FK such as `tblOnlineCV.userId` or `tblPaymentOrder.userId`) requires `FromMultiplicity="1"` and `OnDelete="Cascade"` (or matching FK rule).
4. **Child `ToMultiplicity`**:
   - Set `ToMultiplicity="0..*"` when parent records can exist with zero child rows (the common case, including `tblUser -> tblOnlineCV`, `tblCompany -> tblJob`, `tblApplication -> tblInterviewRound`).
   - Set `ToMultiplicity="1..*"` only when creation guarantees at least one child row (for example `tblInterviewRound -> tblInterviewParticipant`).

## 5. `DBTable` sizing, styling, and orthogonal routing

Visual Paradigm calculates physical row heights differently from UML class attributes. An undersized `Height` causes Visual Paradigm to auto-expand the box at open time while leaving connectors floating away from the bottom border.

- **Exact box height**:
  - `HEADER_H = 22`
  - `ROW_H = 18`
  - `Height = 22 + 18 * len(cols)`
- **Exact box width**:
  - Reserve horizontal space for column icon (`22px`), column name, gap (`16px`), type/user-type text, and right-margin `U` / `N` badges (`42px`):
    `Width = max(240, 22 + round(max_name * 6.6) + 16 + round(max_type * 6.4) + 42, len(tbl_name) * 7 + 40)`
- **ORM visual styling**:
  - Warm orange tables: `Background="rgb(245, 182, 122)"`, `FillColor Color="rgb(245, 182, 122)" Style="1"`, `ElementFont Name="Dialog" Size="11"`.
  - `<ORMDiagram>` attributes: `ConnectorStyle="1"`, `AlignToGrid="false"`, `_alignColumnProperties="true"`, `_columnConstraintsDisplayOption="2"`, `_pointForeignKeyEndToColumn="false"`, `_showColumnTypes="true"`, `_showColumnUserType="true"`, `_showExtraColumnProperties="true"`.
  - Connector `<DBForeignKey>` attributes: `From="<parent_shape>"`, `To="<child_shape>"`, `ConnectorStyle="Follow Diagram"`, `FromPinType="1"`, `ToPinType="1"`, `UseFromShapeCenter="true"`, `UseToShapeCenter="true"`, `RequestRebuild="false"`, `RequestRebuildFromEnd="false"`, `RequestRebuildToEnd="false"`.
- **Grid layout tip**: Position primary children vertically or horizontally adjacent to hub parents (for example placing `tblOnlineCV` centered directly above `tblUser`) so direct neighbor FKs route cleanly without detour bends, keeping `outer_margin >= 150`, `col_gap >= 180`, and `row_gap >= 165`.

## 6. Automated validation and Visual Paradigm CLI round-trip

Run both structural and Visual Paradigm rendering checks before delivering any ORM XML:

1. Validate ORM XML constraints, FK parity, nullable multiplicity rules, geometry, and optional Class parity:
   ```powershell
   python .agents/skills/visual-paradigm-uml/scripts/audit_vp_orm.py `
     --orm docs/vp/module-payment-premium/orm-payment-premium.xml `
     --class-xml docs/vp/module-payment-premium/class-payment-premium.xml
   ```
2. Verify geometry independently via `vp_ortho_router.py`:
   ```powershell
   python .agents/skills/visual-paradigm-uml/scripts/vp_ortho_router.py `
     --audit-xml docs/vp/module-payment-premium/orm-payment-premium.xml
   ```
3. Run a Visual Paradigm CE CLI round-trip test from `"C:\Program Files\Visual Paradigm CE 17.2\scripts"` (`Push-Location` is required because the batch files execute `pushd ..\bin`):
   ```powershell
   Push-Location "C:\Program Files\Visual Paradigm CE 17.2\scripts"
   $env:HEADLESS = "true"
   cmd /c "ImportXML.bat -project C:\temp\vp_check.vpp -file d:\Workspace\Fullstack\talentpulse\docs\vp\module-payment-premium\orm-payment-premium.xml"
   cmd /c "ExportDiagramImage.bat -project C:\temp\vp_check.vpp -out C:\temp\vp_img -diagram ""*"" -type png"
   cmd /c "ExportXML.bat -project C:\temp\vp_check.vpp -out C:\temp\vp_reexport -simple"
   Pop-Location
   ```
   Inspect the exported PNG with `read_file` to verify that Crow's Foot ends touch table borders flush and constraint badges (`PK`, `FK`, `U`, `N`) do not clip. Check `vp_reexport\project.xml` if debugging how Visual Paradigm interpreted custom properties.
