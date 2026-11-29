"""Reusable reference builder for Visual Paradigm 16.1.1 PostgreSQL ORM/ERD XML + Crow's Foot SVG previews.

Grounded in docs/vp/class-diagram/project.xml template headers and lib01.jar PostgreSQL internal type IDs.
Import col(), SQL_TYPES, and build_orm_diagram() into module scripts, or pass --demo-dir to test on a sample schema.
"""

from __future__ import annotations

import argparse
import shutil
import subprocess
import sys
import tempfile
from pathlib import Path
from xml.sax.saxutils import escape

SCRIPTS_DIR = Path(__file__).resolve().parent.parent / "scripts"
sys.path.insert(0, str(SCRIPTS_DIR))

from audit_vp_orm import audit_orm_file  # noqa: E402
from vp_ortho_router import ZeroOverlapRouter  # noqa: E402

CHROME_EXE = Path(r"C:\Program Files\Google\Chrome\Application\chrome.exe")

# Verified PostgreSQL / VP internal SQL type mapping:
# (vp_type_str, type_internal_value, length, scale, user_type, id_generator)
SQL_TYPES: dict[str, tuple[str, int, int, int, str, str]] = {
    "uuid": ("uuid", 57, 0, 0, "", "uuid.string"),
    "uuid_fk": ("uuid", 57, 0, 0, "", "native"),
    "varchar20": ("varchar", 27, 20, 0, "", "native"),
    "varchar32": ("varchar", 27, 32, 0, "", "native"),
    "varchar50": ("varchar", 27, 50, 0, "", "native"),
    "varchar64": ("varchar", 27, 64, 0, "", "native"),
    "varchar80": ("varchar", 27, 80, 0, "", "native"),
    "varchar100": ("varchar", 27, 100, 0, "", "native"),
    "varchar128": ("varchar", 27, 128, 0, "", "native"),
    "varchar255": ("varchar", 27, 255, 0, "", "native"),
    "varchar500": ("varchar", 27, 500, 0, "", "native"),
    "text": ("text", 34, 0, 0, "", "native"),
    "int4": ("int4", 9, 0, 0, "", "native"),
    "int8": ("int8", 16, 0, 0, "", "native"),
    "numeric": ("numeric", 15, 0, 0, "", "native"),
    "numeric12": ("numeric", 15, 12, 0, "", "native"),
    "float8": ("float8", 6, 0, 0, "", "native"),
    "bool": ("bool", 1, 0, 0, "", ""),
    "date": ("date", 17, 0, 0, "", "native"),
    "time": ("time", 19, 0, 0, "", "native"),
    "timestamp": ("timestamp", 22, 0, 0, "", "native"),
    "timestamptz": ("timestamp($l) with time zone", 54, 0, 0, "", "native"),
    "bytea": ("bytea", 23, 0, 0, "", "native"),
    "jsonb": ("text", 34, 0, 0, "jsonb", "native"),
    "text_arr": ("text", 34, 0, 0, "text[]", "native"),
    "geometry": ("text", 34, 0, 0, "geometry", "native"),
}


class IdGen:
    def __init__(self, ns: str) -> None:
        self.ns = ns
        self.n = 0

    def next(self, prefix: str) -> str:
        self.n += 1
        return f"{self.ns}{prefix}{self.n:012d}"


def col(
    name: str,
    kind: str,
    *,
    nullable: bool = False,
    unique: bool = False,
    pk: bool = False,
) -> dict:
    """Create a column spec dictionary mapped to Visual Paradigm PostgreSQL metadata."""
    vtype, tiv, length, scale, utype, idgen = SQL_TYPES[kind]
    if pk:
        idgen = "uuid.string"
    elif kind == "bool":
        idgen = ""
    return {
        "name": name,
        "type": vtype,
        "type_internal": tiv,
        "length": length,
        "scale": scale,
        "user_type": utype,
        "id_gen": idgen,
        "pk": pk,
        "nullable": nullable,
        "unique": unique,
    }


def display_type_label(cdict: dict) -> str:
    if cdict["user_type"]:
        return f'{cdict["type"]} ({cdict["user_type"]})'
    if cdict["type"] == "varchar" and cdict["length"] > 0:
        return f'varchar({cdict["length"]})'
    if cdict["type"] == "numeric" and cdict["length"] > 0:
        return f'numeric({cdict["length"]}, {cdict["scale"]})'
    if cdict["type_internal"] == 54:
        return "timestamptz"
    return cdict["type"]


def extract_orm_header(template_xml: Path) -> tuple[str, str]:
    """Read header and <DataType> blocks from template XML and configure PostgreSQL dialect (256)."""
    src = template_xml.read_text(encoding="utf-8")
    project_open = src[: src.index("<Models>")]
    project_open = project_open.replace(
        '<OrmInfo DefaultDatabase="1" SupportDatabases="0"/>',
        '<OrmInfo DefaultDatabase="256" SupportDatabases="256"/>',
    )
    models_part = src[src.index("<Models>") : src.index("</Models>")]
    datatypes = [line for line in models_part.splitlines() if line.strip().startswith("<DataType ")]
    return project_open, "\n".join(datatypes)


def draw_crows_foot(svg_parts: list[str], p0: tuple[int, int], p1: tuple[int, int], mult: str) -> None:
    """Draw Crow's Foot / Bar / Circle notation at segment p0 -> p1 starting on box border p0."""
    dx = 1 if p1[0] > p0[0] else (-1 if p1[0] < p0[0] else 0)
    dy = 1 if p1[1] > p0[1] else (-1 if p1[1] < p0[1] else 0)
    px, py = -dy, dx
    if mult in ("1", "0..1"):
        bx, by = p0[0] + dx * 6, p0[1] + dy * 6
        svg_parts.append(f'<line x1="{bx - px*5}" y1="{by - py*5}" x2="{bx + px*5}" y2="{by + py*5}" stroke="#000" stroke-width="1.3"/>')
        if mult == "1":
            bx2, by2 = p0[0] + dx * 10, p0[1] + dy * 10
            svg_parts.append(f'<line x1="{bx2 - px*5}" y1="{by2 - py*5}" x2="{bx2 + px*5}" y2="{by2 + py*5}" stroke="#000" stroke-width="1.3"/>')
        else:
            cx, cy = p0[0] + dx * 13, p0[1] + dy * 13
            svg_parts.append(f'<circle cx="{cx}" cy="{cy}" r="3.5" fill="#fff" stroke="#000" stroke-width="1.2"/>')
    else:
        sx, sy = p0[0] + dx * 9, p0[1] + dy * 9
        svg_parts.append(f'<line x1="{sx}" y1="{sy}" x2="{p0[0] + px*5}" y2="{p0[1] + py*5}" stroke="#000" stroke-width="1.2"/>')
        svg_parts.append(f'<line x1="{sx}" y1="{sy}" x2="{p0[0] - px*5}" y2="{p0[1] - py*5}" stroke="#000" stroke-width="1.2"/>')
        if mult == "0..*":
            cx, cy = p0[0] + dx * 14, p0[1] + dy * 14
            svg_parts.append(f'<circle cx="{cx}" cy="{cy}" r="3.5" fill="#fff" stroke="#000" stroke-width="1.2"/>')
        elif mult == "1..*":
            bx, by = p0[0] + dx * 12, p0[1] + dy * 12
            svg_parts.append(f'<line x1="{bx - px*5}" y1="{by - py*5}" x2="{bx + px*5}" y2="{by + py*5}" stroke="#000" stroke-width="1.3"/>')


def screenshot_html(html_path: Path, png_path: Path, width: int, height: int) -> None:
    png_path.parent.mkdir(parents=True, exist_ok=True)
    with tempfile.TemporaryDirectory(prefix="vp-orm-chrome-") as prof:
        subprocess.run(
            [
                str(CHROME_EXE),
                "--headless=new",
                "--disable-gpu",
                f"--user-data-dir={prof}",
                f"--window-size={width + 40},{height + 40}",
                "--hide-scrollbars",
                f"--screenshot={png_path}",
                html_path.as_uri(),
            ],
            check=True,
            stdout=subprocess.DEVNULL,
            stderr=subprocess.DEVNULL,
        )


def build_orm_diagram(
    spec: dict,
    table_cols: dict[str, tuple[str, list[dict]]],
    template_xml: Path,
    data_zip: Path,
    out_xml: Path,
    preview_png: Path | None = None,
    author: str = "PCM",
    timestamp: str = "2026-11-28T15:00:00.000",
) -> dict[str, int | float]:
    """Generate a validated Visual Paradigm ORM XML diagram and optional Chrome PNG preview."""
    out_xml.parent.mkdir(parents=True, exist_ok=True)
    if data_zip.exists():
        shutil.copy2(data_zip, out_xml.parent / "data.zip")

    ids = IdGen(spec["id_prefix"])
    project_open, datatypes_xml = extract_orm_header(template_xml)
    project_open = project_open.replace('Name="class-payment"', f'Name="{escape(out_xml.stem)}"')
    diag_id = ids.next("OD")

    cols, rows = spec["cols"], spec["rows"]
    grid_tbls: list[list[dict | None]] = [[None] * cols for _ in range(rows)]
    tbl_info: dict[str, dict] = {}
    ROW_H, HEADER_H = 18, 22

    for tspec in spec["tables"]:
        cname = tspec["class_name"]
        tbl_name, tcols = table_cols[cname]
        max_name = max(len(citem["name"]) for citem in tcols)
        max_type = max(len(display_type_label(citem)) for citem in tcols)
        name_w = round(max_name * 6.6)
        type_w = round(max_type * 6.4)
        w = max(240, 22 + name_w + 16 + type_w + 42, len(tbl_name) * 7 + 40)
        h = HEADER_H + ROW_H * len(tcols)

        col_objs = []
        for citem in tcols:
            co = dict(citem)
            co["id"] = ids.next("DC")
            co["fk_constraints"] = []
            col_objs.append(co)

        info = {
            "key": tspec["key"],
            "class_name": cname,
            "name": tbl_name,
            "col": tspec["col"],
            "row": tspec["row"],
            "w": w,
            "h": h,
            "type_rel_x": 22 + name_w + 16,
            "cols": col_objs,
            "col_by_name": {co["name"]: co for co in col_objs},
            "model_id": ids.next("TM"),
            "shape_id": ids.next("TS"),
            "from_fks": [],
            "to_fks": [],
        }
        tbl_info[tspec["key"]] = info
        grid_tbls[tspec["row"]][tspec["col"]] = info

    outer_margin = spec.get("outer_margin", 150)
    col_gap = spec.get("col_gap", 180)
    row_gap = spec.get("row_gap", 170)

    col_widths = [max((grid_tbls[r][c]["w"] for r in range(rows) if grid_tbls[r][c]), default=220) for c in range(cols)]
    row_heights = [max((grid_tbls[r][c]["h"] for c in range(cols) if grid_tbls[r][c]), default=150) for r in range(rows)]

    col_x, col_right, cur_x = {}, {}, outer_margin
    for c_idx in range(cols):
        col_x[c_idx], col_right[c_idx] = cur_x, cur_x + col_widths[c_idx]
        cur_x += col_widths[c_idx] + col_gap

    row_y, row_bottom, cur_y = {}, {}, outer_margin
    for r_idx in range(rows):
        row_y[r_idx], row_bottom[r_idx] = cur_y, cur_y + row_heights[r_idx]
        cur_y += row_heights[r_idx] + row_gap

    for info in tbl_info.values():
        info["x"] = col_x[info["col"]] + (col_widths[info["col"]] - info["w"]) // 2
        info["y"] = row_y[info["row"]] + (row_heights[info["row"]] - info["h"]) // 2
        info["cx"] = info["x"] + info["w"] // 2
        info["cy"] = info["y"] + info["h"] // 2

    total_w = col_right[cols - 1] + outer_margin
    total_h = row_bottom[rows - 1] + outer_margin

    router = ZeroOverlapRouter(
        tbl_info, col_x, col_right, row_y, row_bottom, cols, rows,
        outer_margin=outer_margin, num_lanes=11, lane_step=12,
    )

    ordered_fks = sorted(
        spec["foreign_keys"],
        key=lambda f: abs(tbl_info[f["from"]]["col"] - tbl_info[f["to"]]["col"])
        + abs(tbl_info[f["from"]]["row"] - tbl_info[f["to"]]["row"]),
    )
    fk_items = []
    for fspec in ordered_fks:
        fk, tk = fspec["from"], fspec["to"]
        parent_tbl, child_tbl = tbl_info[fk], tbl_info[tk]
        parent_pk = parent_tbl["col_by_name"]["id"]
        child_col = child_tbl["col_by_name"][fspec["fk_col"]]
        rel_id, conn_id, fkc_id = ids.next("FK"), ids.next("FC"), ids.next("KC")
        parent_tbl["from_fks"].append(rel_id)
        child_tbl["to_fks"].append(rel_id)
        child_col["fk_constraints"].append({"id": fkc_id, "fk_id": rel_id, "ref_col": parent_pk["id"]})
        pts = router.route_pair(fk, tk)
        xs, ys = [p[0] for p in pts], [p[1] for p in pts]
        fk_items.append({
            "rel_id": rel_id,
            "conn_id": conn_id,
            "from": parent_tbl,
            "to": child_tbl,
            "from_mult": fspec["from_mult"],
            "to_mult": fspec["to_mult"],
            "on_delete": fspec.get("on_delete", ""),
            "pts": pts,
            "bbox": (min(xs) - 10, min(ys) - 10, max(20, max(xs) - min(xs) + 20), max(20, max(ys) - min(ys) + 20)),
            "cap_pos": pts[len(pts) // 2],
        })

    fk_models_xml = [
        f'\t\t\t\t\t\t<DBForeignKey BacklogActivityId="0" DataModel="Physical" Documentation_plain="" '
        f'ForeignKeyRelationshipPattern="{{association_name}}" From="{it["from"]["model_id"]}" '
        f'FromMultiplicity="{escape(it["from_mult"])}" FromPhrase_IsNull="true" Id="{it["rel_id"]}" '
        f'Identifying="false" Name="" OnDelete="{escape(it["on_delete"])}" OnUpdate="" PmAuthor="{author}" '
        f'PmCreateDateTime="{timestamp}" PmLastModified="{timestamp}" QualityReason_IsNull="true" QualityScore="-1" '
        f'Subtype="false" SyncToAssociation="Yes" SyncType="Not Sync" To="{it["to"]["model_id"]}" '
        f'ToMultiplicity="{escape(it["to_mult"])}" ToPhrase_IsNull="true" UserIDLastNumericValue="0" UserID_IsNull="true">\n'
        f'\t\t\t\t\t\t\t<MasterView>\n\t\t\t\t\t\t\t\t<DBForeignKey Idref="{it["conn_id"]}" Name=""/>\n\t\t\t\t\t\t\t</MasterView>\n'
        f'\t\t\t\t\t\t</DBForeignKey>'
        for it in fk_items
    ]

    rel_container_xml = (
        f'\t\t<ModelRelationshipContainer BacklogActivityId="0" Documentation_plain="" Id="{ids.next("RC")}" Name="relationships" PmAuthor="{author}" PmCreateDateTime="{timestamp}" PmLastModified="{timestamp}" QualityReason_IsNull="true" QualityScore="-1" UserIDLastNumericValue="0" UserID_IsNull="true">\n'
        f'\t\t\t<ModelChildren>\n'
        f'\t\t\t\t<ModelRelationshipContainer BacklogActivityId="0" Documentation_plain="" Id="{ids.next("RC")}" Name="DBForeignKey" PmAuthor="{author}" PmCreateDateTime="{timestamp}" PmLastModified="{timestamp}" QualityReason_IsNull="true" QualityScore="-1" UserIDLastNumericValue="0" UserID_IsNull="true">\n'
        f'\t\t\t\t\t<ModelChildren>\n' + "\n".join(fk_models_xml) + "\n\t\t\t\t\t</ModelChildren>\n"
        f'\t\t\t\t</ModelRelationshipContainer>\n\t\t\t</ModelChildren>\n\t\t</ModelRelationshipContainer>'
    )

    tbl_models_xml = []
    for info in tbl_info.values():
        col_xmls = []
        for cobj in info["cols"]:
            ut_attr = f' UserType="{escape(cobj["user_type"])}"' if cobj["user_type"] else ""
            idgen_attr = f' IdGenerator="{escape(cobj["id_gen"])}"' if cobj["id_gen"] else ""
            if cobj["fk_constraints"]:
                fkc_lines = "\n".join(
                    f'\t\t\t\t\t\t<DBForeignKeyConstraint BacklogActivityId="0" Documentation_plain="" ForeignKey="{fkc["fk_id"]}" '
                    f'Id="{fkc["id"]}" Name="" PmAuthor="{author}" PmCreateDateTime="{timestamp}" PmLastModified_IsNull="true" '
                    f'QualityReason_IsNull="true" QualityScore="-1" RefColumn="{fkc["ref_col"]}" UserIDLastNumericValue="0" UserID_IsNull="true"/>'
                    for fkc in cobj["fk_constraints"]
                )
                fk_tag = f'>\n\t\t\t\t\t<ForeignKeyConstraints>\n{fkc_lines}\n\t\t\t\t\t</ForeignKeyConstraints>\n\t\t\t\t</DBColumn>'
            else:
                fk_tag = "/>"
            col_xmls.append(
                f'\t\t\t\t<DBColumn BacklogActivityId="0" CheckConstraint_IsNull="true" Collation_IsNull="true" DDLClauses_IsNull="true" '
                f'DbColumnName_IsNull="true" DefaultValue_IsNull="true" Documentation_plain="" ForeignKeyNamePattern_IsNull="true" '
                f'Generated="Unspecified" Id="{cobj["id"]}"{idgen_attr} IdentityIncrement="-1" IdentitySeed="-1" Index="false" '
                f'Length="{cobj["length"]}" Name="{escape(cobj["name"])}" Nullable="{"true" if cobj["nullable"] else "false"}" '
                f'PmAuthor="{author}" PmCreateDateTime="{timestamp}" PmLastModified="{timestamp}" PrimaryKey="{"true" if cobj["pk"] else "false"}" '
                f'QualityReason_IsNull="true" QualityScore="-1" Scale="{cobj["scale"]}" SequenceAllocationSize="-1" '
                f'SyncToAttribute="Yes" SyncType="Not Sync" Type="{escape(cobj["type"])}" TypeName_IsNull="true" '
                f'Type_internalValue="{cobj["type_internal"]}" Unique="{"true" if cobj["unique"] else "false"}"{ut_attr} '
                f'UserIDLastNumericValue="0" UserID_IsNull="true"{fk_tag}'
            )
        rel_refs = []
        if info["from_fks"]:
            rel_refs.append("\t\t\t<FromSimpleRelationships>\n" + "\n".join(f'\t\t\t\t<DBForeignKey Idref="{r}" Name=""/>' for r in info["from_fks"]) + "\n\t\t\t</FromSimpleRelationships>")
        if info["to_fks"]:
            rel_refs.append("\t\t\t<ToSimpleRelationships>\n" + "\n".join(f'\t\t\t\t<DBForeignKey Idref="{r}" Name=""/>' for r in info["to_fks"]) + "\n\t\t\t</ToSimpleRelationships>")
        rel_refs_xml = ("\n" + "\n".join(rel_refs)) if rel_refs else ""
        tbl_models_xml.append(
            f'\t\t<DBTable BacklogActivityId="0" DDLClauses_IsNull="true" DataModel="Physical" Documentation_plain="" Location_IsNull="true" '
            f'Id="{info["model_id"]}" Name="{escape(info["name"])}" OrmSyncState="Not Sync" PmAuthor="{author}" '
            f'PmCreateDateTime="{timestamp}" PmLastModified="{timestamp}" PrimaryKeyClustered="Unspecified" PrimaryKeyConstraintNamePattern="" '
            f'PrimaryKeyConstraintName_IsNull="true" PrimaryKeyDDLClauses_IsNull="true" QualityReason_IsNull="true" QualityScore="-1" '
            f'SyncType="Not Sync" Temporal="false" TemporalEndTimeColumn_IsNull="true" TemporalHistoryTable_IsNull="true" '
            f'TemporalStartTimeColumn_IsNull="true" Type="0" Unlogged="false" UserIDLastNumericValue="0" UserID_IsNull="true">\n'
            f'\t\t\t<ModelChildren>\n' + "\n".join(col_xmls) + f'\n\t\t\t</ModelChildren>{rel_refs_xml}\n'
            f'\t\t\t<MasterView>\n\t\t\t\t<DBTable Idref="{info["shape_id"]}" Name="{escape(info["name"])}"/>\n\t\t\t</MasterView>\n\t\t</DBTable>'
        )

    tbl_shapes_xml = [
        f'\t\t\t\t<DBTable Background="rgb(245, 182, 122)" ColSortType="0" ConnectToPoint="true" ConnectionPointType="2" '
        f'CoverConnector="false" CreatorDiagramType="ORMDiagram" Foreground="rgb(0, 0, 0)" Height="{info["h"]}" Id="{info["shape_id"]}" '
        f'MetaModelElement="{info["model_id"]}" Model="{info["model_id"]}" ModelElementNameAlignment="9" Name="{escape(info["name"])}" '
        f'OverrideAppearanceWithStereotypeIcon="true" ParentConnectorDTheta="0.0" ParentConnectorHeaderLength="40" '
        f'ParentConnectorLineLength="10" PresentationOption="4" PrimitiveShapeType="0" RequestDefaultSize="false" RequestFitSize="false" '
        f'RequestFitSizeFromCenter="false" RequestResetCaption="false" RequestResetCaptionFitWidth="false" RequestResetCaptionSize="false" '
        f'RequestSetSizeOption="0" Selectable="true" ShowAllocatedFrom="0" ShowAllocatedTo="0" ShowColumnStereotypes="0" ShowColumnsMode="0" '
        f'ShowStereotypeIconName="0" ShowTaggedValues="0" Width="{info["w"]}" X="{info["x"]}" Y="{info["y"]}" ZOrder="{10 + idx * 2}">\n'
        f'\t\t\t\t\t<ElementFont Color="rgb(0, 0, 0)" Name="Dialog" Size="11" Style="0"/>\n'
        f'\t\t\t\t\t<Line Cap="0" Color="rgb(0, 0, 0)" Transparency="0" Weight="1.0">\n\t\t\t\t\t\t<Stroke/>\n\t\t\t\t\t</Line>\n'
        f'\t\t\t\t\t<Caption Height="15" InternalHeight="-2147483648" InternalWidth="-2147483648" Side="FreeMove" Visible="true" Width="{info["w"]}" X="0" Y="0"/>\n'
        f'\t\t\t\t\t<FillColor Color="rgb(245, 182, 122)" Style="1" Transparency="0" Type="1"/>\n\t\t\t\t\t<CompartmentFont Value="none"/>\n\t\t\t\t</DBTable>'
        for idx, info in enumerate(tbl_info.values())
    ]

    fk_conns_xml = []
    for idx, it in enumerate(fk_items):
        bx, by, bw, bh = it["bbox"]
        mx, my = it["cap_pos"]
        pts_xml = "\n".join(f'\t\t\t\t\t\t<Point X="{x}.0" Y="{y}.0"/>' for x, y in it["pts"])
        fk_conns_xml.append(
            f'\t\t\t\t<DBForeignKey Background="rgb(122, 207, 245)" ConnectorLabelOrientation="4" ConnectorLineJumps="4" '
            f'ConnectorStyle="Follow Diagram" CreatorDiagramType="ORMDiagram" Foreground="rgb(0, 0, 0)" From="{it["from"]["shape_id"]}" '
            f'FromConnectType="0" FromPinType="1" FromShapeXDiff="0" FromShapeYDiff="0" HasFromLabel="false" HasToLabel="false" '
            f'Height="{bh}" Id="{it["conn_id"]}" MetaModelElement="{it["rel_id"]}" Model="{it["rel_id"]}" ModelElementNameAlignment="9" '
            f'Name="" PaintThroughLabel="2" RequestRebuild="false" RequestRebuildFromEnd="false" RequestRebuildToEnd="false" '
            f'RequestResetCaption="false" RequestResetCaptionFitWidth="false" RequestResetCaptionSize="false" RequestResetLabels="false" '
            f'Selectable="true" ShowConnectorName="2" To="{it["to"]["shape_id"]}" ToConnectType="0" ToPinType="1" ToShapeXDiff="0" '
            f'ToShapeYDiff="0" UseFromShapeCenter="true" UseToShapeCenter="true" Width="{bw}" X="{bx}" Y="{by}" ZOrder="{100 + idx * 2}">\n'
            f'\t\t\t\t\t<ElementFont Color="rgb(0, 0, 0)" Name="Dialog" Size="11" Style="0"/>\n'
            f'\t\t\t\t\t<Line Cap="0" Color="rgb(0, 0, 0)" Transparency="0" Weight="1.0">\n\t\t\t\t\t\t<Stroke/>\n\t\t\t\t\t</Line>\n'
            f'\t\t\t\t\t<Caption Height="0" InternalHeight="-2147483648" InternalWidth="-2147483648" Side="None" Visible="true" Width="20" X="{mx}" Y="{my}"/>\n'
            f'\t\t\t\t\t<Points>\n{pts_xml}\n\t\t\t\t\t</Points>\n\t\t\t\t</DBForeignKey>'
        )

    out_xml.write_text(
        f'{project_open}<Models>\n{datatypes_xml}\n{rel_container_xml}\n' + "\n".join(tbl_models_xml)
        + f'\n\t</Models>\n\t<Diagrams>\n'
        f'\t\t<ORMDiagram AlignToGrid="false" AutoFitShapesSize="false" ConnectionPointStyle="0" ConnectorLabelOrientation="0" '
        f'ConnectorLineJumps="0" ConnectorLineJumpsSize="0" ConnectorModelElementNameAlignment="4" ConnectorStyle="1" '
        f'DiagramBackground="rgb(255, 255, 255)" Editable="true" FilterByViewpointLegend="true" FollowDiagramParentElement="true" '
        f'ForeignKeyArrowHeadSize="3" GridColor="rgb(192, 192, 192)" GridHeight="10" GridVisible="false" GridWidth="10" '
        f'Height="{total_h}" HideConnectorIfFromToIsHidden="0" HideEmptyTaggedValues="false" Id="{diag_id}" ImageHeight="0" '
        f'ImageScale="1.0" ImageWidth="0" InitializeDiagramForCreate="true" Maximized="true" ModelElementNameAlignment="4" '
        f'Name="{escape(spec["diagram_name"])}" PaintConnectorThroughLabel="1" PmAuthor="{author}" PmCreateDateTime="{timestamp}" '
        f'PmLastModified="{timestamp}" PointConnectorEndToCompartmentMember="true" QualityScore="-1" RequestFitSizeWithPromptUser="false" '
        f'RequestSyncView="false" RequestValidateSnapToGrid="false" ShapePresentationOption="0" ShowActivityStateNodeCaption="524287" '
        f'ShowAllocatedFrom="true" ShowAllocatedTo="true" ShowColorLegend="false" ShowConnectorLegend="false" ShowConnectorName="0" '
        f'ShowConstraints="false" ShowDefaultPackage="true" ShowInformationItemOption="2" ShowPMAuthor="false" ShowPMDifficulty="false" '
        f'ShowPMDiscipline="false" ShowPMIteration="false" ShowPMPhase="false" ShowPMPriority="false" ShowPMStatus="false" '
        f'ShowPMVersion="false" ShowPackageNameStyle="0" ShowRelationshipConstraintExpression="false" ShowShapeLegend="false" '
        f'ShowShapeStereotypeIconName="true" ShowStereotypes="true" ShowTaggedValues="false" TeamworkCreateDateTime="0" '
        f'TrimmedHeight="0" TrimmedWidth="0" View="0" Width="{total_w}" X="0" Y="0" ZoomRatio="1.0" '
        f'_alignColumnProperties="true" _columnConstraintsDisplayOption="2" _globalPaletteOption="true" '
        f'_pointForeignKeyEndToColumn="false" _showColumnDefaultValue="false" _showColumnTypes="true" '
        f'_showColumnUserType="true" _showExtraColumnProperties="true">\n'
        f'\t\t\t<Shapes>\n' + "\n".join(tbl_shapes_xml) + "\n\t\t\t</Shapes>\n"
        f'\t\t\t<Connectors>\n' + "\n".join(fk_conns_xml) + "\n\t\t\t</Connectors>\n"
        f'\t\t</ORMDiagram>\n\t</Diagrams>\n</Project>\n',
        encoding="utf-8",
    )

    metrics = audit_orm_file(out_xml)

    if preview_png is not None and CHROME_EXE.exists():
        svg_parts = [f'<svg viewBox="0 0 {total_w} {total_h}" width="{total_w}" height="{total_h}" xmlns="http://www.w3.org/2000/svg" style="background:#fff;font-family:Dialog,Segoe UI,Arial,sans-serif;">']
        for it in fk_items:
            pts = it["pts"]
            pstr = " ".join(f"{x},{y}" for x, y in pts)
            svg_parts.append(f'<polyline points="{pstr}" fill="none" stroke="#000" stroke-width="1.2" stroke-dasharray="5,4"/>')
            draw_crows_foot(svg_parts, pts[0], pts[1], it["from_mult"])
            draw_crows_foot(svg_parts, pts[-1], pts[-2], it["to_mult"])
        for info in tbl_info.values():
            x, y, w, h = info["x"], info["y"], info["w"], info["h"]
            svg_parts.append(f'<rect x="{x}" y="{y}" width="{w}" height="{h}" rx="7" ry="7" fill="rgb(245,182,122)" stroke="#000" stroke-width="1.3"/>')
            svg_parts.append(f'<line x1="{x}" y1="{y + HEADER_H}" x2="{x + w}" y2="{y + HEADER_H}" stroke="#000" stroke-width="1.1"/>')
            svg_parts.append(f'<text x="{x + w/2}" y="{y + 15}" font-size="11.5" font-weight="700" text-anchor="middle">{escape(info["name"])}</text>')
            type_x = x + info["type_rel_x"]
            for i, cobj in enumerate(info["cols"]):
                ry = y + HEADER_H + i * ROW_H
                if i > 0:
                    svg_parts.append(f'<line x1="{x}" y1="{ry}" x2="{x + w}" y2="{ry}" stroke="#c98d52" stroke-width="0.6"/>')
                ty = ry + 13
                is_fk = bool(cobj["fk_constraints"])
                if cobj["pk"]:
                    svg_parts.append(f'<circle cx="{x + 11}" cy="{ty - 4}" r="3.2" fill="#ffd43b" stroke="#855b00" stroke-width="0.9"/>')
                elif is_fk:
                    svg_parts.append(f'<circle cx="{x + 11}" cy="{ty - 4}" r="3.2" fill="#40c057" stroke="#186026" stroke-width="0.9"/>')
                else:
                    svg_parts.append(f'<rect x="{x + 8}" y="{ty - 8}" width="6" height="8" rx="1" fill="#74c0fc" stroke="#1864ab" stroke-width="0.8"/>')
                fw, fs = ("700" if cobj["pk"] else "400"), ("italic" if is_fk else "normal")
                svg_parts.append(f'<text x="{x + 21}" y="{ty}" font-size="10.5" font-weight="{fw}" font-style="{fs}">{escape(cobj["name"])}</text>')
                svg_parts.append(f'<text x="{type_x}" y="{ty}" font-size="10.2" font-weight="{fw}" font-style="{fs}">{escape(display_type_label(cobj))}</text>')
                badge_x = x + w - 26
                if cobj["unique"]:
                    svg_parts.append(f'<text x="{badge_x}" y="{ty}" font-size="10.5" font-weight="800" fill="#c92a2a">U</text>')
                    badge_x += 12
                if cobj["nullable"]:
                    svg_parts.append(f'<rect x="{badge_x}" y="{ty - 9}" width="10" height="11" rx="1" fill="#f1f3f5" stroke="#495057" stroke-width="0.8"/>')
                    svg_parts.append(f'<text x="{badge_x + 5}" y="{ty}" font-size="9" font-weight="700" text-anchor="middle" fill="#212529">N</text>')
        svg_parts.append("</svg>")
        with tempfile.TemporaryDirectory(prefix="vp-orm-html-") as tmpd:
            html_p = Path(tmpd) / "preview.html"
            html_p.write_text(f"<!DOCTYPE html><html><body style='margin:0'>{''.join(svg_parts)}</body></html>", encoding="utf-8")
            screenshot_html(html_p, preview_png, total_w, total_h)

    return metrics


def main() -> None:
    parser = argparse.ArgumentParser(description="Demo/verify the ORM diagram generator in a target directory.")
    parser.add_argument("--demo-dir", type=Path, help="Output directory to write demo ORM XML and PNG preview")
    args = parser.parse_args()
    if not args.demo_dir:
        parser.print_help()
        return

    root = Path(__file__).resolve().parents[4]
    tmpl = root / "docs" / "vp" / "class-diagram" / "project.xml"
    dzip = root / "docs" / "vp" / "data.zip"
    sample_cols = {
        "User": ("tblUser", [col("id", "uuid", pk=True), col("email", "varchar255", unique=True), col("createdAt", "timestamp")]),
        "PaymentOrder": ("tblPaymentOrder", [col("id", "uuid", pk=True), col("userId", "uuid_fk"), col("orderCode", "int8", unique=True), col("amount", "numeric12")]),
    }
    sample_spec = {
        "id_prefix": "DMO",
        "diagram_name": "Demo ORM Diagram",
        "cols": 2,
        "rows": 1,
        "tables": [{"key": "user", "class_name": "User", "col": 0, "row": 0}, {"key": "order", "class_name": "PaymentOrder", "col": 1, "row": 0}],
        "foreign_keys": [{"from": "user", "to": "order", "fk_col": "userId", "from_mult": "1", "to_mult": "0..*", "on_delete": "Cascade"}],
    }
    m = build_orm_diagram(sample_spec, sample_cols, tmpl, dzip, args.demo_dir / "orm-demo.xml", args.demo_dir / "orm-demo.png")
    print("Demo ORM generated:", m)


if __name__ == "__main__":
    main()
