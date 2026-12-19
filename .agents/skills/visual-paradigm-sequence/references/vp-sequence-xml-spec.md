# Visual Paradigm Sequence Diagram XML Reference (16.1.1 / CE 17.2)

Reference specification verified directly against Visual Paradigm CE 17.2 (`ImportXML.bat`, `ExportDiagramImage.bat -type png_with_background`, `ExportXML.bat -simple`) and sample files `docs/demo/sequence/project.xml` (Client) and `docs/demo/sequence/server/project.xml` (Server).

---

## 1. Model Hierarchy Inside `<Models>`

1. **DataTypes & Stereotypes**: Preserve base `<DataType>` definitions and the three sequence robustness `<Stereotype>` definitions directly under `<Models>`:
   - `control`: `Id="y5IwibmA0vG2mwxX"` (circle with arrow)
   - `boundary`: `Id="2cYwibmA0vG2mwxl"` (circle with left T-bar)
   - `entity`: `Id="nYHIibmA0vG2mw1j"` (circle with underline)

2. **`<Frame>` Container**:
   - Place all participants and fragments inside `<Frame Type="sd" BaseY="40" Id="..." Name="<diagram-name>"><ModelChildren>`:
     - `<InteractionActor>`: ONLY for human actors on **Client** sequence diagrams (`Candidate`, `HR`, `Admin`). Leave `<InteractionActor>` free of manual `<Activations>` elements; Visual Paradigm renders its actor lifeline automatically.
     - `<InteractionLifeLine>`: For every class/interface/queue participant (`.tsx` UI classes, `<<API>>`, `<<Controller>>`, `<<Service>>`, `<<Helper>>`, `<<Processor>>`, `<<Router>>`, `<<Protocol>>`, `<<Schema>>`, `<<DTO>>`, `Model` entities, `Client`, `Server`, `BullMQQueue`), with `<Stereotypes><Stereotype Idref="..." Name="boundary|control|entity"/></Stereotypes>` and `<Activations>`.
     - `<CombinedFragment OperatorKind="opt|alt|loop">`: Must list `<CoveredLifeLines>` (`InteractionActor` / `InteractionLifeLine` `Idref`s spanning its width) and `<ModelChildren>` holding 1 or more `<InteractionOperand>` elements.

3. **Critical Container for `<Message>` Models**:
   - Full `<Message SequenceNumber="1..N" ...>` definitions MUST live under:
     `<Models><ModelRelationshipContainer Name="relationships"><ModelChildren><ModelRelationshipContainer Name="Message"><ModelChildren>`
   - Inside `<CombinedFragment><ModelChildren><InteractionOperand><Messages>`, reference those messages ONLY by `<Message Idref="..." Name="..."/>`. Putting full `<Message SequenceNumber="...">` elements directly inside `<Frame>` breaks VP relationship indexing.

4. **`<ActionType>` Variants & Asynchronous Arrows**:
   - Standard synchronous call: `Type="Message"`, `Asynchronous="false"`, omit `<ActionType>` (or `ActionTypeSend Asynchronous="false"`).
   - Return reply (dashed arrow): `Type="Message"`, `<ActionType><ActionTypeReturn .../></ActionType>`.
   - Self-invocation: `Type="Self Message"`, `EndRelationshipFromMetaModelElement == EndRelationshipToMetaModelElement`, `FromActivation == ToActivation` (pointing to the depth-1 child activation).
   - Asynchronous dispatch (e.g., `BullMQQueue -> Processor`, open stick arrowhead): `Type="Message"`, **`Asynchronous="true"`**, and `<ActionType><ActionTypeSend Asynchronous="true" .../></ActionType>`.

---

## 2. CRITICAL: `<Stroke />` Inside `<Line>` and `<Activation>` Styling

Visual Paradigm CE 17.2 requires a `<Stroke />` child element inside `<Line>`:

```xml
<Line Cap="0" Color="rgb(0, 0, 0)" Transparency="0" Weight="1.0">
  <Stroke />
</Line>
```

- **Failure symptom if omitted**: A self-closing `<Line Cap="0" Color="rgb(0, 0, 0)" Transparency="0" Weight="1.0" />` causes VP to skip rendering the `1px` black border around `<Activation>`, `<CombinedFragment>`, and `<InteractionLifeLine>` shapes. On thin `8px` blue activation bars, missing borders create an optical washed-out pale blue bar that mismatches the Actor's crisp black-bordered bar (`rgb(122, 207, 245)` fill + `rgb(0, 0, 0)` border).
- **Mandatory rule**: Always append `<Stroke />` inside `<Line>` on EVERY shape (`Activation`, `InteractionActor`, `InteractionLifeLine`, `CombinedFragment`, `InteractionOperand`) and EVERY `<Message>` connector.

---

## 3. Optimized `<Activation>` Tree Rule (Zero Redundant Stacking)

Sample `docs/demo/sequence/project.xml` stacked 2–3 nested `<Activation>` boxes on ordinary calls (`DashBoard.tsx`, `Server`, `api.ts`) even without Self Messages. Enforce strict UML 2.5 activation optimization instead:

1. **Primary execution bar (`depth = 0`)**:
   - `OverlappingExecutionOccurrence="false"`, `Width="8"`, `X = ll.cx - 4`.
   - Opened when a lifeline receives an incoming call (or initiates a request on `Client`), closed cleanly after it sends its `Return` reply (or closes downstream after UI displays to Actor / async worker finishes).
2. **Nested execution bar (`depth = 1`) — Self Messages ONLY**:
   - `OverlappingExecutionOccurrence="true"`, `Width="8"`, `X = ll.cx` (`+4px` right shift), nested inside the parent `<Activation><Activations>...</Activations></Activation>` model.
   - Created **only** when that lifeline executes a `Self Message` (e.g., `loadJobData()`, `create()`, `package DTO`, `validate DTO`).
   - Close sequential depth-1 siblings before opening the next Self Message (`<= 2` stacked bars maximum: outer `depth=0` + current `depth=1`). Never nest `depth >= 2` blindly just because another helper self-method runs inside the same active scope.
3. **Fire-and-forget async dispatch (`Asynchronous="true"`)**:
   - Close the dispatcher's `BullMQQueue` activation bar immediately (`y + 20`) instead of leaving an artificial vertical bar open across the entire background AI job.

---

## 4. `InteractionDiagram` Options, `ZOrder`, Connectors & Fragment Geometry

1. **Diagram & Project Options for Robustness Icons**:
   - In `<ProjectInfo><ProjectOptions><DiagramOptions>`: keep `DefaultDisplayAsRobustnessAnalysisIcon="true"` and `DefaultDisplayAsRobustnessAnalysisIconInSequenceDiagram="true"`.
   - On `<InteractionDiagram>`: set `AutoExtendActivations="false"`, `ShowActivations="true"`, `ShowSequenceNumbers="true"`, `ShowStereotypes="true"`, `_rootFrame="<frame_id>"`, `_requestRecalculateSequenceNumbers="false"`.
2. **Disjoint `ZOrder` Ranges**:
   - `<InteractionOperand>` & `<CombinedFragment>`: `2 .. 198` (with `CombinedFragment` `FillColor Color="rgba(122, 207, 245, 0.0)" Transparency="100"`).
   - `<Activation>`: `200 .. 699` (assign `base + depth * 2` so `depth=1` stays cleanly ordered relative to `depth=0`).
   - `<InteractionLifeLine>` & `<InteractionActor>`: `700 .. 1199`.
   - `<Connectors><Message>`: `1200+`.
3. **Connectors (`<Connectors><Message>`)**:
   - `From` / `To`: reference the **Lifeline or Actor Shape ID** (NOT the Activation Shape ID). Meanwhile Model `<Message>` attributes `FromActivation` / `ToActivation` reference the **Activation Model ID**.
   - Horizontal point coordinates attach at left/right bar edges (`cx - 4`, `cx + 4` for `depth=0`; `cx`, `cx + 8` for `depth=1`).
   - Self Message orthogonal 4-point loop: `[(x0, y), (x0 + 30, y), (x0 + 30, y + 20), (x0, y + 20)]`, with `Caption` at `(x0 + 34, y + 1)`.
4. **CombinedFragment (`opt` / `alt`) Clearance**:
   - `FRAG_PAD_TOP = 64px` below fragment top before first arrow (`op_starts[0] = frag_start_y + 18`), `ALT_DIV_PAD = 52px` below horizontal dashed divider between `alt` operands, `FRAG_PAD_BOT = 20..22px`.
   - When an internal `alt` starts mid-diagram (e.g., `SemanticScorer` inside AI-Service), set `cf_x = min_cx - 125` so `[Guard]` labels sit cleanly in blank white space to the left of the vertical bar rather than colliding with it.
5. **Lifeline Column Spacing Rule (Compact `<= 3-4 cm` / `98-148 px` Standard)**:
   - Keep adjacent lifeline center-to-center spacing strictly within **`98 px .. 148 px` (`2.6 cm .. 3.9 cm` at 96 DPI)**, never stretching gaps to `240-320 px` (`6-8 cm`) to accommodate single-line Self Message labels.
   - Compute `gap(i-1, i) = max(98, min(148, max(half_header_{i-1} + half_header_i + 28, capped_1hop_w)))`.
   - Keep 1-hop endpoint labels concise (`POST /applications`, `GET my-applications`, `POST remind HR`, `POST withdraw`, `POST /cv/match`, `return MatchResponse`) so adjacent columns never sprawl; let longer Self Message names span cleanly over adjacent **inactive** dashed lifelines (`Caption Width` = full single-line width so VP never inserts `...`, never inserting `\n` inside `Name` which causes `...` truncation when `Height="15"`).

---

## 5. Visual Paradigm CE 17.2 CLI Export Pitfalls

Always execute inside `cwd="C:\Program Files\Visual Paradigm CE 17.2\scripts"`:
1. Remove stale `.vpp` first, then run `ImportXML.bat -project <tmp.vpp> -file <seq.xml>`.
2. Run `ExportDiagramImage.bat -project <tmp.vpp> -out <exact_output.png> -diagram "<diagram_name>" -type png_with_background`.
   - **NEVER** pass unquoted `-diagram "*"` in PowerShell (Windows `.bat` globs `*` into VP `.exe` filenames and fails).
   - **NEVER** pass a directory to `-out` in `ExportDiagramImage.bat`; pass the exact `.png` file path.
   - Always pass `-type png_with_background` so transparent regions render solid white (`RGB`) rather than turning black in RGB previews.
