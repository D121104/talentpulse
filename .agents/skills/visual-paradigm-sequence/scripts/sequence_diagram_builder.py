"""Reusable Visual Paradigm 16.1.1 / CE 17.2 Sequence Diagram builder.

Generates verified `<InteractionDiagram>` XML and 1-to-1 numbered Vietnamese
scenario markdown from a single shared step table, with:
  - Strict activation optimization (flat depth=0 bar on normal calls; nested +4px
    depth=1 bar ONLY on Self Messages; async dispatch immediate closure)
  - `<Stroke />` inside every `<Line>` so all bars match the crisp 1px black border
  - Support for Client Actors, Server `Client` lifelines, BullMQ queues, `opt` and
    multi-operand `alt` CombinedFragments, and `Asynchronous="true"` arrows
  - Dynamic column spacing preventing header, Self Message, and 1-hop text collisions
  - Visual Paradigm CE 17.2 CLI verification (`ImportXML` + `ExportDiagramImage`)
"""

from __future__ import annotations

import copy
import subprocess
import tempfile
import xml.etree.ElementTree as ET
from dataclasses import dataclass, field
from pathlib import Path
from typing import Dict, Iterable, List, Optional, Sequence, Tuple

ROOT = Path(r"d:\Workspace\Fullstack\talentpulse")
DEFAULT_CLIENT_SEED = ROOT / "docs" / "demo" / "sequence" / "project.xml"
DEFAULT_SERVER_SEED = ROOT / "docs" / "demo" / "sequence" / "server" / "project.xml"
DEFAULT_VP_SCRIPTS = Path(r"C:\Program Files\Visual Paradigm CE 17.2\scripts")

STEREOTYPE_IDS = {
    "control": "y5IwibmA0vG2mwxX",
    "boundary": "2cYwibmA0vG2mwxl",
    "entity": "nYHIibmA0vG2mw1j",
}


class SeqIdGen:
    def __init__(self, prefix: str = "TPSeq"):
        self.n = 0
        self.prefix = prefix

    def next(self, tag: str = "") -> str:
        self.n += 1
        return f"{self.prefix}_{tag}_{self.n:04d}"


@dataclass
class LifelineDef:
    name: str
    kind: str  # 'actor', 'boundary', 'control', 'entity'
    cx: int = 0
    width: int = 70
    model_id: str = ""
    shape_id: str = ""
    acts_tree: list = field(default_factory=list)


@dataclass
class ActNode:
    act_id: str
    shape_id: str
    ll_name: str
    depth: int
    start_y: int
    end_y: int = 0
    children: List["ActNode"] = field(default_factory=list)


@dataclass
class StepDef:
    seq: int
    src: str
    dst: str
    label: str
    msg_type: str  # 'Message', 'AsyncMessage', 'Self Message', 'Return'
    scenario_vi: str
    frag_key: Optional[str] = None
    operand_idx: int = 0
    close_child: bool = False
    y: int = 0
    from_act: Optional[ActNode] = None
    to_act: Optional[ActNode] = None


def approx_text_w(text: str, font_px: int = 11) -> int:
    return max(26, int(round(len(text) * font_px * 0.56)) + 10)


def _compute_lifelines(
    lifeline_defs: Sequence[Tuple[str, str]],
    steps: Sequence[StepDef],
    min_gap: int = 98,
    max_gap: int = 148,
) -> Tuple[List[LifelineDef], Dict[str, LifelineDef]]:
    """Compute compact <= 3-4cm (98-148px) column centers based on header widths.

    Long Self Message or multi-line captions are allowed to extend across inactive
    dashed lifelines rather than bloating diagram width past 3-4cm per gap.
    """
    lls = [
        LifelineDef(name=n, kind=k, width=60 if k == "actor" else 70)
        for n, k in lifeline_defs
    ]
    ll_map = {ll.name: ll for ll in lls}
    idx_map = {ll.name: i for i, ll in enumerate(lls)}

    max_hop_w: Dict[int, int] = {i: 0 for i in range(1, len(lls))}
    for st in steps:
        if st.msg_type != "Self Message":
            i1, i2 = idx_map[st.src], idx_map[st.dst]
            if abs(i1 - i2) == 1:
                pair_idx = max(i1, i2)
                w = approx_text_w(f"{st.seq}: {st.label}", 11)
                max_hop_w[pair_idx] = max(max_hop_w[pair_idx], min(max_gap, w + 24))

    lls[0].cx = 155
    for i in range(1, len(lls)):
        prev = lls[i - 1]
        cur = lls[i]
        hw_prev = approx_text_w(prev.name, 11) // 2 + 8
        hw_cur = approx_text_w(cur.name, 11) // 2 + 8
        min_header_gap = hw_prev + hw_cur + 12
        # Give adjacent ultra-long >=24-char names >=8px text separation while keeping <=4cm (151px)
        tight_cap = max(max_gap, min(151, int(round((len(prev.name) + len(cur.name)) * 2.8 + 10))))
        gap = max(min_gap, min(tight_cap, max(min_header_gap, max_hop_w[i])))
        cur.cx = prev.cx + gap

    return lls, ll_map


def _simulate_layout(
    steps: Sequence[StepDef],
    ll_map: Dict[str, LifelineDef],
    fragment_meta: Dict[str, Tuple[str, List[str]]],
    ids: SeqIdGen,
    terminal_return_seqs: Iterable[int] = (),
    row_step: int = 35,
    self_step: int = 49,
) -> Tuple[int, Dict[str, Dict]]:
    y = 120
    FRAG_PAD_TOP = 64
    FRAG_PAD_BOT = 22
    ALT_DIV_PAD = 52

    term_set = set(terminal_return_seqs)
    stacks: Dict[str, List[ActNode]] = {
        name: [] for name, ll in ll_map.items() if ll.kind != "actor"
    }
    prev_frag: Optional[str] = None
    prev_op = 0
    frag_bounds: Dict[str, Dict] = {}

    for st in steps:
        if st.frag_key != prev_frag:
            if prev_frag is not None and prev_frag in frag_bounds:
                y += FRAG_PAD_BOT
                frag_bounds[prev_frag]["op_ends"].append(y)
                frag_bounds[prev_frag]["end_y"] = y
                y += 14
            if st.frag_key is not None:
                y += 10
                frag_bounds[st.frag_key] = {
                    "start_y": y,
                    "end_y": y,
                    "op_starts": [y + 18],
                    "op_ends": [],
                    "ops_steps": [[] for _ in fragment_meta[st.frag_key][1]],
                }
                y += FRAG_PAD_TOP
            prev_frag = st.frag_key
            prev_op = st.operand_idx
        elif st.frag_key is not None and st.operand_idx != prev_op:
            y += FRAG_PAD_BOT
            frag_bounds[st.frag_key]["op_ends"].append(y)
            frag_bounds[st.frag_key]["op_starts"].append(y)
            y += ALT_DIV_PAD
            prev_op = st.operand_idx

        st.y = y
        if st.frag_key is not None:
            frag_bounds[st.frag_key]["ops_steps"][st.operand_idx].append(st)

        src_ll = ll_map[st.src]
        dst_ll = ll_map[st.dst]

        if st.msg_type in ("Message", "AsyncMessage"):
            if src_ll.kind != "actor":
                if not stacks[st.src]:
                    top_act = ActNode(ids.next("Act"), ids.next("ActSh"), st.src, 0, y - 6)
                    src_ll.acts_tree.append(top_act)
                    stacks[st.src].append(top_act)
                st.from_act = stacks[st.src][-1]
                if st.msg_type == "AsyncMessage":
                    popped_async = stacks[st.src].pop()
                    popped_async.end_y = y + 20

            new_act = ActNode(ids.next("Act"), ids.next("ActSh"), st.dst, 0, y - 4)
            dst_ll.acts_tree.append(new_act)
            stacks[st.dst].append(new_act)
            st.to_act = new_act
            y += row_step

        elif st.msg_type == "Self Message":
            if not stacks[st.src]:
                outer = ActNode(ids.next("Act"), ids.next("ActSh"), st.src, 0, y - 10)
                src_ll.acts_tree.append(outer)
                stacks[st.src].append(outer)
            parent = stacks[st.src][-1]
            if parent.depth == 0:
                child = ActNode(ids.next("Act"), ids.next("ActSh"), st.src, 1, y - 6)
                parent.children.append(child)
                stacks[st.src].append(child)
            st.from_act = stacks[st.src][-1]
            st.to_act = stacks[st.src][-1]
            y += self_step

        elif st.msg_type == "Return":
            if src_ll.kind != "actor":
                assert stacks[st.src], f"No open activation on {st.src} at step {st.seq}"
                st.from_act = stacks[st.src][-1]
                while stacks[st.src]:
                    popped = stacks[st.src].pop()
                    popped.end_y = y + (4 if popped.depth == 1 else 10)

            if dst_ll.kind != "actor":
                assert stacks[st.dst], f"No open activation on target {st.dst} at step {st.seq}"
                st.to_act = stacks[st.dst][-1]
                idx = st.seq - 1
                if stacks[st.dst][-1].depth == 1:
                    need_close = st.close_child
                    if not need_close and idx + 1 < len(steps):
                        nxt = steps[idx + 1]
                        if nxt.src == st.dst and nxt.msg_type == "Self Message":
                            need_close = True
                    if need_close:
                        closed = stacks[st.dst].pop()
                        closed.end_y = y + 4

            if dst_ll.kind == "actor" or st.dst == "Client" or st.seq in term_set:
                for stk in stacks.values():
                    while stk:
                        rem = stk.pop()
                        rem.end_y = y + 10
            y += row_step

    if prev_frag is not None and prev_frag in frag_bounds:
        y += FRAG_PAD_BOT
        frag_bounds[prev_frag]["op_ends"].append(y)
        frag_bounds[prev_frag]["end_y"] = y
        y += 14

    for stk in stacks.values():
        while stk:
            rem = stk.pop()
            rem.end_y = y + 10

    return y + 60, frag_bounds


def build_sequence_diagram(
    *,
    diag_name: str,
    project_name: str,
    id_prefix: str,
    lifeline_defs: Sequence[Tuple[str, str]],
    raw_steps: Sequence[Tuple[str, str, str, str, str, Optional[str], int, bool]],
    fragment_meta: Dict[str, Tuple[str, List[str]]],
    out_xml: Path,
    out_scenario: Path,
    scenario_title: str,
    detailed_class_ref: str,
    seed_xml: Path = DEFAULT_CLIENT_SEED,
    terminal_return_seqs: Iterable[int] = (),
    expected_lifelines: Optional[Iterable[str]] = None,
    min_gap: int = 98,
    max_gap: int = 148,
) -> Dict[str, int]:
    """Generate VP XML + 1-to-1 Vietnamese scenario markdown and assert parity."""
    tree = ET.parse(seed_xml)
    root = tree.getroot()
    root.attrib["Name"] = project_name

    ids = SeqIdGen(id_prefix)
    steps = [
        StepDef(
            seq=i + 1,
            src=s[0],
            dst=s[1],
            label=s[2],
            msg_type=s[3],
            scenario_vi=s[4],
            frag_key=s[5],
            operand_idx=s[6],
            close_child=s[7],
        )
        for i, s in enumerate(raw_steps)
    ]

    lls, ll_map = _compute_lifelines(lifeline_defs, steps, min_gap=min_gap, max_gap=max_gap)
    for ll in lls:
        ll.model_id = ids.next("LL")
        ll.shape_id = ids.next("LLSh")

    if expected_lifelines is not None:
        exp_set = set(expected_lifelines)
        ll_set = set(ll_map.keys())
        missing = exp_set - ll_set
        assert not missing, f"Missing expected lifelines vs Detailed Class: {missing}"

    total_h, frag_bounds = _simulate_layout(
        steps, ll_map, fragment_meta, ids, terminal_return_seqs=terminal_return_seqs
    )
    last_self_pad = max(
        [
            approx_text_w(f"{st.seq}: {st.label}", 11) + 75
            for st in steps
            if st.src == lls[-1].name and st.msg_type == "Self Message"
        ]
        + [210]
    )
    total_w = lls[-1].cx + last_self_pad

    # Rebuild <Models> preserving seed <DataType> and <Stereotype>
    models = root.find("Models")
    saved_datatypes = [copy.deepcopy(el) for el in models if el.tag == "DataType"]
    saved_stereos = [copy.deepcopy(el) for el in models if el.tag == "Stereotype"]
    models.clear()
    for dt in saved_datatypes:
        models.append(dt)

    frame_id = ids.next("Frame")
    frame = ET.SubElement(
        models,
        "Frame",
        {
            "BacklogActivityId": "0",
            "BaseY": "40",
            "Documentation_plain": "",
            "Id": frame_id,
            "Name": diag_name,
            "PmAuthor": "talentpulse",
            "PmCreateDateTime": "2026-11-29T18:00:00.000",
            "PmLastModified": "2026-11-29T18:00:00.000",
            "QualityReason_IsNull": "true",
            "QualityScore": "-1",
            "Type": "sd",
            "UserIDLastNumericValue": "0",
            "UserID_IsNull": "true",
        },
    )
    frame_mc = ET.SubElement(frame, "ModelChildren")

    for ll in lls:
        if ll.kind == "actor":
            el = ET.SubElement(
                frame_mc,
                "InteractionActor",
                {
                    "Abstract": "false",
                    "Active": "false",
                    "BacklogActivityId": "0",
                    "BusinessModel": "false",
                    "Documentation_plain": "",
                    "FinalSpecialization": "false",
                    "Id": ll.model_id,
                    "Leaf": "false",
                    "Name": ll.name,
                    "PmAuthor": "talentpulse",
                    "PmCreateDateTime": "2026-11-29T18:00:00.000",
                    "QualityReason_IsNull": "true",
                    "QualityScore": "-1",
                    "Root": "false",
                    "UserIDLastNumericValue": "0",
                    "UserID_IsNull": "true",
                    "Visibility": "public",
                },
            )
            mv = ET.SubElement(el, "MasterView")
            ET.SubElement(mv, "InteractionActor", {"Idref": ll.shape_id, "Name": ll.name})
        else:
            el = ET.SubElement(
                frame_mc,
                "InteractionLifeLine",
                {
                    "Active": "false",
                    "BacklogActivityId": "0",
                    "Class": "false",
                    "ClassLevelStereotype": "false",
                    "Documentation_plain": "",
                    "Id": ll.model_id,
                    "MultiObject": "false",
                    "Multiplicity": "Unspecified",
                    "Name": ll.name,
                    "PmAuthor": "talentpulse",
                    "PmCreateDateTime": "2026-11-29T18:00:00.000",
                    "QualityReason_IsNull": "true",
                    "QualityScore": "-1",
                    "Stopped": "false",
                    "UserIDLastNumericValue": "0",
                    "UserID_IsNull": "true",
                },
            )
            sts = ET.SubElement(el, "Stereotypes")
            ET.SubElement(sts, "Stereotype", {"Idref": STEREOTYPE_IDS[ll.kind], "Name": ll.kind})

            if ll.acts_tree:
                acts_el = ET.SubElement(el, "Activations")

                def append_act(parent_el, node: ActNode):
                    ael = ET.SubElement(
                        parent_el,
                        "Activation",
                        {
                            "BacklogActivityId": "0",
                            "Documentation_plain": "",
                            "Id": node.act_id,
                            "Name": "Activation",
                            "OverlappingExecutionOccurrence": "true" if node.depth > 0 else "false",
                            "PmAuthor": "talentpulse",
                            "PmCreateDateTime": "2026-11-29T18:00:00.000",
                            "PmLastModified_IsNull": "true",
                            "QualityReason_IsNull": "true",
                            "QualityScore": "-1",
                            "UserIDLastNumericValue": "0",
                            "UserID_IsNull": "true",
                        },
                    )
                    if node.children:
                        sub = ET.SubElement(ael, "Activations")
                        for ch in node.children:
                            append_act(sub, ch)
                    amv = ET.SubElement(ael, "MasterView")
                    ET.SubElement(amv, "Activation", {"Idref": node.shape_id, "Name": "Activation"})

                for top in ll.acts_tree:
                    append_act(acts_el, top)

            mv = ET.SubElement(el, "MasterView")
            ET.SubElement(mv, "InteractionLifeLine", {"Idref": ll.shape_id, "Name": ll.name})

    msg_ids = {st.seq: (ids.next("Msg"), ids.next("MsgConn")) for st in steps}
    frag_shapes_meta = []

    for fkey, fb in frag_bounds.items():
        op_kind, guards = fragment_meta[fkey]
        cf_id = ids.next("CF")
        cf_sh_id = ids.next("CFSh")

        all_frag_steps = [s for sub in fb["ops_steps"] for s in sub]
        involved_names = {st.src for st in all_frag_steps} | {st.dst for st in all_frag_steps}
        involved_lls = [ll for ll in lls if ll.name in involved_names]
        min_cx = min(ll.cx for ll in involved_lls)
        max_cx = max(ll.cx for ll in involved_lls)
        guard_w = max((approx_text_w(f"[{g}]") for g in guards if g), default=60)
        left_pad = max(118, min(138, guard_w))
        cf_x = max(18, min_cx - left_pad)
        cf_w = (max_cx + 85) - cf_x
        cf_y = fb["start_y"]
        cf_h = fb["end_y"] - cf_y

        cf = ET.SubElement(
            frame_mc,
            "CombinedFragment",
            {
                "BacklogActivityId": "0",
                "Documentation_plain": "",
                "Id": cf_id,
                "Name": f"CombinedFragment_{fkey}",
                "OperatorKind": op_kind,
                "PmAuthor": "talentpulse",
                "PmCreateDateTime": "2026-11-29T18:00:00.000",
                "QualityReason_IsNull": "true",
                "QualityScore": "-1",
                "UserIDLastNumericValue": "0",
                "UserID_IsNull": "true",
            },
        )
        cov = ET.SubElement(cf, "CoveredLifeLines")
        for ll in lls:
            if min_cx <= ll.cx <= max_cx:
                tag = "InteractionActor" if ll.kind == "actor" else "InteractionLifeLine"
                ET.SubElement(cov, tag, {"Idref": ll.model_id, "Name": ll.name})

        cmv = ET.SubElement(cf, "MasterView")
        ET.SubElement(cmv, "CombinedFragment", {"Idref": cf_sh_id, "Name": f"CombinedFragment_{fkey}"})

        cf_mc = ET.SubElement(cf, "ModelChildren")
        op_shapes = []
        for idx_op, guard_text in enumerate(guards):
            op_id = ids.next("Op")
            op_sh_id = ids.next("OpSh")
            op_el = ET.SubElement(
                cf_mc,
                "InteractionOperand",
                {
                    "BacklogActivityId": "0",
                    "Documentation_plain": "",
                    "Id": op_id,
                    "Name": "Operand",
                    "PmAuthor": "talentpulse",
                    "PmCreateDateTime": "2026-11-29T18:00:00.000",
                    "QualityReason_IsNull": "true",
                    "QualityScore": "-1",
                    "UserIDLastNumericValue": "0",
                    "UserID_IsNull": "true",
                },
            )
            op_msgs = ET.SubElement(op_el, "Messages")
            for st in fb["ops_steps"][idx_op]:
                mid, _ = msg_ids[st.seq]
                ET.SubElement(op_msgs, "Message", {"Idref": mid, "Name": st.label})
            guard = ET.SubElement(op_el, "Guard")
            ET.SubElement(
                guard,
                "InteractionConstraint",
                {
                    "BacklogActivityId": "0",
                    "Constraint": guard_text,
                    "Documentation_plain": "",
                    "Id": ids.next("Guard"),
                    "Maxint_IsNull": "true",
                    "Minint_IsNull": "true",
                    "Name": guard_text,
                    "PmAuthor": "talentpulse",
                    "PmCreateDateTime": "2026-11-29T18:00:00.000",
                    "PmLastModified_IsNull": "true",
                    "QualityReason_IsNull": "true",
                    "QualityScore": "-1",
                    "UserIDLastNumericValue": "0",
                    "UserID_IsNull": "true",
                },
            )
            omv = ET.SubElement(op_el, "MasterView")
            ET.SubElement(omv, "InteractionOperand", {"Idref": op_sh_id, "Name": "Operand"})

            op_y = fb["op_starts"][idx_op]
            op_h = fb["op_ends"][idx_op] - op_y
            op_shapes.append((op_id, op_sh_id, op_y, op_h))

        frag_shapes_meta.append((fkey, cf_id, cf_sh_id, op_shapes, cf_x, cf_y, cf_w, cf_h))

    rel_root = ET.SubElement(
        models,
        "ModelRelationshipContainer",
        {
            "BacklogActivityId": "0",
            "Documentation_plain": "",
            "Id": ids.next("RelRoot"),
            "Name": "relationships",
            "PmAuthor": "talentpulse",
            "QualityReason_IsNull": "true",
            "QualityScore": "-1",
            "UserIDLastNumericValue": "0",
            "UserID_IsNull": "true",
        },
    )
    rel_mc = ET.SubElement(rel_root, "ModelChildren")
    msg_cont = ET.SubElement(
        rel_mc,
        "ModelRelationshipContainer",
        {
            "BacklogActivityId": "0",
            "Documentation_plain": "",
            "Id": ids.next("MsgCont"),
            "Name": "Message",
            "PmAuthor": "talentpulse",
            "QualityReason_IsNull": "true",
            "QualityScore": "-1",
            "UserIDLastNumericValue": "0",
            "UserID_IsNull": "true",
        },
    )
    msg_mc = ET.SubElement(msg_cont, "ModelChildren")

    for st in steps:
        mid, cid = msg_ids[st.seq]
        src_ll = ll_map[st.src]
        dst_ll = ll_map[st.dst]
        vp_msg_type = "Self Message" if st.msg_type == "Self Message" else "Message"
        is_async = "true" if st.msg_type == "AsyncMessage" else "false"
        mattr = {
            "Asynchronous": is_async,
            "BacklogActivityId": "0",
            "Documentation_plain": "",
            "DurationHeight": "30",
            "EndRelationshipFromMetaModelElement": src_ll.model_id,
            "EndRelationshipToMetaModelElement": dst_ll.model_id,
            "Id": mid,
            "Name": st.label,
            "PmAuthor": "talentpulse",
            "PmCreateDateTime": "2026-11-29T18:00:00.000",
            "QualityReason_IsNull": "true",
            "QualityScore": "-1",
            "SequenceNumber": str(st.seq),
            "Type": vp_msg_type,
            "UserIDLastNumericValue": "0",
            "UserID_IsNull": "true",
        }
        if st.from_act is not None:
            mattr["FromActivation"] = st.from_act.act_id
        if st.to_act is not None:
            mattr["ToActivation"] = st.to_act.act_id

        mel = ET.SubElement(msg_mc, "Message", mattr)
        if st.msg_type == "Return":
            at = ET.SubElement(mel, "ActionType")
            ET.SubElement(
                at,
                "ActionTypeReturn",
                {
                    "Asynchronous": "false",
                    "BacklogActivityId": "0",
                    "Documentation_plain": "",
                    "Id": ids.next("Ret"),
                    "Iteration": "false",
                    "Name": "Return",
                    "PmAuthor": "talentpulse",
                    "PmCreateDateTime": "2026-11-29T18:00:00.000",
                    "PmLastModified_IsNull": "true",
                    "QualityReason_IsNull": "true",
                    "QualityScore": "-1",
                    "RecurrenceCondition_IsNull": "true",
                    "Script_IsNull": "true",
                    "UserIDLastNumericValue": "0",
                    "UserID_IsNull": "true",
                },
            )
        elif st.msg_type == "AsyncMessage":
            at = ET.SubElement(mel, "ActionType")
            ET.SubElement(
                at,
                "ActionTypeSend",
                {
                    "Asynchronous": "true",
                    "BacklogActivityId": "0",
                    "Documentation_plain": "",
                    "Id": ids.next("Send"),
                    "Iteration": "false",
                    "Name": "Send",
                    "PmAuthor": "talentpulse",
                    "PmCreateDateTime": "2026-11-29T18:00:00.000",
                    "PmLastModified_IsNull": "true",
                    "QualityReason_IsNull": "true",
                    "QualityScore": "-1",
                    "RecurrenceCondition_IsNull": "true",
                    "Script_IsNull": "true",
                    "Target_IsNull": "true",
                    "UserIDLastNumericValue": "0",
                    "UserID_IsNull": "true",
                },
            )

        fe = ET.SubElement(mel, "FromEnd")
        ET.SubElement(
            fe,
            "MessageEnd",
            {
                "BacklogActivityId": "0",
                "Documentation_plain": "",
                "EndModelElement": src_ll.model_id,
                "Id": ids.next("MEF"),
                "PmAuthor": "talentpulse",
                "QualityReason_IsNull": "true",
                "QualityScore": "-1",
                "UserIDLastNumericValue": "0",
                "UserID_IsNull": "true",
            },
        )
        te = ET.SubElement(mel, "ToEnd")
        ET.SubElement(
            te,
            "MessageEnd",
            {
                "BacklogActivityId": "0",
                "Documentation_plain": "",
                "EndModelElement": dst_ll.model_id,
                "Id": ids.next("MET"),
                "PmAuthor": "talentpulse",
                "QualityReason_IsNull": "true",
                "QualityScore": "-1",
                "UserIDLastNumericValue": "0",
                "UserID_IsNull": "true",
            },
        )
        mv = ET.SubElement(mel, "MasterView")
        ET.SubElement(mv, "Message", {"Idref": cid, "Name": st.label})

    for st_el in saved_stereos:
        models.append(st_el)

    diags = root.find("Diagrams")
    orig_diag = copy.deepcopy(diags.find("InteractionDiagram"))
    diags.clear()
    diag = ET.SubElement(
        diags,
        "InteractionDiagram",
        {
            **orig_diag.attrib,
            "Id": ids.next("Diag"),
            "Name": diag_name,
            "Width": str(total_w),
            "Height": str(total_h + 60),
            "AutoExtendActivations": "false",
            "_rootFrame": frame_id,
            "_requestRecalculateSequenceNumbers": "false",
        },
    )
    shapes = ET.SubElement(diag, "Shapes")
    conns = ET.SubElement(diag, "Connectors")

    z = 2
    for fkey, cf_id, cf_sh_id, op_shapes, cf_x, cf_y, cf_w, cf_h in frag_shapes_meta:
        for op_id, op_sh_id, op_y, op_h in op_shapes:
            op_sh = ET.SubElement(
                shapes,
                "InteractionOperand",
                {
                    "Background": "rgb(122, 207, 245)",
                    "ConnectToPoint": "true",
                    "ConnectionPointType": "2",
                    "CoverConnector": "false",
                    "Foreground": "rgb(0, 0, 0)",
                    "Height": str(op_h),
                    "Id": op_sh_id,
                    "MetaModelElement": op_id,
                    "Model": op_id,
                    "ModelElementNameAlignment": "9",
                    "Name": "Operand",
                    "OverrideAppearanceWithStereotypeIcon": "true",
                    "ParentConnectorDTheta": "0.0",
                    "ParentConnectorHeaderLength": "40",
                    "ParentConnectorLineLength": "10",
                    "PresentationOption": "4",
                    "PrimitiveShapeType": "0",
                    "RequestDefaultSize": "false",
                    "RequestFitSize": "false",
                    "Selectable": "true",
                    "ShowStereotypeIconName": "0",
                    "ShowTaggedValues": "0",
                    "Width": str(cf_w),
                    "X": str(cf_x),
                    "Y": str(op_y),
                    "ZOrder": str(z),
                },
            )
            z += 2
            ET.SubElement(op_sh, "ElementFont", {"Color": "rgb(0, 0, 0)", "Name": "Dialog", "Size": "11", "Style": "0"})
            ET.SubElement(ET.SubElement(op_sh, "Line", {"Cap": "0", "Color": "rgb(0, 0, 0)", "Transparency": "0", "Weight": "1.0"}), "Stroke")
            ET.SubElement(op_sh, "Caption", {"Height": "50", "Side": "Invisible", "Visible": "false", "Width": "20", "X": "10", "Y": "26"})
            ET.SubElement(op_sh, "FillColor", {"Color": "rgb(122, 207, 245)", "Style": "1", "Transparency": "0", "Type": "1"})

        cf_sh = ET.SubElement(
            shapes,
            "CombinedFragment",
            {
                "Background": "rgb(122, 207, 245)",
                "ConnectToPoint": "true",
                "ConnectionPointType": "2",
                "CoverConnector": "false",
                "Foreground": "rgb(0, 0, 0)",
                "Height": str(cf_h),
                "Id": cf_sh_id,
                "MetaModelElement": cf_id,
                "Model": cf_id,
                "ModelElementNameAlignment": "9",
                "Name": f"CombinedFragment_{fkey}",
                "OverrideAppearanceWithStereotypeIcon": "true",
                "ParentConnectorDTheta": "0.0",
                "ParentConnectorHeaderLength": "40",
                "ParentConnectorLineLength": "10",
                "PresentationOption": "4",
                "PrimitiveShapeType": "0",
                "RequestDefaultSize": "false",
                "RequestFitSize": "false",
                "Selectable": "true",
                "ShowStereotypeIconName": "0",
                "ShowTaggedValues": "0",
                "Width": str(cf_w),
                "X": str(cf_x),
                "Y": str(cf_y),
                "ZOrder": str(z),
            },
        )
        z += 2
        ET.SubElement(cf_sh, "ElementFont", {"Color": "rgb(0, 0, 0)", "Name": "Dialog", "Size": "11", "Style": "0"})
        ET.SubElement(ET.SubElement(cf_sh, "Line", {"Cap": "0", "Color": "rgb(0, 0, 0)", "Transparency": "0", "Weight": "1.0"}), "Stroke")
        ET.SubElement(cf_sh, "Caption", {"Height": "18", "Side": "FreeMove", "Visible": "true", "Width": "34", "X": "0", "Y": "0"})
        ET.SubElement(cf_sh, "FillColor", {"Color": "rgba(122, 207, 245, 0.0)", "Style": "1", "Transparency": "100", "Type": "1"})

    z_act = 200
    for ll in lls:

        def emit_act_shapes(nodes: List[ActNode]):
            nonlocal z_act
            for n in nodes:
                ax = (ll.cx - 4) if n.depth == 0 else ll.cx
                ah = max(24, n.end_y - n.start_y)
                ash = ET.SubElement(
                    shapes,
                    "Activation",
                    {
                        "Background": "rgb(122, 207, 245)",
                        "ConnectToPoint": "true",
                        "ConnectionPointType": "2",
                        "CoverConnector": "false",
                        "Foreground": "rgb(0, 0, 0)",
                        "Height": str(ah),
                        "Id": n.shape_id,
                        "MetaModelElement": n.act_id,
                        "Model": n.act_id,
                        "ModelElementNameAlignment": "9",
                        "Name": "Activation",
                        "OverrideAppearanceWithStereotypeIcon": "true",
                        "ParentConnectorDTheta": "0.0",
                        "ParentConnectorHeaderLength": "40",
                        "ParentConnectorLineLength": "10",
                        "PresentationOption": "4",
                        "PrimitiveShapeType": "0",
                        "RequestDefaultSize": "false",
                        "RequestFitSize": "false",
                        "Selectable": "true",
                        "ShowStereotypeIconName": "0",
                        "ShowTaggedValues": "0",
                        "Width": "8",
                        "X": str(ax),
                        "Y": str(n.start_y),
                        "ZOrder": str(z_act + n.depth * 2),
                    },
                )
                z_act += 4
                ET.SubElement(ash, "ElementFont", {"Color": "rgb(0, 0, 0)", "Name": "Dialog", "Size": "11", "Style": "0"})
                ET.SubElement(ET.SubElement(ash, "Line", {"Cap": "0", "Color": "rgb(0, 0, 0)", "Transparency": "0", "Weight": "1.0"}), "Stroke")
                ET.SubElement(ash, "Caption", {"Height": "30", "Side": "Invisible", "Visible": "false", "Width": "8", "X": "1", "Y": "1"})
                ET.SubElement(ash, "FillColor", {"Color": "rgb(122, 207, 245)", "Style": "1", "Transparency": "0", "Type": "1"})
                emit_act_shapes(n.children)

        emit_act_shapes(ll.acts_tree)

    z_ll = 700
    for ll in lls:
        lx = ll.cx - ll.width // 2
        cap_w = approx_text_w(ll.name, 11) + 8
        cap_x = ll.cx - cap_w // 2
        if ll.kind == "actor":
            lsh = ET.SubElement(
                shapes,
                "InteractionActor",
                {
                    "Background": "rgb(122, 207, 245)",
                    "ConnectToPoint": "true",
                    "ConnectionPointType": "2",
                    "CoverConnector": "false",
                    "Foreground": "rgb(0, 0, 0)",
                    "Height": str(total_h),
                    "Id": ll.shape_id,
                    "MetaModelElement": ll.model_id,
                    "Model": ll.model_id,
                    "ModelElementNameAlignment": "9",
                    "Name": ll.name,
                    "OverrideAppearanceWithStereotypeIcon": "true",
                    "ParentConnectorDTheta": "0.0",
                    "ParentConnectorHeaderLength": "40",
                    "ParentConnectorLineLength": "10",
                    "ParentFrame": frame_id,
                    "PresentationOption": "4",
                    "PrimitiveShapeType": "0",
                    "RequestDefaultSize": "false",
                    "RequestFitSize": "false",
                    "Selectable": "true",
                    "ShowStereotypeIconName": "0",
                    "ShowTaggedValues": "0",
                    "Width": str(ll.width),
                    "X": str(lx),
                    "Y": "40",
                    "ZOrder": str(z_ll),
                },
            )
            ET.SubElement(lsh, "ElementFont", {"Color": "rgb(0, 0, 0)", "Name": "Dialog", "Size": "11", "Style": "0"})
            ET.SubElement(ET.SubElement(lsh, "Line", {"Cap": "0", "Color": "rgb(0, 0, 0)", "Transparency": "0", "Weight": "1.0"}), "Stroke")
            ET.SubElement(lsh, "Caption", {"Height": "15", "Side": "None", "Visible": "true", "Width": str(cap_w), "X": str(cap_x), "Y": "75"})
            ET.SubElement(lsh, "FillColor", {"Color": "rgb(122, 207, 245)", "Style": "1", "Transparency": "0", "Type": "1"})
        else:
            lsh = ET.SubElement(
                shapes,
                "InteractionLifeLine",
                {
                    "Background": "rgb(122, 207, 245)",
                    "ConnectToPoint": "true",
                    "ConnectionPointType": "2",
                    "CoverConnector": "false",
                    "Foreground": "rgb(0, 0, 0)",
                    "Height": str(total_h),
                    "Id": ll.shape_id,
                    "MetaModelElement": ll.model_id,
                    "Model": ll.model_id,
                    "ModelElementNameAlignment": "1",
                    "Name": ll.name,
                    "OverrideAppearanceWithStereotypeIcon": "true",
                    "ParentConnectorDTheta": "0.0",
                    "ParentConnectorHeaderLength": "40",
                    "ParentConnectorLineLength": "10",
                    "ParentFrame": frame_id,
                    "PresentationOption": "4",
                    "PrimitiveShapeType": "0",
                    "RequestDefaultSize": "false",
                    "RequestFitSize": "false",
                    "Selectable": "true",
                    "ShowClassifier": "true",
                    "ShowStereotypeIconName": "0",
                    "ShowTaggedValues": "0",
                    "Width": str(ll.width),
                    "X": str(lx),
                    "Y": "40",
                    "ZOrder": str(z_ll),
                },
            )
            ET.SubElement(lsh, "ElementFont", {"Color": "rgb(0, 0, 0)", "Name": "Dialog", "Size": "11", "Style": "0"})
            ET.SubElement(ET.SubElement(lsh, "Line", {"Cap": "0", "Color": "rgb(0, 0, 0)", "Transparency": "0", "Weight": "1.0"}), "Stroke")
            ET.SubElement(lsh, "Caption", {"Height": "15", "Side": "South", "Visible": "true", "Width": str(cap_w), "X": str(cap_x), "Y": "75"})
            ET.SubElement(lsh, "FillColor", {"Color": "rgb(122, 207, 245)", "Style": "1", "Transparency": "0", "Type": "1"})
        z_ll += 2

    z_msg = 1200
    for st in steps:
        mid, cid = msg_ids[st.seq]
        src_ll = ll_map[st.src]
        dst_ll = ll_map[st.dst]

        def right_edge(ll: LifelineDef, act: Optional[ActNode]) -> int:
            if ll.kind == "actor":
                return ll.cx + 3
            if act is None:
                return ll.cx + 4
            ax = (ll.cx - 4) if act.depth == 0 else ll.cx
            return ax + 8

        def left_edge(ll: LifelineDef, act: Optional[ActNode]) -> int:
            if ll.kind == "actor":
                return ll.cx + 3
            if act is None:
                return ll.cx - 4
            return (ll.cx - 4) if act.depth == 0 else ll.cx

        full_text = f"{st.seq}: {st.label}"
        cw = approx_text_w(full_text, 11)

        if st.msg_type == "Self Message":
            x0 = right_edge(src_ll, st.from_act)
            pts_list = [(x0, st.y), (x0 + 30, st.y), (x0 + 30, st.y + 20), (x0, st.y + 20)]
            min_x, max_x = x0 - 40, x0 + 60
            min_y, max_y = st.y - 30, st.y + 50
            cap_x, cap_y = x0 + 34, st.y + 1
        else:
            going_right = dst_ll.cx > src_ll.cx
            x1 = right_edge(src_ll, st.from_act) if going_right else left_edge(src_ll, st.from_act)
            x2 = left_edge(dst_ll, st.to_act) if going_right else right_edge(dst_ll, st.to_act)
            pts_list = [(x1, st.y), (x2, st.y)]
            min_x, max_x = min(x1, x2) - 40, max(x1, x2) + 40
            min_y, max_y = st.y - 40, st.y + 40
            cap_x = int((x1 + x2) / 2 - cw / 2)
            cap_y = st.y - 17

        conn = ET.SubElement(
            conns,
            "Message",
            {
                "Background": "rgb(0, 0, 0)",
                "ConnectorLabelOrientation": "4",
                "ConnectorLineJumps": "4",
                "ConnectorStyle": "Follow Diagram",
                "Folded": "false",
                "Foreground": "rgb(0, 0, 0)",
                "From": src_ll.shape_id,
                "FromConnectType": "0",
                "FromPinType": "1",
                "FromShapeXDiff": "0",
                "FromShapeYDiff": "0",
                "Height": str(max_y - min_y),
                "Id": cid,
                "MetaModelElement": mid,
                "Model": mid,
                "ModelElementNameAlignment": "9",
                "Name": st.label,
                "PaintThroughLabel": "2",
                "RequestRebuild": "false",
                "RequestRebuildFromEnd": "false",
                "RequestRebuildToEnd": "false",
                "RequestResetCaption": "false",
                "RequestResetCaptionFitWidth": "false",
                "RequestResetCaptionSize": "false",
                "Selectable": "true",
                "ShowArgumentsInMessageOperationSignature": "0",
                "ShowConnectorName": "2",
                "ShowMessageName": "0",
                "ShowMessageOperationSignature": "0",
                "ShowParameterNamesInMessageOperationSignature": "0",
                "ShowParameterTypesInMessageOperationSignature": "0",
                "ShowReturnTypeInMessageOperationSignature": "0",
                "To": dst_ll.shape_id,
                "ToConnectType": "0",
                "ToPinType": "1",
                "ToShapeXDiff": "0",
                "ToShapeYDiff": "0",
                "UseFromShapeCenter": "true",
                "UseToShapeCenter": "true",
                "Width": str(max_x - min_x),
                "X": str(min_x),
                "Y": str(min_y),
                "ZOrder": str(z_msg),
            },
        )
        z_msg += 2
        ET.SubElement(conn, "ElementFont", {"Color": "rgb(0, 0, 0)", "Name": "Dialog", "Size": "11", "Style": "0"})
        ET.SubElement(ET.SubElement(conn, "Line", {"Cap": "0", "Color": "rgb(0, 0, 0)", "Transparency": "0", "Weight": "1.0"}), "Stroke")
        ET.SubElement(conn, "Caption", {"Height": "15", "Side": "None", "Visible": "true", "Width": str(cw), "X": str(cap_x), "Y": str(cap_y)})
        pts_el = ET.SubElement(conn, "Points")
        for px, py in pts_list:
            ET.SubElement(pts_el, "Point", {"X": f"{px:.1f}", "Y": f"{py:.1f}"})

    out_xml.parent.mkdir(parents=True, exist_ok=True)
    ET.indent(tree, space="\t")
    tree.write(out_xml, encoding="utf-8", xml_declaration=True)

    lines = [
        f"# {scenario_title}",
        "",
        f"Sơ đồ tham chiếu: [{out_xml.name}](./{out_xml.name})",
        f"Cơ sở Detailed Class: [{detailed_class_ref}](./{detailed_class_ref})",
        "",
        f"Các bước dưới đây đánh số 1-1 trùng khớp với từng thông điệp trên sơ đồ (`1` đến `{len(steps)}`).",
        "",
    ]
    for st in steps:
        lines.append(f"{st.seq}. {st.scenario_vi.replace('`', '')}")
    out_scenario.write_text("\n".join(lines) + "\n", encoding="utf-8")

    act_total = sum(len(ll.acts_tree) + sum(len(a.children) for a in ll.acts_tree) for ll in lls)
    nested_total = sum(sum(len(a.children) for a in ll.acts_tree) for ll in lls)
    self_total = sum(1 for s in steps if s.msg_type == "Self Message")
    used_lls = {s.src for s in steps} | {s.dst for s in steps}
    unused = {ll.name for ll in lls} - used_lls
    assert not unused, f"Unused lifelines in steps: {unused}"

    return {
        "messages": len(steps),
        "lifelines": len(lls),
        "fragments": len(frag_bounds),
        "activations": act_total,
        "nested_for_self": nested_total,
        "self_messages": self_total,
        "width": total_w,
        "height": total_h,
    }


def verify_sequence_with_vp_cli(
    xml_path: Path,
    diag_name: str,
    out_png: Path,
    vp_scripts: Path = DEFAULT_VP_SCRIPTS,
) -> Dict[str, int]:
    """Import sequence XML into Visual Paradigm CE 17.2 and export white-background PNG."""
    with tempfile.TemporaryDirectory(prefix="vp-seq-") as tmpdir:
        tmp = Path(tmpdir)
        vpp = tmp / "verify.vpp"
        imp = subprocess.run(
            [str(vp_scripts / "ImportXML.bat"), "-project", str(vpp), "-file", str(xml_path)],
            cwd=str(vp_scripts),
            capture_output=True,
            text=True,
        )
        if imp.returncode != 0:
            raise RuntimeError(f"VP ImportXML failed:\n{imp.stdout}\n{imp.stderr}")

        exp = subprocess.run(
            [
                str(vp_scripts / "ExportDiagramImage.bat"),
                "-project",
                str(vpp),
                "-out",
                str(out_png),
                "-diagram",
                diag_name,
                "-type",
                "png_with_background",
            ],
            cwd=str(vp_scripts),
            capture_output=True,
            text=True,
        )
        if exp.returncode != 0 or not out_png.exists():
            raise RuntimeError(f"VP ExportDiagramImage failed:\n{exp.stdout}\n{exp.stderr}")

    return {"import_rc": imp.returncode, "export_rc": exp.returncode}
