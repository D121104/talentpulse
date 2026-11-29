"""Validate Visual Paradigm 16.1.1 ORM/ERD XML semantics, FK direction, sizing, and Class parity."""

from __future__ import annotations

import argparse
import sys
import xml.etree.ElementTree as ET
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from vp_ortho_router import audit_vp_xml  # noqa: E402

VALID_PG_INTERNAL_TYPES = {1, 6, 9, 15, 16, 17, 19, 22, 23, 27, 34, 54, 57}


def audit_orm_file(orm_path: Path, class_xml_path: Path | None = None) -> dict[str, int | float]:
    """Run ORM schema, foreign key, height formula, geometry, and optional Class parity checks."""
    geom = audit_vp_xml(orm_path)
    assert geom["non_ortho"] == 0, f"Non-orthogonal segments: {geom['non_ortho']}"
    assert geom["box_hits"] == 0, f"Connectors intersecting boxes: {geom['box_hits']}"
    assert geom["u_turns"] == 0, f"Connector U-turns: {geom['u_turns']}"
    assert geom["col_overlaps"] == 0, f"Collinear connector overlaps: {geom['col_overlaps']}"

    root = ET.parse(orm_path).getroot()
    orm_info = root.find("./ProjectInfo/OrmInfo")
    assert orm_info is not None and orm_info.attrib.get("DefaultDatabase") == "256", (
        "OrmInfo must set DefaultDatabase='256' for PostgreSQL"
    )

    all_ids = {el.attrib["Id"]: el for el in root.iter() if "Id" in el.attrib}
    models = root.find("./Models")
    assert models is not None

    o_tables = {t.attrib["Name"]: t for t in models.findall("./DBTable")}
    assert o_tables, "No DBTable models found in ORM XML"
    tbl_by_id = {t.attrib["Id"]: t for t in o_tables.values()}
    fk_models = {fk.attrib["Id"]: fk for fk in models.findall(".//DBForeignKey") if "Id" in fk.attrib}

    # Check table heights against Visual Paradigm 22 + 18 * cols formula
    diag = root.find("./Diagrams/ORMDiagram")
    assert diag is not None, "Missing ORMDiagram element"
    shapes_by_model = {sh.attrib["Model"]: sh for sh in diag.findall("./Shapes/DBTable")}

    pk_cnt = fk_col_cnt = null_cnt = not_null_cnt = uniq_cnt = 0
    for tname, t in o_tables.items():
        cols = t.findall("./ModelChildren/DBColumn")
        assert cols, f"{tname} has zero columns"
        pks = [col for col in cols if col.attrib.get("PrimaryKey") == "true"]
        assert len(pks) == 1 and pks[0].attrib.get("Nullable") == "false", (
            f"{tname} must have exactly one NOT NULL primary key"
        )
        pk_cnt += 1

        if t.attrib["Id"] in shapes_by_model:
            sh = shapes_by_model[t.attrib["Id"]]
            sh_h = int(float(sh.attrib["Height"]))
            expected_h = 22 + 18 * len(cols)
            assert abs(sh_h - expected_h) <= 2, (
                f"{tname} shape Height={sh_h}, expected ~{expected_h} (22 + 18 * {len(cols)})"
            )

        from_refs = {r.attrib["Idref"] for r in t.findall("./FromSimpleRelationships/DBForeignKey")}
        to_refs = {r.attrib["Idref"] for r in t.findall("./ToSimpleRelationships/DBForeignKey")}
        expected_from = {fk_id for fk_id, fk in fk_models.items() if fk.attrib["From"] == t.attrib["Id"]}
        expected_to = {fk_id for fk_id, fk in fk_models.items() if fk.attrib["To"] == t.attrib["Id"]}
        assert from_refs == expected_from, f"{tname} FromSimpleRelationships mismatch"
        assert to_refs == expected_to, f"{tname} ToSimpleRelationships mismatch"

        for col in cols:
            if col.attrib.get("Nullable") == "true":
                null_cnt += 1
            else:
                not_null_cnt += 1
            if col.attrib.get("Unique") == "true":
                uniq_cnt += 1

            tiv = int(col.attrib["Type_internalValue"])
            assert tiv in VALID_PG_INTERNAL_TYPES, f"Unexpected Type_internalValue={tiv} on {tname}.{col.attrib['Name']}"

            for fkc in col.findall("./ForeignKeyConstraints/DBForeignKeyConstraint"):
                fk_col_cnt += 1
                assert fkc.attrib["ForeignKey"] in fk_models, f"Unknown FK {fkc.attrib['ForeignKey']}"
                assert fkc.attrib["RefColumn"] in all_ids, f"Unknown RefColumn {fkc.attrib['RefColumn']}"
                assert col.attrib["Type"] == "uuid" and tiv == 57, (
                    f"FK column {tname}.{col.attrib['Name']} must be uuid (Type_internalValue=57)"
                )

    assert fk_col_cnt == len(fk_models), f"FK constraint count ({fk_col_cnt}) != DBForeignKey count ({len(fk_models)})"

    # Verify Parent (From: 1 / 0..1) -> Child (To: * / 1) semantics and FK nullability parity
    col_by_id = {c.attrib["Id"]: (t.attrib["Name"], c) for t in o_tables.values() for c in t.findall("./ModelChildren/DBColumn")}
    for tname, t in o_tables.items():
        for col in t.findall("./ModelChildren/DBColumn"):
            for fkc in col.findall("./ForeignKeyConstraints/DBForeignKeyConstraint"):
                fkm = fk_models[fkc.attrib["ForeignKey"]]
                parent_t = tbl_by_id[fkm.attrib["From"]].attrib["Name"]
                child_t = tbl_by_id[fkm.attrib["To"]].attrib["Name"]
                assert child_t == tname, f"FK {fkm.attrib['Id']} points To={child_t}, expected {tname}"
                ref_t, ref_col = col_by_id[fkc.attrib["RefColumn"]]
                assert ref_t == parent_t and ref_col.attrib["PrimaryKey"] == "true", (
                    f"FK {fkm.attrib['Id']} RefColumn must reference PK of {parent_t}"
                )
                fm = fkm.attrib["FromMultiplicity"]
                tm = fkm.attrib["ToMultiplicity"]
                assert fm in ("1", "0..1"), f"Invalid parent multiplicity {fm} on {parent_t} -> {child_t}"
                assert tm in ("0..*", "1..*", "1", "0..1"), f"Invalid child multiplicity {tm}"
                if col.attrib["Nullable"] == "true":
                    assert fm == "0..1", f"Nullable FK {child_t}.{col.attrib['Name']} requires FromMultiplicity='0..1', got '{fm}'"
                else:
                    assert fm == "1", f"NOT NULL FK {child_t}.{col.attrib['Name']} requires FromMultiplicity='1', got '{fm}'"

    if class_xml_path is not None:
        ct = ET.parse(class_xml_path).getroot()
        c_classes = {
            c.attrib["Name"]: [a.attrib["Name"] for a in c.findall("./ModelChildren/Attribute")]
            for c in ct.find("./Models").iter("Class")
            if "Id" in c.attrib and "Idref" not in c.attrib
        }
        assert len(c_classes) == len(o_tables), f"Class count ({len(c_classes)}) != ORM table count ({len(o_tables)})"
        for cname, cattrs in c_classes.items():
            tname = "tbl" + cname
            assert tname in o_tables, f"Missing ORM table {tname} for class {cname}"
            tcols = [col.attrib["Name"] for col in o_tables[tname].findall("./ModelChildren/DBColumn")]
            assert cattrs == tcols, f"Attribute/column mismatch in {tname}: {set(cattrs) ^ set(tcols)}"

    return {
        "tables": len(o_tables),
        "total_cols": null_cnt + not_null_cnt,
        "pk": pk_cnt,
        "fk": fk_col_cnt,
        "not_null": not_null_cnt,
        "nullable": null_cnt,
        "unique": uniq_cnt,
        **geom,
    }


def main() -> None:
    parser = argparse.ArgumentParser(description="Validate Visual Paradigm PostgreSQL ORM XML and optional Class parity.")
    parser.add_argument("--orm", required=True, help="Path to ORM XML file (orm-*.xml)")
    parser.add_argument("--class-xml", required=False, help="Optional Class Diagram XML for 1:1 tbl<Class> and column parity")
    args = parser.parse_args()

    orm_path = Path(args.orm)
    cls_path = Path(args.class_xml) if args.class_xml else None
    metrics = audit_orm_file(orm_path, cls_path)
    print(f"PASS {orm_path.name}: {metrics}")


if __name__ == "__main__":
    main()
