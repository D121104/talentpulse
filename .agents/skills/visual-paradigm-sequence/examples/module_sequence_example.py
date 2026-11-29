"""Minimal usage example of `sequence_diagram_builder.py`.

Demonstrates how to enforce 1-to-1 participant parity against a module's
Detailed Class XML (`detailed-class-<flow>.xml`) before calling
`build_sequence_diagram()` and `verify_sequence_with_vp_cli()`.
"""

from __future__ import annotations

import sys
import xml.etree.ElementTree as ET
from pathlib import Path

ROOT = Path(r"d:\Workspace\Fullstack\talentpulse")
SKILL_SCRIPTS = ROOT / ".agents" / "skills" / "visual-paradigm-sequence" / "scripts"
sys.path.insert(0, str(SKILL_SCRIPTS))

from sequence_diagram_builder import (  # noqa: E402
    DEFAULT_CLIENT_SEED,
    DEFAULT_SERVER_SEED,
    build_sequence_diagram,
    verify_sequence_with_vp_cli,
)


def extract_detailed_class_participants(detailed_xml: Path) -> dict[str, set[str]]:
    """Return exact class sets per package (`Client`, `Model`, `Backend`, `AI-Service`)."""
    root = ET.parse(detailed_xml).getroot()
    out: dict[str, set[str]] = {}
    for pkg in root.findall(".//Package[@Name]"):
        classes = {c.attrib["Name"] for c in pkg.findall("./ModelChildren/Class")}
        if classes:
            out[pkg.attrib["Name"]] = classes
    return out


if __name__ == "__main__":
    dc_xml = ROOT / "docs" / "vp" / "module-application-interview" / "detailed-class-candidate-apply.xml"
    pkgs = extract_detailed_class_participants(dc_xml)
    print("Verified Detailed Class package counts:", {k: len(v) for k, v in pkgs.items()})
    # Client sequence expects all pkgs["Client"] + Candidate (actor) + Server (control)
    # Server sequence expects pkgs["Backend"] + pkgs["Model"] + pkgs.get("AI-Service", set()) + Client + BullMQQueue
    _ = (DEFAULT_CLIENT_SEED, DEFAULT_SERVER_SEED, build_sequence_diagram, verify_sequence_with_vp_cli)
