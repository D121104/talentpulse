"""Reference template for generating Visual Paradigm 16.1.1 Use Case XML from a sample backup.

Illustrates Actor, System boundary, nested UseCase models/shapes, ExtensionPoint TaggedValues,
Extend (From=base -> To=extending), Include (From=base -> To=included), and Actor Associations.
"""

from __future__ import annotations

import shutil
import xml.etree.ElementTree as ET
from pathlib import Path
from xml.sax.saxutils import escape

VP_DIR = Path(r"d:\Workspace\Fullstack\talentpulse\docs\vp")
PROJECT_XML = VP_DIR / "project.xml"
BACKUP_XML = VP_DIR / "project.sample-backup.xml"

if not BACKUP_XML.exists() and PROJECT_XML.exists():
    shutil.copy2(PROJECT_XML, BACKUP_XML)

NOW = "2026-11-27T17:30:00.000"
AUTHOR = "PCM"

# Exact built-in Stereotype IDs copied from the clean Visual Paradigm template export
STEREOTYPE_UC = "x26hOEWGAqAC7gs_"
STEREOTYPE_EXTEND = "WR1ROEWGAqAC7g0X"
STEREOTYPE_INCLUDE = "BUtROEWGAqAC7g0z"

TAG_DEFS = [
    ("Level", "F26hOEWGAqAC7gtB", "2"),
    ("Complexity", "l26hOEWGAqAC7gtC", "2"),
    ("Use Case Status", "l26hOEWGAqAC7gtD", "2"),
    ("Implementation Status", "V26hOEWGAqAC7gtE", "2"),
    ("Preconditions", "126hOEWGAqAC7gtF", "Multi-line Text"),
    ("Post-conditions", "126hOEWGAqAC7gtG", "Multi-line Text"),
    ("Author", "N26hOEWGAqAC7gtH", "Text"),
    ("Assumptions", "t26hOEWGAqAC7gtI", "Multi-line Text"),
]

_id_counter = 0


def new_id(prefix: str = "TP") -> str:
    global _id_counter
    _id_counter += 1
    return f"{prefix}{_id_counter:014d}"


def build_auth_usecase_xml() -> None:
    src_text = BACKUP_XML.read_text(encoding="utf-8")
    project_open = src_text[: src_text.index("<Models>")]
    models_part = src_text[src_text.index("<Models>") : src_text.index("</Models>")]

    kept_lines: list[str] = []
    capture = False
    for line in models_part.splitlines():
        stripped = line.strip()
        if stripped.startswith("<DataType "):
            kept_lines.append(line)
        elif stripped.startswith("<Stereotype "):
            kept_lines.append(line)
            if not stripped.endswith("/>"):
                capture = True
        elif capture:
            kept_lines.append(line)
            if stripped == "</Stereotype>":
                capture = False

    project_open = project_open.replace(
        'LastNumericValue="4" ModelType="UseCase"',
        'LastNumericValue="11" ModelType="UseCase"',
    )

    diag_id = new_id("DG")
    sys_mid, sys_sid = new_id("SM"), new_id("SS")
    guest_mid, guest_sid = new_id("AM"), new_id("AS")
    user_mid, user_sid = new_id("AM"), new_id("AS")

    use_cases = [
        ("auth", "UC01", "Authenticate User", 195, 226, 245, 160, 62, True),
        ("register", "UC02", "Register", 555, 82, 150, 56, 56, False),
        ("login", "UC03", "Log In", 555, 214, 144, 56, 56, False),
        ("google", "UC04", "Google OAuth2 Login", 790, 146, 182, 56, 56, False),
        ("verify", "UC05", "Verify Account", 555, 322, 156, 56, 56, False),
        ("reset", "UC06", "Reset Password", 555, 444, 160, 56, 56, False),
        ("otp", "UC07", "Verify OTP", 815, 444, 146, 56, 56, False),
        ("logout", "UC08", "Log Out", 1030, 92, 166, 56, 56, False),
        ("profile", "UC09", "Update Profile", 1030, 196, 172, 56, 56, False),
        ("changepw", "UC10", "Change Password", 1030, 300, 178, 56, 56, False),
        ("alerts", "UC11", "Manage Job Alerts", 1030, 404, 178, 56, 56, False),
    ]

    uc_map: dict[str, dict] = {}
    for key, uid, name, x, y, w, h, ch, show_ep in use_cases:
        uc_map[key] = {
            "key": key,
            "uid": uid,
            "name": name,
            "model_id": new_id("UM"),
            "shape_id": new_id("US"),
            "x": x,
            "y": y,
            "w": w,
            "h": h,
            "ch": ch,
            "show_ep": show_ep,
            "from_rels": [],
            "to_rels": [],
            "primary_actors": [],
        }

    # In Visual Paradigm XML, Extend uses From=base_uc and To=extending_uc
    extends = [
        ("auth", "register", "Register", [(317, 226), (317, 110), (555, 110)], 396, 102),
        ("auth", "login", "Log In", [(435, 276), (485, 276), (485, 242), (555, 242)], 470, 234),
        ("auth", "verify", "Verify Account", [(435, 326), (485, 326), (485, 350), (555, 350)], 470, 342),
        ("auth", "reset", "Reset Password", [(317, 386), (317, 472), (555, 472)], 396, 464),
        ("login", "google", "Google OAuth2", [(627, 214), (627, 174), (790, 174)], 670, 166),
    ]

    extend_models = []
    for base_k, ext_k, ep_name, pts, cx, cy in extends:
        rel_id, conn_id, ep_id = new_id("EX"), new_id("EC"), new_id("EP")
        uc_map[base_k]["from_rels"].append(("Extend", rel_id))
        uc_map[ext_k]["to_rels"].append(("Extend", rel_id))
        extend_models.append({
            "rel_id": rel_id,
            "conn_id": conn_id,
            "ep_id": ep_id,
            "ep_name": ep_name,
            "from_model": uc_map[base_k]["model_id"],
            "to_model": uc_map[ext_k]["model_id"],
            "from_shape": uc_map[base_k]["shape_id"],
            "to_shape": uc_map[ext_k]["shape_id"],
            "pts": pts,
            "cx": cx,
            "cy": cy,
        })

    includes = [("reset", "otp", [(715, 472), (815, 472)], 726, 464)]
    include_models = []
    for base_k, inc_k, pts, cx, cy in includes:
        rel_id, conn_id = new_id("IN"), new_id("IC")
        uc_map[base_k]["from_rels"].append(("Include", rel_id))
        uc_map[inc_k]["to_rels"].append(("Include", rel_id))
        include_models.append({
            "rel_id": rel_id,
            "conn_id": conn_id,
            "from_model": uc_map[base_k]["model_id"],
            "to_model": uc_map[inc_k]["model_id"],
            "from_shape": uc_map[base_k]["shape_id"],
            "to_shape": uc_map[inc_k]["shape_id"],
            "pts": pts,
            "cx": cx,
            "cy": cy,
        })

    associations = [
        ("guest", "auth", [(117, 306), (195, 306)]),
        ("user", "logout", [(1323, 260), (1323, 120), (1196, 120)]),
        ("user", "profile", [(1300, 286), (1265, 286), (1265, 224), (1202, 224)]),
        ("user", "changepw", [(1300, 306), (1265, 306), (1265, 328), (1208, 328)]),
        ("user", "alerts", [(1323, 352), (1323, 432), (1208, 432)]),
    ]

    assoc_models = []
    for actor_k, uc_k, pts in associations:
        actor_mid = guest_mid if actor_k == "guest" else user_mid
        actor_sid = guest_sid if actor_k == "guest" else user_sid
        actor_name = "Guest" if actor_k == "guest" else "User"
        uc_map[uc_k]["primary_actors"].append((actor_mid, actor_name))
        assoc_models.append({
            "rel_id": new_id("AS"),
            "conn_id": new_id("AC"),
            "from_end_id": new_id("AE"),
            "from_q_id": new_id("AQ"),
            "to_end_id": new_id("AE"),
            "to_q_id": new_id("AQ"),
            "actor_mid": actor_mid,
            "actor_sid": actor_sid,
            "actor_name": actor_name,
            "uc_mid": uc_map[uc_k]["model_id"],
            "uc_sid": uc_map[uc_k]["shape_id"],
            "uc_name": uc_map[uc_k]["name"],
            "pts": pts,
        })

    def render_tagged_values() -> str:
        items = [
            f'\t\t\t\t\t\t\t\t<TaggedValue ArchimatePropertyDefId_IsNull="true" BacklogActivityId="0" Documentation_plain="" HtmlValue_IsNull="true" Id="{new_id("TV")}" Multiplicity="Unspecified" Name="{escape(name)}" PmAuthor="{AUTHOR}" PmCreateDateTime="{NOW}" PmLastModified="{NOW}" QualityReason_IsNull="true" QualityScore="-1" TagDefinition="{td_id}" TagDefinitionStereotype="{STEREOTYPE_UC}" Type="{vt}" UserIDLastNumericValue="0" UserID_IsNull="true" Value=""/>'
            for name, td_id, vt in TAG_DEFS
        ]
        return (
            f'\t\t\t\t\t<TaggedValues>\n'
            f'\t\t\t\t\t\t<TaggedValueContainer CustomizedOrdering="false" Id="{new_id("TC")}" Name="" SubLevelTaggedValueCustomizedOrdering="false">\n'
            f'\t\t\t\t\t\t\t<ModelChildren>\n'
            + "\n".join(items)
            + "\n\t\t\t\t\t\t\t</ModelChildren>\n\t\t\t\t\t\t</TaggedValueContainer>\n\t\t\t\t\t</TaggedValues>"
        )

    def render_uc_model(uc: dict) -> str:
        parts = [
            f'\t\t\t\t<UseCase Abstract="false" BacklogActivityId="0" BusinessModel="false" ContextName_IsNull="true" DescNameColumnWidth="0" DescValueColumnWidth="0" Documentation_plain="" Id="{uc["model_id"]}" Justification="" Leaf="false" Name="{escape(uc["name"])}" PmAuthor="{AUTHOR}" PmCreateDateTime="{NOW}" PmLastModified="{NOW}" PostConditions_IsNull="true" PreConditions_IsNull="true" QualityReason_IsNull="true" QualityScore="-1" Root="false" ScheduleRowHeight="24" Status="Identify" TaskPoolId="0" TaskPoolName_IsNull="true" TemplateName_IsNull="true" TestingConfig_IsNull="true" TestingSetup_IsNull="true" UcRank="Unspecified" UseCaseDescriptionDiagramId_IsNull="true" UserID="{uc["uid"]}" UserIDLastNumericValue="0">',
            f'\t\t\t\t\t<Stereotypes>\n\t\t\t\t\t\t<Stereotype Idref="{STEREOTYPE_UC}" Name="UseCase"/>\n\t\t\t\t\t</Stereotypes>',
            render_tagged_values(),
        ]
        if uc["primary_actors"]:
            actors_xml = "\n".join(f'\t\t\t\t\t\t<Actor Idref="{aid}" Name="{escape(aname)}"/>' for aid, aname in uc["primary_actors"])
            parts.append(f"\t\t\t\t\t<PrimaryActors>\n{actors_xml}\n\t\t\t\t\t</PrimaryActors>")
        if uc["from_rels"]:
            rels_xml = "\n".join(f'\t\t\t\t\t\t<{rt} Idref="{rid}" Name=""/>' for rt, rid in uc["from_rels"])
            parts.append(f"\t\t\t\t\t<FromSimpleRelationships>\n{rels_xml}\n\t\t\t\t\t</FromSimpleRelationships>")
        if uc["to_rels"]:
            rels_xml = "\n".join(f'\t\t\t\t\t\t<{rt} Idref="{rid}" Name=""/>' for rt, rid in uc["to_rels"])
            parts.append(f"\t\t\t\t\t<ToSimpleRelationships>\n{rels_xml}\n\t\t\t\t\t</ToSimpleRelationships>")
        parts.append(f'\t\t\t\t\t<MasterView>\n\t\t\t\t\t\t<UseCase Idref="{uc["shape_id"]}" Name="{escape(uc["name"])}"/>\n\t\t\t\t\t</MasterView>\n\t\t\t\t</UseCase>')
        return "\n".join(parts)

    def render_actor_model(mid: str, sid: str, uid: str, name: str) -> str:
        return (
            f'\t\t<Actor Abstract="false" BacklogActivityId="0" BusinessModel="false" Complexity_IsNull="true" Documentation_plain="" FinalSpecialization="false" FontSize="0" Goals_IsNull="true" Id="{mid}" Leaf="false" Name="{escape(name)}" PmAuthor="{AUTHOR}" PmCreateDateTime="{NOW}" PmLastModified="{NOW}" QualityReason_IsNull="true" QualityScore="-1" Root="false" UserID="{uid}" UserIDLastNumericValue="0" Visibility="public">\n'
            f'\t\t\t<MasterView>\n\t\t\t\t<Actor Idref="{sid}" Name="{escape(name)}"/>\n\t\t\t</MasterView>\n\t\t</Actor>'
        )

    def render_actor_shape(sid: str, mid: str, name: str, x: int, y: int, z: int) -> str:
        return (
            f'\t\t\t\t<Actor Background="rgb(122, 207, 245)" ConnectToPoint="true" ConnectionPointType="2" CoverConnector="false" CreatorDiagramType="UseCaseDiagram" DisplayOption="3" Foreground="rgb(0, 0, 0)" Height="72" Id="{sid}" MetaModelElement="{mid}" Model="{mid}" ModelElementNameAlignment="9" Name="{escape(name)}" OverrideAppearanceWithStereotypeIcon="true" ParentConnectorDTheta="0.0" ParentConnectorHeaderLength="40" ParentConnectorLineLength="10" PresentationOption="4" PrimitiveShapeType="0" RequestDefaultSize="false" RequestFitSize="false" RequestFitSizeFromCenter="false" RequestResetCaption="false" RequestResetCaptionFitWidth="false" RequestResetCaptionSize="false" RequestSetSizeOption="0" Selectable="true" ShowAllocatedFrom="0" ShowAllocatedTo="0" ShowStereotypeIconName="0" ShowTaggedValues="0" Width="47" X="{x}" Y="{y}" ZOrder="{z}">\n'
            f'\t\t\t\t\t<ElementFont Color="rgb(0, 0, 0)" Name="Dialog" Size="11" Style="0"/>\n'
            f'\t\t\t\t\t<Line Cap="0" Color="rgb(0, 0, 0)" Transparency="0" Weight="1.0">\n\t\t\t\t\t\t<Stroke/>\n\t\t\t\t\t</Line>\n'
            f'\t\t\t\t\t<Caption Height="15" InternalHeight="-2147483648" InternalWidth="-2147483648" Side="South" Visible="true" Width="50" X="{x - 2}" Y="{y + 72}"/>\n'
            f'\t\t\t\t\t<FillColor Color="rgb(122, 207, 245)" Style="1" Transparency="0" Type="1"/>\n\t\t\t\t</Actor>'
        )

    def render_uc_shape(uc: dict, z: int) -> str:
        show_ep = "true" if uc["show_ep"] else "false"
        return (
            f'\t\t\t\t\t\t<UseCase Background="rgb(122, 207, 245)" ConnectToPoint="true" ConnectionPointType="2" CoverConnector="false" DisplayOption="3" Foreground="rgb(0, 0, 0)" Height="{uc["h"]}" Id="{uc["shape_id"]}" MetaModelElement="{uc["model_id"]}" Model="{uc["model_id"]}" ModelElementNameAlignment="9" Name="{escape(uc["name"])}" OverrideAppearanceWithStereotypeIcon="true" ParentConnectorDTheta="0.0" ParentConnectorHeaderLength="40" ParentConnectorLineLength="10" PresentationOption="4" PrimitiveShapeType="0" RequestDefaultSize="false" RequestFitSize="false" RequestFitSizeFromCenter="false" RequestResetCaption="false" RequestResetCaptionFitWidth="false" RequestResetCaptionSize="false" RequestSetSizeOption="0" Selectable="true" ShowAllocatedFrom="0" ShowAllocatedTo="0" ShowExtensionPoint="{show_ep}" ShowStereotypeIconName="0" ShowTaggedValues="0" Width="{uc["w"]}" X="{uc["x"]}" Y="{uc["y"]}" ZOrder="{z}">\n'
            f'\t\t\t\t\t\t\t<ElementFont Color="rgb(0, 0, 0)" Name="Dialog" Size="11" Style="0"/>\n'
            f'\t\t\t\t\t\t\t<Line Cap="0" Color="rgb(0, 0, 0)" Transparency="0" Weight="1.0">\n\t\t\t\t\t\t\t\t<Stroke/>\n\t\t\t\t\t\t\t</Line>\n'
            f'\t\t\t\t\t\t\t<Caption Height="{uc["ch"]}" InternalHeight="-2147483648" InternalWidth="-2147483648" Side="Center" Visible="true" Width="{uc["w"]}" X="0" Y="0"/>\n'
            f'\t\t\t\t\t\t\t<FillColor Color="rgb(122, 207, 245)" Style="1" Transparency="0" Type="1"/>\n\t\t\t\t\t\t</UseCase>'
        )

    def bounds(pts: list[tuple[int, int]]) -> tuple[int, int, int, int]:
        xs, ys = [p[0] for p in pts], [p[1] for p in pts]
        return min(xs) - 20, min(ys) - 20, max(100, max(xs) - min(xs) + 40), max(100, max(ys) - min(ys) + 40)

    def render_pts(pts: list[tuple[int, int]]) -> str:
        return "\t\t\t\t\t<Points>\n" + "\n".join(f'\t\t\t\t\t\t<Point X="{x}.0" Y="{y}.0"/>' for x, y in pts) + "\n\t\t\t\t\t</Points>"

    uc_models_xml = "\n".join(render_uc_model(uc_map[k]) for k, *_ in use_cases)
    system_model_xml = (
        f'\t\t<System Abstract="false" BacklogActivityId="0" Documentation_plain="" Id="{sys_mid}" Leaf="false" Name="Subsystem 1: Authentication &amp; Account" PmAuthor="{AUTHOR}" PmCreateDateTime="{NOW}" PmLastModified="{NOW}" QualityReason_IsNull="true" QualityScore="-1" Root="false" UserIDLastNumericValue="0" UserID_IsNull="true">\n'
        f'\t\t\t<MasterView>\n\t\t\t\t<System Idref="{sys_sid}" Name="Subsystem 1: Authentication &amp; Account"/>\n\t\t\t</MasterView>\n'
        f'\t\t\t<ModelChildren>\n{uc_models_xml}\n\t\t\t</ModelChildren>\n\t\t</System>'
    )

    extend_rels_xml = "\n".join(
        f'\t\t\t\t\t\t<Extend BacklogActivityId="0" Condition_IsNull="true" Documentation_plain="" From="{e["from_model"]}" Id="{e["rel_id"]}" PmAuthor="{AUTHOR}" PmCreateDateTime="{NOW}" PmLastModified="{NOW}" QualityReason_IsNull="true" QualityScore="-1" To="{e["to_model"]}" UserIDLastNumericValue="0" UserID_IsNull="true" Visibility="Unspecified">\n'
        f'\t\t\t\t\t\t\t<Stereotypes>\n\t\t\t\t\t\t\t\t<Stereotype Idref="{STEREOTYPE_EXTEND}" Name="Extend"/>\n\t\t\t\t\t\t\t</Stereotypes>\n'
        f'\t\t\t\t\t\t\t<ExtensionPoint>\n\t\t\t\t\t\t\t\t<ExtensionPoint BacklogActivityId="0" Documentation_plain="" Id="{e["ep_id"]}" Name="{escape(e["ep_name"])}" PmAuthor="{AUTHOR}" PmCreateDateTime="{NOW}" PmLastModified_IsNull="true" QualityReason_IsNull="true" QualityScore="-1" SequenceNumber="-1" UserIDLastNumericValue="0" UserID_IsNull="true"/>\n\t\t\t\t\t\t\t</ExtensionPoint>\n'
        f'\t\t\t\t\t\t\t<MasterView>\n\t\t\t\t\t\t\t\t<Extend Idref="{e["conn_id"]}"/>\n\t\t\t\t\t\t\t</MasterView>\n\t\t\t\t\t\t</Extend>'
        for e in extend_models
    )
    include_rels_xml = "\n".join(
        f'\t\t\t\t\t\t<Include BacklogActivityId="0" Documentation_plain="" From="{inc["from_model"]}" Id="{inc["rel_id"]}" PmAuthor="{AUTHOR}" PmCreateDateTime="{NOW}" PmLastModified="{NOW}" QualityReason_IsNull="true" QualityScore="-1" To="{inc["to_model"]}" UserIDLastNumericValue="0" UserID_IsNull="true" Visibility="Unspecified">\n'
        f'\t\t\t\t\t\t\t<Stereotypes>\n\t\t\t\t\t\t\t\t<Stereotype Idref="{STEREOTYPE_INCLUDE}" Name="Include"/>\n\t\t\t\t\t\t\t</Stereotypes>\n'
        f'\t\t\t\t\t\t\t<MasterView>\n\t\t\t\t\t\t\t\t<Include Idref="{inc["conn_id"]}"/>\n\t\t\t\t\t\t\t</MasterView>\n\t\t\t\t\t\t</Include>'
        for inc in include_models
    )
    assoc_rels_xml = "\n".join(
        f'\t\t\t\t\t\t<Association Abstract="false" BacklogActivityId="0" Derived="false" Direction="From To" Documentation_plain="" EndRelationshipFromMetaModelElement="{a["actor_mid"]}" EndRelationshipToMetaModelElement="{a["uc_mid"]}" FinalSpecialization="false" Id="{a["rel_id"]}" Leaf="false" OrderingInProfile="-1" PmAuthor="{AUTHOR}" PmCreateDateTime="{NOW}" PmLastModified="{NOW}" QualityReason_IsNull="true" QualityScore="-1" UserIDLastNumericValue="0" UserID_IsNull="true" Visibility="Unspecified">\n'
        f'\t\t\t\t\t\t\t<FromEnd>\n\t\t\t\t\t\t\t\t<AssociationEnd AggregationKind="None" BacklogActivityId="0" ConnectToCodeModel="1" DefaultValue_IsNull="true" Derived="false" DerivedUnion="false" Documentation_plain="" EndModelElement="{a["actor_mid"]}" Id="{a["from_end_id"]}" JavaCodeAttributeName="" Leaf="false" Multiplicity="Unspecified" Navigable="Navigable" PmAuthor="{AUTHOR}" PmCreateDateTime="{NOW}" PmLastModified_IsNull="true" ProvidePropertyGetterMethod="false" ProvidePropertySetterMethod="false" QualityReason_IsNull="true" QualityScore="-1" ReadOnly="false" Static="false" TypeModifier="" UserIDLastNumericValue="0" UserID_IsNull="true" Visibility="Unspecified">\n'
        f'\t\t\t\t\t\t\t\t\t<Qualifier>\n\t\t\t\t\t\t\t\t\t\t<Qualifier BacklogActivityId="0" Documentation_plain="" Id="{a["from_q_id"]}" Name="" PmAuthor="{AUTHOR}" PmCreateDateTime="{NOW}" PmLastModified_IsNull="true" QualityReason_IsNull="true" QualityScore="-1" UserIDLastNumericValue="0" UserID_IsNull="true"/>\n\t\t\t\t\t\t\t\t\t</Qualifier>\n'
        f'\t\t\t\t\t\t\t\t\t<Type>\n\t\t\t\t\t\t\t\t\t\t<Actor Idref="{a["actor_mid"]}" Name="{escape(a["actor_name"])}"/>\n\t\t\t\t\t\t\t\t\t</Type>\n\t\t\t\t\t\t\t\t</AssociationEnd>\n\t\t\t\t\t\t\t</FromEnd>\n'
        f'\t\t\t\t\t\t\t<ToEnd>\n\t\t\t\t\t\t\t\t<AssociationEnd AggregationKind="None" BacklogActivityId="0" ConnectToCodeModel="1" DefaultValue_IsNull="true" Derived="false" DerivedUnion="false" Documentation_plain="" EndModelElement="{a["uc_mid"]}" Id="{a["to_end_id"]}" JavaCodeAttributeName="" Leaf="false" Multiplicity="Unspecified" Navigable="Navigable" PmAuthor="{AUTHOR}" PmCreateDateTime="{NOW}" PmLastModified_IsNull="true" ProvidePropertyGetterMethod="false" ProvidePropertySetterMethod="false" QualityReason_IsNull="true" QualityScore="-1" ReadOnly="false" Static="false" TypeModifier="" UserIDLastNumericValue="0" UserID_IsNull="true" Visibility="Unspecified">\n'
        f'\t\t\t\t\t\t\t\t\t<Qualifier>\n\t\t\t\t\t\t\t\t\t\t<Qualifier BacklogActivityId="0" Documentation_plain="" Id="{a["to_q_id"]}" Name="" PmAuthor="{AUTHOR}" PmCreateDateTime="{NOW}" PmLastModified_IsNull="true" QualityReason_IsNull="true" QualityScore="-1" UserIDLastNumericValue="0" UserID_IsNull="true"/>\n\t\t\t\t\t\t\t\t\t</Qualifier>\n'
        f'\t\t\t\t\t\t\t\t\t<Type>\n\t\t\t\t\t\t\t\t\t\t<UseCase Idref="{a["uc_mid"]}" Name="{escape(a["uc_name"])}"/>\n\t\t\t\t\t\t\t\t\t</Type>\n\t\t\t\t\t\t\t\t</AssociationEnd>\n\t\t\t\t\t\t\t</ToEnd>\n'
        f'\t\t\t\t\t\t\t<MasterView>\n\t\t\t\t\t\t\t\t<Association Idref="{a["conn_id"]}"/>\n\t\t\t\t\t\t\t</MasterView>\n\t\t\t\t\t\t</Association>'
        for a in assoc_models
    )

    rel_container_xml = (
        f'\t\t<ModelRelationshipContainer BacklogActivityId="0" Documentation_plain="" Id="{new_id("RC")}" Name="relationships" PmAuthor="{AUTHOR}" PmCreateDateTime="{NOW}" PmLastModified="{NOW}" QualityReason_IsNull="true" QualityScore="-1" UserIDLastNumericValue="0" UserID_IsNull="true">\n'
        f'\t\t\t<ModelChildren>\n'
        f'\t\t\t\t<ModelRelationshipContainer BacklogActivityId="0" Documentation_plain="" Id="{new_id("RC")}" Name="Extend" PmAuthor="{AUTHOR}" PmCreateDateTime="{NOW}" PmLastModified="{NOW}" QualityReason_IsNull="true" QualityScore="-1" UserIDLastNumericValue="0" UserID_IsNull="true">\n\t\t\t\t\t<ModelChildren>\n{extend_rels_xml}\n\t\t\t\t\t</ModelChildren>\n\t\t\t\t</ModelRelationshipContainer>\n'
        f'\t\t\t\t<ModelRelationshipContainer BacklogActivityId="0" Documentation_plain="" Id="{new_id("RC")}" Name="Include" PmAuthor="{AUTHOR}" PmCreateDateTime="{NOW}" PmLastModified="{NOW}" QualityReason_IsNull="true" QualityScore="-1" UserIDLastNumericValue="0" UserID_IsNull="true">\n\t\t\t\t\t<ModelChildren>\n{include_rels_xml}\n\t\t\t\t\t</ModelChildren>\n\t\t\t\t</ModelRelationshipContainer>\n'
        f'\t\t\t\t<ModelRelationshipContainer BacklogActivityId="0" Documentation_plain="" Id="{new_id("RC")}" Name="Association" PmAuthor="{AUTHOR}" PmCreateDateTime="{NOW}" PmLastModified="{NOW}" QualityReason_IsNull="true" QualityScore="-1" UserIDLastNumericValue="0" UserID_IsNull="true">\n\t\t\t\t\t<ModelChildren>\n{assoc_rels_xml}\n\t\t\t\t\t</ModelChildren>\n\t\t\t\t</ModelRelationshipContainer>\n'
        f'\t\t\t</ModelChildren>\n\t\t</ModelRelationshipContainer>'
    )

    uc_shapes_xml = "\n".join(render_uc_shape(uc_map[k], 20 + idx * 2) for idx, (k, *_) in enumerate(use_cases))
    system_shape_xml = (
        f'\t\t\t\t<System Background="rgb(122, 207, 245)" CaptionAlignment="0" ConnectToPoint="true" ConnectionPointType="2" CoverConnector="false" Foreground="rgb(0, 0, 0)" Height="540" Id="{sys_sid}" MetaModelElement="{sys_mid}" Model="{sys_mid}" ModelElementNameAlignment="1" Name="Subsystem 1: Authentication &amp; Account" OverrideAppearanceWithStereotypeIcon="true" ParentConnectorDTheta="0.0" ParentConnectorHeaderLength="40" ParentConnectorLineLength="10" PresentationOption="4" PrimitiveShapeType="0" RequestDefaultSize="false" RequestFitSize="false" RequestFitSizeFromCenter="false" RequestResetCaption="false" RequestResetCaptionFitWidth="false" RequestResetCaptionSize="false" RequestSetSizeOption="0" Selectable="true" ShowAllocatedFrom="0" ShowAllocatedTo="0" ShowStereotypeIconName="0" ShowTaggedValues="0" Width="1090" X="160" Y="40" ZOrder="12">\n'
        f'\t\t\t\t\t<ElementFont Color="rgb(0, 0, 0)" Name="Dialog" Size="11" Style="0"/>\n'
        f'\t\t\t\t\t<Line Cap="0" Color="rgb(0, 0, 0)" Transparency="0" Weight="1.0">\n\t\t\t\t\t\t<Stroke/>\n\t\t\t\t\t</Line>\n'
        f'\t\t\t\t\t<Caption Height="540" InternalHeight="-2147483648" InternalWidth="-2147483648" Side="Center" Visible="true" Width="1090" X="0" Y="0"/>\n'
        f'\t\t\t\t\t<DiagramElementChildren>\n{uc_shapes_xml}\n\t\t\t\t\t</DiagramElementChildren>\n'
        f'\t\t\t\t\t<FillColor Color="rgb(122, 207, 245)" Style="1" Transparency="0" Type="1"/>\n\t\t\t\t</System>'
    )
    shapes_xml = "\n".join([
        render_actor_shape(guest_sid, guest_mid, "Guest", 70, 270, 14),
        system_shape_xml,
        render_actor_shape(user_sid, user_mid, "User", 1300, 270, 16),
    ])

    connectors: list[str] = []
    z_conn = 50
    for e in extend_models:
        bx, by, bw, bh = bounds(e["pts"])
        connectors.append(
            f'\t\t\t\t<Extend Background="rgb(122, 207, 245)" ConnectorLabelOrientation="4" ConnectorLineJumps="4" ConnectorStyle="Follow Diagram" Foreground="rgb(0, 0, 0)" From="{e["from_shape"]}" FromConnectType="0" FromPinType="1" FromShapeXDiff="0" FromShapeYDiff="0" Height="{bh}" Id="{e["conn_id"]}" MetaModelElement="{e["rel_id"]}" Model="{e["rel_id"]}" ModelElementNameAlignment="9" PaintThroughLabel="2" RequestRebuild="false" RequestRebuildFromEnd="false" RequestRebuildToEnd="false" RequestResetCaption="false" RequestResetCaptionFitWidth="false" RequestResetCaptionSize="false" Selectable="true" ShowCondition="0" ShowConnectorName="2" To="{e["to_shape"]}" ToConnectType="0" ToPinType="1" ToShapeXDiff="0" ToShapeYDiff="0" UseFromShapeCenter="true" UseToShapeCenter="true" Width="{bw}" X="{bx}" Y="{by}" ZOrder="{z_conn}">\n'
            f'\t\t\t\t\t<ElementFont Color="rgb(0, 0, 0)" Name="Dialog" Size="11" Style="0"/>\n'
            f'\t\t\t\t\t<Line Cap="0" Color="rgb(0, 0, 0)" Transparency="0" Weight="1.0">\n\t\t\t\t\t\t<Stroke/>\n\t\t\t\t\t</Line>\n'
            f'\t\t\t\t\t<Caption Height="15" InternalHeight="-2147483648" InternalWidth="-2147483648" Side="None" Visible="true" Width="80" X="{e["cx"]}" Y="{e["cy"]}"/>\n'
            f'{render_pts(e["pts"])}\n\t\t\t\t</Extend>'
        )
        z_conn += 2
    for inc in include_models:
        bx, by, bw, bh = bounds(inc["pts"])
        connectors.append(
            f'\t\t\t\t<Include Background="rgb(122, 207, 245)" ConnectorLabelOrientation="4" ConnectorLineJumps="4" ConnectorStyle="Follow Diagram" Foreground="rgb(0, 0, 0)" From="{inc["from_shape"]}" FromConnectType="0" FromPinType="1" FromShapeXDiff="0" FromShapeYDiff="0" Height="{bh}" Id="{inc["conn_id"]}" MetaModelElement="{inc["rel_id"]}" Model="{inc["rel_id"]}" ModelElementNameAlignment="9" PaintThroughLabel="2" RequestRebuild="false" RequestRebuildFromEnd="false" RequestRebuildToEnd="false" RequestResetCaption="false" RequestResetCaptionFitWidth="false" RequestResetCaptionSize="false" Selectable="true" ShowConnectorName="2" To="{inc["to_shape"]}" ToConnectType="0" ToPinType="1" ToShapeXDiff="0" ToShapeYDiff="0" UseFromShapeCenter="true" UseToShapeCenter="true" Width="{bw}" X="{bx}" Y="{by}" ZOrder="{z_conn}">\n'
            f'\t\t\t\t\t<ElementFont Color="rgb(0, 0, 0)" Name="Dialog" Size="11" Style="0"/>\n'
            f'\t\t\t\t\t<Line Cap="0" Color="rgb(0, 0, 0)" Transparency="0" Weight="1.0">\n\t\t\t\t\t\t<Stroke/>\n\t\t\t\t\t</Line>\n'
            f'\t\t\t\t\t<Caption Height="15" InternalHeight="-2147483648" InternalWidth="-2147483648" Side="None" Visible="true" Width="82" X="{inc["cx"]}" Y="{inc["cy"]}"/>\n'
            f'{render_pts(inc["pts"])}\n\t\t\t\t</Include>'
        )
        z_conn += 2
    for a in assoc_models:
        bx, by, bw, bh = bounds(a["pts"])
        mid_p = a["pts"][len(a["pts"]) // 2]
        connectors.append(
            f'\t\t\t\t<Association AssociationEndPropertyStringsAInternalHeight="-2147483648" AssociationEndPropertyStringsAInternalWidth="-2147483648" AssociationEndPropertyStringsBInternalHeight="-2147483648" AssociationEndPropertyStringsBInternalWidth="-2147483648" Background="rgb(122, 207, 245)" ConnectorLabelOrientation="4" ConnectorLineJumps="4" ConnectorStyle="Follow Diagram" CreatorDiagramType="UseCaseDiagram" Foreground="rgb(0, 0, 0)" From="{a["actor_sid"]}" FromConnectType="0" FromMultiplicityInternalHeight="-2147483648" FromMultiplicityInternalWidth="-2147483648" FromPinType="1" FromRoleInternalHeight="-2147483648" FromRoleInternalWidth="-2147483648" FromShapeXDiff="0" FromShapeYDiff="0" HasAssociationEndPropertyStringsAShape="false" HasAssociationEndPropertyStringsBShape="false" HasMultiplicityAShape="false" HasMultiplicityBShape="false" HasRoleAShape="false" HasRoleBShape="false" Height="{bh}" Id="{a["conn_id"]}" MetaModelElement="{a["rel_id"]}" Model="{a["rel_id"]}" ModelElementNameAlignment="9" PaintThroughLabel="2" RequestRebuild="false" RequestRebuildFromEnd="false" RequestRebuildToEnd="false" RequestResetCaption="false" RequestResetCaptionFitWidth="false" RequestResetCaptionSize="false" Selectable="true" ShowAssociationEndPropertyStrings="false" ShowConnectorName="2" ShowDirection="false" ShowFromMultiplicity="true" ShowFromRoleName="true" ShowFromRoleVisibility="true" ShowMultiplicityConstraints="false" ShowNavigationArrows="0" ShowOrderedMultiplicityConstraint="true" ShowStereotypes="true" ShowToMultiplicity="true" ShowToRoleName="true" ShowToRoleVisibility="true" ShowUniqueMultiplicityConstraint="true" SuppressImplied1MultiplicityForAssociationEnd="0" To="{a["uc_sid"]}" ToConnectType="0" ToMultiplicityInternalHeight="-2147483648" ToMultiplicityInternalWidth="-2147483648" ToPinType="1" ToRoleInternalHeight="-2147483648" ToRoleInternalWidth="-2147483648" ToShapeXDiff="0" ToShapeYDiff="0" UseFromShapeCenter="true" UseToShapeCenter="true" Width="{bw}" X="{bx}" Y="{by}" ZOrder="{z_conn}">\n'
            f'\t\t\t\t\t<ElementFont Color="rgb(0, 0, 0)" Name="Dialog" Size="11" Style="0"/>\n'
            f'\t\t\t\t\t<Line Cap="0" Color="rgb(0, 0, 0)" Transparency="0" Weight="1.0">\n\t\t\t\t\t\t<Stroke/>\n\t\t\t\t\t</Line>\n'
            f'\t\t\t\t\t<Caption Height="0" InternalHeight="-2147483648" InternalWidth="-2147483648" Side="None" Visible="true" Width="20" X="{mid_p[0]}" Y="{mid_p[1]}"/>\n'
            f'{render_pts(a["pts"])}\n\t\t\t\t</Association>'
        )
        z_conn += 2

    diagram_xml = (
        f'\t\t<UseCaseDiagram AlignToGrid="false" AutoFitShapesSize="false" ConnectionPointStyle="0" ConnectorLabelOrientation="0" ConnectorLineJumps="0" ConnectorLineJumpsSize="0" ConnectorModelElementNameAlignment="4" ConnectorStyle="1" DiagramBackground="rgb(255, 255, 255)" Editable="true" FilterByViewpointLegend="true" FollowDiagramParentElement="true" GridColor="rgb(192, 192, 192)" GridHeight="10" GridVisible="false" GridWidth="10" Height="700" HideConnectorIfFromToIsHidden="0" HideEmptyTaggedValues="false" Id="{diag_id}" ImageHeight="0" ImageScale="1.0" ImageWidth="0" InitializeDiagramForCreate="true" Maximized="true" ModelElementNameAlignment="4" Name="Subsystem 1: Authentication &amp; Account" PaintConnectorThroughLabel="1" PmAuthor="{AUTHOR}" PmCreateDateTime="{NOW}" PmLastModified="{NOW}" PointConnectorEndToCompartmentMember="true" QualityScore="-1" RequestFitSizeWithPromptUser="false" RequestValidateSnapToGrid="false" ShapePresentationOption="0" ShowActivityStateNodeCaption="524287" ShowAllocatedFrom="true" ShowAllocatedTo="true" ShowColorLegend="false" ShowConnectorLegend="false" ShowConnectorName="0" ShowConstraints="false" ShowDefaultPackage="false" ShowDiagramFrame="true" ShowExtendCondition="false" ShowInformationItemOption="2" ShowPMAuthor="false" ShowPMDifficulty="false" ShowPMDiscipline="false" ShowPMIteration="false" ShowPMPhase="false" ShowPMPriority="false" ShowPMStatus="false" ShowPMVersion="false" ShowPackageNameStyle="0" ShowRelationshipConstraintExpression="false" ShowShapeLegend="false" ShowShapeStereotypeIconName="true" ShowStereotypes="true" ShowTaggedValues="false" ShowUseCaseExtensionPoint="true" ShowUseCaseId="false" TeamworkCreateDateTime="0" TrimmedHeight="0" TrimmedWidth="0" UseCaseDisplayOption="0" Width="1520" X="0" Y="0" ZoomRatio="1.0" _actorDisplayOption="0" _globalPaletteOption="true">\n'
        f'\t\t\t<Shapes>\n{shapes_xml}\n\t\t\t</Shapes>\n'
        f'\t\t\t<Connectors>\n' + "\n".join(connectors) + '\n\t\t\t</Connectors>\n\t\t</UseCaseDiagram>'
    )

    full_xml = (
        project_open
        + "<Models>\n"
        + "\n".join(kept_lines)
        + "\n"
        + render_actor_model(guest_mid, guest_sid, "AC01", "Guest")
        + "\n"
        + system_model_xml
        + "\n"
        + render_actor_model(user_mid, user_sid, "AC02", "User")
        + "\n"
        + rel_container_xml
        + "\n\t</Models>\n\t<Diagrams>\n"
        + diagram_xml
        + "\n\t</Diagrams>\n</Project>\n"
    )
    PROJECT_XML.write_text(full_xml, encoding="utf-8")
    root = ET.parse(PROJECT_XML).getroot()
    ids = [el.attrib["Id"] for el in root.iter() if "Id" in el.attrib]
    assert len(ids) == len(set(ids)), "Duplicate IDs!"
    print(f"Generated Use Case XML: {PROJECT_XML} ({len(ids)} unique IDs)")


if __name__ == "__main__":
    build_auth_usecase_xml()
