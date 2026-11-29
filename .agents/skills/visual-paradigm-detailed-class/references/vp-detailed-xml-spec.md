# Visual Paradigm Detailed Class XML Reference (16.1.1 / CE 17.2)

Reference specification verified directly against Visual Paradigm CE 17.2 (`ImportXML.bat -file` + `ExportXML.bat -simple`) and user-edited `docs/demo/project.xml`.

---

## 1. `<Package>` Model and Container Shape

In `<Models>`, nest member `<Class>` elements directly inside `<Package><ModelChildren>`:

```xml
<Package Abstract="false" BacklogActivityId="0" ConnectToCodeModel="1" DefaultDiagramId_IsNull="true" Documentation_plain=""
  Id="DC2PK00000000001" Leaf="false" Name="Client" PmAuthor="PCM" PmCreateDateTime="2026-11-29T00:30:00.000"
  PmLastModified="2026-11-29T00:30:00.000" Root="false" Visibility="public">
  <ModelChildren>
    <!-- <Class .../> models inside this package -->
  </ModelChildren>
  <MasterView>
    <Package Idref="DC2PS00000000002" Name="Client"/>
  </MasterView>
</Package>
```

In `<Diagrams><ClassDiagram><Shapes>`, nest child `<Class>` shapes inside `<Package><DiagramElementChildren>`:

```xml
<Package Background="rgb(122, 207, 245)" ConnectToPoint="false" ConnectionPointType="2" CoverConnector="false"
  Foreground="rgb(0, 0, 0)" Height="1397" Id="DC2PS00000000002" MetaModelElement="DC2PK00000000001" Model="DC2PK00000000001"
  ModelElementNameAlignment="1" Name="Client" OverrideAppearanceWithStereotypeIcon="true" ParentConnectorDTheta="0.0"
  PresentationOption="4" PrimitiveShapeType="0" RequestDefaultSize="false" RequestFitSize="false" Selectable="true"
  ShowAllocatedFrom="0" ShowAllocatedTo="0" ShowOwnerOption="3" ShowPackageNameStyle="2" ShowStereotypeIconName="0"
  ShowTaggedValues="0" Width="2715" X="115" Y="93" ZOrder="202">
  <ElementFont Color="rgb(0, 0, 0)" Name="Dialog" Size="11" Style="0"/>
  <Line Cap="0" Color="rgb(0, 0, 0)" Transparency="0" Weight="1.0"><Stroke/></Line>
  <FillColor Color="rgb(122, 207, 245)" Style="1" Transparency="0" Type="1"/>
  <DiagramElementChildren>
    <!-- Child <Class ... ZOrder="2, 4, 6..." /> shapes strictly smaller ZOrder than ZOrder="202" -->
  </DiagramElementChildren>
</Package>
```

---

## 2. CRITICAL: `ZOrder` Layering Rule

Visual Paradigm renders shapes in **reverse ZOrder** (lower `ZOrder` paints **in front**, higher `ZOrder` paints **behind**), and `<Package>` shapes have opaque `FillColor Style="1"`.

- Assigning `ZOrder="1"` to `<Package>` and `ZOrder="4+"` to `<Class>` or colliding `<Class>` `ZOrder` with `<Connectors>` causes Visual Paradigm CE to paint the solid cyan package box **on top of** classes, hiding them in exported images.
- **Required disjoint ranges** (compute dynamically from total class count `N`):
  1. Child `<Class>` shapes: **`2, 4, 6, ..., 2*N`**
  2. Container `<Package>` shapes: starting at **`max_cls_z + 100`** (`2*N + 102, 2*N + 104, ...`)
  3. `<Connectors>`: starting at **`max_pkg_z + 100`** (`2*N + 210, 2*N + 212, ...`)

---

## 3. Stereotypes, Operations & `<Caption>` Height Rule

Define each stereotype once directly under `<Models>`:

```xml
<Stereotype Abstract="false" BacklogActivityId="0" BaseType="Class" Documentation_plain="" IconPath_IsNull="true"
  Id="DC2ST00000000001" Leaf="false" Name="Controller" PmAuthor="PCM" PmCreateDateTime="2026-11-29T00:30:00.000"
  PmLastModified="2026-11-29T00:30:00.000" QualityReason_IsNull="true" QualityScore="-1" Root="false"
  UserIDLastNumericValue="0" UserID_IsNull="true" Visibility="public"/>
```

Inside a `<Class>` shape:
- Set **`<Caption Height="34" .../>`** when `<Class>` has a `<Stereotype>` (2-line header: `<<Controller>>` + bold class name). Using `Height="15"` clips and hides the class name completely.
- Set **`<Caption Height="20" .../>`** when `<Class>` has no stereotype.
- Keep `ShowEmptyCompartments="0"`, `ShowOperationsParameters="0"`, `ShowOperationsReturnType="0"` on `<Class>` shape (meaning *Follow Diagram*) paired with `<ClassDiagram ShowAttributeType="1" ShowOperationsParameters="1" ShowOperationsReturnType="1" ShowOperationSignature="true" ShowStereotypes="true" .../>`.

Operation parameters inside `<Class><ModelChildren>`:

```xml
<Operation Abstract="false" BacklogActivityId="0" BodyCondition_IsNull="true" ConnectToCodeModel="1" Documentation_plain=""
  Id="DC2OP0000000001" Leaf="false" Lower_IsNull="true" Name="create" Ordered="false" PmAuthor="PCM"
  PmCreateDateTime="2026-11-29T00:30:00.000" PmLastModified="2026-11-29T00:30:00.000" Query="false"
  ReturnType="Application" ReturnTypeDocumentation_plain="" Scope="instance" Static="false" TypeModifier=""
  Unique="true" Upper_IsNull="true" Visibility="public" Visible="true">
  <ModelChildren>
    <Parameter BacklogActivityId="0" Direction="in" Documentation_plain="" Id="DC2PR0000000001"
      Multiplicity="Unspecified" Name="dto" PmAuthor="PCM" PmCreateDateTime="2026-11-29T00:30:00.000"
      PmLastModified="2026-11-29T00:30:00.000" Type="CreateApplicationDto" TypeModifier=""/>
  </ModelChildren>
</Operation>
```

---

## 4. Plain 2-Ended `Association` (Non-Model Links)

Verified against user-edited `docs/demo/project.xml` (`JobDetailPage <-> JobApplyModal`, `1nCRxEWGAqAC7lyW` / `XnCRxEWGAqAC7lyb`):

- Model (`<ModelRelationshipContainer Name="Association">`):
  - Both `<FromEnd><AssociationEnd>` and `<ToEnd><AssociationEnd>` have:
    `AggregationKind="None"`, `Multiplicity="Unspecified"`, **`Navigable="Navigable"`**
- Diagram shape (`<Connectors><Association>`):
  - **`ShowNavigationArrows="0"`**, `ShowDirection="false"`
  - `HasMultiplicityAShape="false"`, `HasMultiplicityBShape="false"`
  - Renders a clean solid line with zero arrowheads and zero multiplicity text.

For `Model` Entity links (`Assoc`), retain exact `AggregationKind="Composited"` / `"Shared"`, multiplicities, `<MultiplicityARectangle>` / `<MultiplicityBRectangle>`, `<RoleA>` / `<RoleB>`, `HasMultiplicityAShape="true"`, `HasMultiplicityBShape="true"`, and `ShowNavigationArrows="0"`.

For `<Realization>` (interface/protocol implementation only), put the protocol/interface on `EndRelationshipFromMetaModelElement` / `From` and the concrete implementation on `EndRelationshipToMetaModelElement` / `To`; Visual Paradigm draws the dashed hollow triangle at `From`.

For `<Generalization>` (true class/interface `extends` inheritance only), place the model element under `<ModelRelationshipContainer Name="Generalization">` with `From="<parent_model_id>"` and `To="<child_model_id>"`, and `<Generalization From="<parent_shape_id>" To="<child_shape_id>" ...>` under `<Connectors>`; Visual Paradigm draws the solid line with hollow triangle at `From`.

---

## 5. Visual Paradigm CE CLI Execution Rules

When running `ImportXML.bat` / `ExportXML.bat`:
- Working directory (`cwd`) **MUST** be `C:\Program Files\Visual Paradigm CE 17.2\scripts` (batch scripts rely on relative `..\jre\bin\java.exe` and `..\bin`).
- Pass **`-file <path_to_xml>`** to `ImportXML.bat` (not `-xml`).
- `ExportXML.bat -project <vpp> -out <dir> -simple` writes both round-trip `project.xml` and native rendered `<DiagramName>.png` directly into `<dir>`. Always inspect the exported PNG to catch visual ZOrder or clipping issues.

---

## 6. Compact Layout & Routing Lane Budget

To prevent oversized canvases and excessive blank space between neighboring classes:

| Parameter | Value | Purpose |
| :--- | :--- | :--- |
| `Client` / `Backend` mode | `row_pack` | Center each row independently (`gap_x = 68px`, `gap_y = 64px`); prevents wide `<<API>>`/`<<Service>>` boxes from bloating UI/DTO rows |
| `Model` mode | `col_grid` (own widths only) | Keeps diamond/multiplicity labels clear (`gap_x = 80px`, `gap_y = 78px`) without coupling to `Client` widths |
| `AI-Service` mode | `col_grid` (own widths only) | Clean Router/Service/Protocol/Schema matrix (`gap_x = 68px`, `gap_y = 64px`) |
| Package padding | `pkg_pad_x=46`, `pkg_pad_top=56`, `pkg_pad_bot=44` | Fits 2–3 border routing lanes (`>= 13px` clear of boxes) |
| Inter-package gaps | `center_gap=128`, `inter_row_gap=112`, `outer_m=80` | Fits 9–11 highway lanes cleanly without stretching the canvas |
| Adaptive lane merging | `step = 9px`, `min_gap = 8px` | Keeps parallel grid tracks distinct (`5` lanes per intra-package gap) and ensures fast zero-overlap A* convergence |
