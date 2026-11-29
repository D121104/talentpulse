# Visual Paradigm 16.1.1 XML schema reference

Applies to Visual Paradigm exports with `ExporterVersion="16.1.1"` and `Xml_structure="simple"`. For physical PostgreSQL ORM/ERD diagrams (`ORMDiagram`, `DBTable`, `DBColumn`, `DBForeignKey`), see [vp-orm-spec.md](./vp-orm-spec.md).

## 1. Template preservation & ID rules

- Back up the initial export to `project.sample-backup.xml` before running any generator.
- Reuse `<Project ...>` root up to `<Models>`, all `<DataType .../>` entries, and built-in `<Stereotype>` blocks (`UseCase`, `Extend`, `Include`) directly from the backup.
- Every element carrying an `Id="..."` must be globally unique across `<Models>` and `<Diagrams>`.
- Validate every reference attribute against the global ID set before finishing:
  `Idref`, `MetaModelElement`, `Model`, `From`, `To`, `EndModelElement`, `EndRelationshipFromMetaModelElement`, `EndRelationshipToMetaModelElement`, `TagDefinition`, `TagDefinitionStereotype`.

## 2. Styling & layout defaults

- **Colors & fonts**: Fill `Background="rgb(122, 207, 245)"`, `Foreground="rgb(0, 0, 0)"`, `FillColor Color="rgb(122, 207, 245)" Style="1"`, `<ElementFont Color="rgb(0, 0, 0)" Name="Dialog" Size="11" Style="0"/>`.
- **Diagram routing flags**:
  - Set `ConnectorStyle="1"` (rectilinear) and `AlignToGrid="false"` on `<ClassDiagram>` and `<UseCaseDiagram>`.
  - On each connector (`<Association>`, `<Extend>`, `<Include>`), set `ConnectorStyle="Follow Diagram"`, `FromPinType="1"`, `ToPinType="1"`, `UseFromShapeCenter="true"`, `UseToShapeCenter="true"`, `RequestRebuild="false"`, `RequestRebuildFromEnd="false"`, `RequestRebuildToEnd="false"`.
- **Orthogonal `<Points>` rule**: Visual Paradigm keeps explicit `<Points>` verbatim only when every consecutive pair forms a strictly horizontal or vertical segment (`x0 == x1` or `y0 == y1`) and endpoints sit `1px` outside the shape border (`x - 1`, `x + w + 1`, `y - 1`, `y + h + 1`). Never emit 2-point connectors between misaligned centers; Visual Paradigm renders them diagonally.

## 3. Use Case diagram structure

- **Shapes**:
  - `<Actor>` sits outside `<System>` (`Width="47"`, `Height="72"`, `<Caption Side="South" .../>`).
  - `<System>` acts as a container shape (`CaptionAlignment="0"`, `ModelElementNameAlignment="1"`), nesting child `<UseCase>` models inside `<System><ModelChildren>` and child `<UseCase>` shapes inside `<System><DiagramElementChildren>`.
  - Base use cases that host extension points set `ShowExtensionPoint="true"` on the shape and have a larger height (`Height="160"`, `Caption Height="62"`). Standard ovals use `Height="56"`, `Caption Height="56"`, `ShowExtensionPoint="false"`.
- **CRITICAL `<Extend>`, `<Generalization>`, and `<Include>` direction quirk in VP XML**:
  - **Extend**: Inside Visual Paradigm XML, `<Extend From="<base_usecase>" To="<extending_usecase>">` reverses the visual UML arrow. In the UI, the dashed arrow points from `extending_usecase` to `base_usecase`, labeled `<<Extend>>`, and `<ExtensionPoint>` is a child of `<Extend>` while `<FromSimpleRelationships>` goes on the `base_usecase` model, `<ToSimpleRelationships>` goes on the `extending_usecase` model, and `<Points>` starts at `base_usecase` (`pts[0]`) and ends at `extending_usecase` (`pts[-1]`).
  - **Generalization** (both Actor inheritance and UseCase specialization): Just like `Extend` (and verified in `project.sample-backup.xml` and VP Open API `setFrom(superClass)` / `setTo(subClass)`), Visual Paradigm stores `<Generalization From="<parent>" To="<child>">` where **`From` is the Parent/Superclass** (`User`, base UseCase) and **`To` is the Child/Subclass** (`Candidate`, `HR`, specialized UseCase). Place `<FromSimpleRelationships><Generalization Idref="..."/></FromSimpleRelationships>` on the **parent** model, `<ToSimpleRelationships><Generalization Idref="..."/></ToSimpleRelationships>` on the **child** model, set `From="<parent_shape>"` and `To="<child_shape>"` on the diagram connector, and order `<Points>` from **`parent` (`pts[0]`) to `child` (`pts[-1]`)**. Visual Paradigm draws the hollow white inheritance triangle at `From` (the parent), so the arrow visually runs from child -> parent. When rendering SVG previews, reverse `pts` before drawing `marker-end` so the preview matches VP UI. *(Note: older legacy subsystem files `phan-he-2.xml`..`phan-he-7.xml` had `From=child, To=parent` and should not be copied as Generalization examples.)*
  - **Include**: `<Include From="<base_usecase>" To="<included_usecase>">` points visually from `base_usecase` to `included_usecase`, labeled `<<Include>>`.
- **Associations**: Connect `<Actor>` (`FromEnd`) to `<UseCase>` (`ToEnd`) with `AggregationKind="None"`.
- **Semantic validation (OMG UML 2.5.1, Clause 18)**:
  - **No UI / backend-only exclusion (18.2.4)**: Reject candidate Use Cases whose sole purpose is an internal backend mechanism with no actor-observable boundary result (for example: `Apply Idempotent Plan Upgrade`, `Validate State Machine`, `Validate Role & Active Package`, `Cancel Old Pending Orders`, `Check 60-Min & Collision`, Redis eviction, or BullMQ dispatch). Put those details in Sequence Diagrams or textual specifications.
  - **Strict `<<Include>>` usage (18.1.3.3)**: Extract an included Use Case only when two or more Use Cases share the behavior, or for one level (`max depth = 1`) of a genuine multi-step UI sub-flow (`Apply for Job -> Select or Upload CV`). Never use `<<Include>>` for procedural functional decomposition of a single Use Case into internal checks.
  - **Optional `<<Extend>>` rule (18.1.3.2)**: Model optional user-triggered branches or UI filters (such as adding a cover letter, filtering by status, entering VAT invoice details) as extending Use Cases pointing to `<ExtensionPoint>` entries on the base Use Case.

## 4. Class diagram structure

- **Dimensions**:
  - Width: `w = max(145, round(22 + max_text_len * 6.6))` where `max_text_len` is the max length of class name (`+ 2`) and formatted attributes (`- name : Type[]`).
  - Height: `h = 25 + 15 * len(attrs)` (matches `ShowEmptyCompartments="0"`, private attributes compartment only, no methods compartment).
- **Attribute formatting**:
  - `<Attribute Visibility="private" Scope="instance" Type="<Type>" TypeModifier="[] or empty" .../>`
  - Keep `<ClassDiagram ShowAttributeType="1" ShowOperationsParameters="1" ShowClassEmptyCompartments="2" .../>` paired with `ShowEmptyCompartments="0"` on each `<Class>` shape so empty operations compartments hide cleanly.
- **SQL / PostgreSQL types**: Use `UUID`, `String`, `Integer`, `Long`, `Float`, `Decimal`, `Boolean`, `Date`, `DateTime`, `Geometry`, `Object` (with `TypeModifier="[]"` for array columns like `String[]`, `Object[]`, `Float[]`).
- **Associations & strict `1 - N` rule**:
  - Always place the parent/`1` class on `FromEnd` (`AggregationKind="Composited"` or `"Shared"`) and the child/`N` class on `ToEnd` (`AggregationKind="None"`).
  - Set `ShowNavigationArrows="0"` on each `<Association>` connector so diamonds render cleanly without unwanted arrowheads.
  - Verify programmatically that for every `(A, B)` pair (`A != B`), class `B` contains an attribute named `<aId>` (or role-prefixed `<roleAId>` such as `hrUserId`, `candidateUserId`, `userCvId`), and self-references carry `parentId` or `parentMessageId`.
- **Composition vs Aggregation rule (OMG UML 2.5.1)**:
  - Use `AggregationKind="Composited"` (filled diamond) for exclusive single-owner whole-part relationships with cascading lifecycle dependency (`NOT NULL` FK + `ON DELETE CASCADE` or identical lifecycle), regardless of whether part multiplicity is `1..*`, `0..*`, or `0..1` (for example `InterviewRound -> InterviewParticipant`, `Application -> ApplicationAiConsentEvent`, `AiChatSession -> AiChatMessage`, `AiChatSession -> AgentCheckpointThread`, `ChatConversation -> ChatMessage`, `Subscriber -> SubscriberSkill`, `User -> CandidateCareerProfile`, `User -> AiCvConsent`, `User -> AiCandidateAssistantConsent`, `Job -> JobIndexOutbox`, `Job -> JobVectorPoint`).
  - Use `AggregationKind="Shared"` (hollow diamond) when parts exist independently, belong to multiple independent owners, use soft deletion as independent resources, or use nullable `ON DELETE SET NULL` FKs (for example `User -> Application`, `User -> OnlineCV`, `User -> UserCV`, `User -> PaymentOrder`, `Company -> Job`, `Application -> InterviewRound`, `AiCvConsent -> AiCvConsentEvent`).
- **Multiplicity display scope (Full vs Module)**:
  - **Overview / full system Class diagrams** (`full-class-diagram.xml`): keep `Multiplicity="Unspecified"` on both ends (`Multiplicity` text hidden; only `Shared` / `Composited` diamonds are drawn).
  - **Module Class diagrams** (`class-<module>.xml`): show explicit multiplicities (`1`, `0..1`, `0..*`, `1..*`) paired with `<MultiplicityARectangle>`, `<MultiplicityBRectangle>`, `<RoleA><MultiplicityCaption .../></RoleA>`, `<RoleB><MultiplicityCaption .../></RoleB>`, `HasMultiplicityAShape="true"`, `HasMultiplicityBShape="true"`, `ShowFromMultiplicity="true"`, and `ShowToMultiplicity="true"`. Compute label coordinates away from class boxes, connector segments, and end diamonds.
