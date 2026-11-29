"""Reusable 4-package Detailed Class Diagram builder, orthogonal router, XML auditor, and VP CLI verifier.

Provides declarative spec construction for TalentPulse Detailed Class Diagrams:
- Packages: Client (.tsx UI + <<API>> modules + Request/Response <<DTO>>), Model (lossless Entity copy),
  Backend (NestJS MVC <<Controller>>, <<Service>>, <<Processor>>, <<Helper>>, <<DTO>>),
  and AI-Service (FastAPI <<Router>>, <<Service>>, <<Protocol>>, <<Helper>>, <<Schema>>).
- Plain bi-navigable solid Association connectors (zero arrowheads, matching docs/demo/project.xml)
  outside Model, preserving Composited/Shared + multiplicities inside Model and Realization/Generalization
  only for verified inheritance/protocol implementation.
- Safe ZOrder bands (Classes < Packages < Connectors) and dynamic Caption heights so VP CE 17.2
  renders every class name, stereotype, compartment, and orthogonal connector cleanly.
"""

from __future__ import annotations

import argparse
import heapq
import shutil
import subprocess
import sys
import tempfile
import xml.etree.ElementTree as ET
from collections import defaultdict
from pathlib import Path
from xml.sax.saxutils import escape

VP_UML_SCRIPTS = Path(__file__).resolve().parents[2] / "visual-paradigm-uml" / "scripts"
sys.path.insert(0, str(VP_UML_SCRIPTS))

from vp_ortho_router import seg_hits_box, simplify_ortho  # noqa: E402

DEFAULT_VP_SCRIPTS = Path(r"C:\Program Files\Visual Paradigm CE 17.2\scripts")
DEFAULT_CHROME_EXE = Path(r"C:\Program Files\Google\Chrome\Application\chrome.exe")


class IdGen:
    def __init__(self, ns: str = "DC") -> None:
        self.ns = ns
        self.n = 0

    def next(self, prefix: str) -> str:
        self.n += 1
        return f"{self.ns}{prefix}{self.n:011d}"


def op(name: str, ret: str = "void", params: list[tuple[str, str]] | None = None, vis: str = "public") -> dict:
    """Create a class operation descriptor."""
    return {"name": name, "ret": ret, "params": params or [], "vis": vis}


def fmt_attr(aname: str, atype: str, is_arr: bool, vis: str = "private") -> str:
    sym = "-" if vis == "private" else "+"
    return f"{sym} {aname} : {atype}{'[]' if is_arr else ''}"


def fmt_op(o: dict) -> str:
    sym = "-" if o["vis"] == "private" else "+"
    pstr = ", ".join(f"{pn} : {pt}" for pn, pt in o["params"])
    ret_part = f" : {o['ret']}" if o["ret"] else ""
    return f"{sym} {o['name']}({pstr}){ret_part}"


def load_model_xml(entity_cd_xml: Path) -> tuple[dict[str, list[tuple[str, str, bool]]], list[dict]]:
    """Extract lossless entity attributes and Assoc connectors from a module Entity Class Diagram XML."""
    tree = ET.parse(entity_cd_xml)
    models = tree.getroot().find("./Models")
    id_to_name: dict[str, str] = {}
    attrs_by_name: dict[str, list[tuple[str, str, bool]]] = {}
    for cls in models.findall(".//Class"):
        if "Id" in cls.attrib and "Idref" not in cls.attrib and cls.find("./ModelChildren") is not None:
            cname = cls.attrib["Name"]
            cid = cls.attrib["Id"]
            id_to_name[cid] = cname
            attrs_by_name[cname] = [
                (
                    a.attrib["Name"],
                    a.attrib.get("Type", ""),
                    a.attrib.get("TypeModifier", "") == "[]",
                )
                for a in cls.findall("./ModelChildren/Attribute")
            ]
    assocs: list[dict] = []
    for a in models.findall(".//Association"):
        if "Id" in a.attrib and a.find("./FromEnd/AssociationEnd") is not None:
            fe = a.find("./FromEnd/AssociationEnd")
            te = a.find("./ToEnd/AssociationEnd")
            assocs.append(
                {
                    "kind": "Assoc",
                    "from": f"m_{id_to_name[fe.attrib['EndModelElement']]}",
                    "to": f"m_{id_to_name[te.attrib['EndModelElement']]}",
                    "agg": fe.attrib.get("AggregationKind", "None"),
                    "from_mult": fe.attrib.get("Multiplicity", "1"),
                    "to_mult": te.attrib.get("Multiplicity", "0..*"),
                }
            )
    return attrs_by_name, assocs


class PackageGridRouter:
    """Multi-package non-uniform orthogonal channel A* router with 0 collinear overlaps."""

    OPP_H = {0: 1, 1: 0, 2: 3, 3: 2}

    def __init__(
        self,
        cls_info: dict[str, dict],
        pkg_rects: dict[str, dict],
        xs_all: list[int],
        ys_all: list[int],
    ) -> None:
        self.cls_info = cls_info
        self.pkg_rects = pkg_rects
        self.xs_all = xs_all
        self.ys_all = ys_all
        self.nx = len(xs_all)
        self.ny = len(ys_all)

        self.valid_h = [
            [not self.seg_hits_any(xs_all[ix], ys_all[iy], xs_all[ix + 1], ys_all[iy], pad=5) for iy in range(self.ny)]
            for ix in range(self.nx - 1)
        ]
        self.valid_v = [
            [not self.seg_hits_any(xs_all[ix], ys_all[iy], xs_all[ix], ys_all[iy + 1], pad=5) for iy in range(self.ny - 1)]
            for ix in range(self.nx)
        ]
        self.used_ports: dict[tuple[str, str], list[int]] = defaultdict(list)
        self.reserved_h: dict[int, list[tuple[int, int]]] = defaultdict(list)
        self.reserved_v: dict[int, list[tuple[int, int]]] = defaultdict(list)

    def seg_hits_any(self, x1: int, y1: int, x2: int, y2: int, pad: int = 5, own: tuple[str, ...] = ()) -> bool:
        for k, info in self.cls_info.items():
            eff_pad = 0 if k in own else pad
            if seg_hits_box(x1, y1, x2, y2, info, pad=eff_pad):
                return True
        return False

    def port_is_free(self, key: str, side: str, coord: int, min_gap: int = 12) -> bool:
        return all(abs(coord - u) >= min_gap for u in self.used_ports[(key, side)])

    def overlaps_h(self, y: int, x0: int, x1: int, pad: int = 2) -> bool:
        if x0 == x1:
            return False
        lo, hi = (x0, x1) if x0 < x1 else (x1, x0)
        return any(min(hi, b) - max(lo, a) >= -pad for a, b in self.reserved_h.get(y, ()))

    def overlaps_v(self, x: int, y0: int, y1: int, pad: int = 2) -> bool:
        if y0 == y1:
            return False
        lo, hi = (y0, y1) if y0 < y1 else (y1, y0)
        return any(min(hi, b) - max(lo, a) >= -pad for a, b in self.reserved_v.get(x, ()))

    def overlaps_seg(self, p0: tuple[int, int], p1: tuple[int, int], pad: int = 2) -> bool:
        if p0 == p1:
            return False
        return self.overlaps_h(p0[1], p0[0], p1[0], pad=pad) if p0[1] == p1[1] else self.overlaps_v(p0[0], p0[1], p1[1], pad=pad)

    def crosses_seg(self, p0: tuple[int, int], p1: tuple[int, int]) -> int:
        if p0[1] == p1[1]:
            lo, hi = sorted((p0[0], p1[0]))
            y = p0[1]
            return sum(1 for vx, segs in self.reserved_v.items() if lo < vx < hi for y0, y1 in segs if y0 < y < y1)
        lo, hi = sorted((p0[1], p1[1]))
        x = p0[0]
        return sum(1 for hy, segs in self.reserved_h.items() if lo < hy < hi for x0, x1 in segs if x0 < x < x1)

    def free_port_candidates(self, box: dict, side: str, target_box: dict) -> list[int]:
        if side in ("T", "B"):
            lo, hi = box["x"] + 14, box["x"] + box["w"] - 14
            span = max(0, (hi - lo) // 2)
            steps = span // 13
            cands = [box["cx"]]
            for k in range(1, steps + 1):
                if box["cx"] + k * 13 <= hi:
                    cands.append(box["cx"] + k * 13)
                if box["cx"] - k * 13 >= lo:
                    cands.append(box["cx"] - k * 13)
            cands = [p for p in cands if self.port_is_free(box["key"], side, p)]
            cands.sort(key=lambda p: abs(p - target_box["cx"]) * 2 + abs(p - box["cx"]) // 4)
            return cands
        lo, hi = box["y"] + 16, box["y"] + box["h"] - 14
        span = max(0, (hi - lo) // 2)
        steps = span // 13
        cands = [box["cy"]]
        for k in range(1, steps + 1):
            if box["cy"] + k * 13 <= hi:
                cands.append(box["cy"] + k * 13)
            if box["cy"] - k * 13 >= lo:
                cands.append(box["cy"] - k * 13)
        cands = [p for p in cands if self.port_is_free(box["key"], side, p)]
        cands.sort(key=lambda p: abs(p - target_box["cy"]) * 2 + abs(p - box["cy"]) // 4)
        return cands

    def border_point(self, box: dict, side: str, coord: int) -> tuple[int, int]:
        if side == "L":
            return (box["x"] - 1, coord)
        if side == "R":
            return (box["x"] + box["w"] + 1, coord)
        if side == "T":
            return (coord, box["y"] - 1)
        return (coord, box["y"] + box["h"] + 1)

    def port_access_indices(self, box: dict, side: str, coord: int) -> list[tuple[int, int]]:
        if side == "L":
            xs = [ix for ix in range(self.nx - 1, -1, -1) if self.xs_all[ix] <= box["x"] - 12]
            ys = sorted(range(self.ny), key=lambda iy: abs(self.ys_all[iy] - coord))[:7]
            return [(ix, iy) for ix in xs[:14] for iy in ys if not self.seg_hits_any(box["x"] - 1, coord, self.xs_all[ix], coord, own=(box["key"],)) and not self.seg_hits_any(self.xs_all[ix], coord, self.xs_all[ix], self.ys_all[iy], own=(box["key"],))]
        if side == "R":
            xs = [ix for ix in range(self.nx) if self.xs_all[ix] >= box["x"] + box["w"] + 12]
            ys = sorted(range(self.ny), key=lambda iy: abs(self.ys_all[iy] - coord))[:7]
            return [(ix, iy) for ix in xs[:14] for iy in ys if not self.seg_hits_any(box["x"] + box["w"] + 1, coord, self.xs_all[ix], coord, own=(box["key"],)) and not self.seg_hits_any(self.xs_all[ix], coord, self.xs_all[ix], self.ys_all[iy], own=(box["key"],))]
        if side == "T":
            ys = [iy for iy in range(self.ny - 1, -1, -1) if self.ys_all[iy] <= box["y"] - 12]
            xs = sorted(range(self.nx), key=lambda ix: abs(self.xs_all[ix] - coord))[:7]
            return [(ix, iy) for iy in ys[:14] for ix in xs if not self.seg_hits_any(coord, box["y"] - 1, coord, self.ys_all[iy], own=(box["key"],)) and not self.seg_hits_any(coord, self.ys_all[iy], self.xs_all[ix], self.ys_all[iy], own=(box["key"],))]
        ys = [iy for iy in range(self.ny) if self.ys_all[iy] >= box["y"] + box["h"] + 12]
        xs = sorted(range(self.nx), key=lambda ix: abs(self.xs_all[ix] - coord))[:7]
        return [(ix, iy) for iy in ys[:14] for ix in xs if not self.seg_hits_any(coord, box["y"] + box["h"] + 1, coord, self.ys_all[iy], own=(box["key"],)) and not self.seg_hits_any(coord, self.ys_all[iy], self.xs_all[ix], self.ys_all[iy], own=(box["key"],))]

    def astar(
        self,
        starts: list[tuple[int, int, int, tuple[int, int], tuple[tuple[int, int], ...]]],
        goal_map: dict[tuple[int, int], list[tuple[int, tuple[int, int], tuple[tuple[int, int], ...]]]],
        goal_pt: tuple[int, int],
        allowed_pkgs: set[str],
        same_pkg: str | None = None,
    ) -> list[tuple[int, int]] | None:
        gx, gy = goal_pt
        pq: list[tuple[int, int, int, int, int]] = []
        best: dict[tuple[int, int, int], int] = {}
        parent: dict[tuple[int, int, int], tuple[int, int, int] | None] = {}
        start_meta: dict[tuple[int, int, int], tuple[tuple[int, int], ...]] = {}

        disallowed_boxes = [r for pname, r in self.pkg_rects.items() if pname not in allowed_pkgs]
        keep_rect = self.pkg_rects[same_pkg] if same_pkg else None
        all_top_y = min(r["y"] for r in self.pkg_rects.values())
        all_bot_y = max(r["y"] + r["h"] for r in self.pkg_rects.values())
        all_left_x = min(r["x"] for r in self.pkg_rects.values())
        all_right_x = max(r["x"] + r["w"] for r in self.pkg_rects.values())

        for cost, ix, iy, hd, npt, init_segs in starts:
            if any(self.overlaps_seg(s0, s1) for s0, s1 in init_segs):
                continue
            c = cost + sum(self.crosses_seg(s0, s1) * 1800 for s0, s1 in init_segs)
            st = (ix, iy, hd)
            if st not in best or c < best[st]:
                best[st] = c
                parent[st] = None
                start_meta[st] = init_segs
                heapq.heappush(pq, (c + abs(npt[0] - gx) + abs(npt[1] - gy), c, ix, iy, hd))

        best_end: tuple[int, tuple[int, int, int], tuple[tuple[int, int], ...]] | None = None
        while pq:
            f, g, ix, iy, hd = heapq.heappop(pq)
            st = (ix, iy, hd)
            if g != best.get(st):
                continue
            if best_end is not None and f >= best_end[0]:
                break

            x, y = self.xs_all[ix], self.ys_all[iy]
            if (ix, iy) in goal_map:
                for extra_cost, _, end_segs in goal_map[(ix, iy)]:
                    if any(self.overlaps_seg(s0, s1) for s0, s1 in end_segs):
                        continue
                    tot = g + extra_cost + sum(self.crosses_seg(s0, s1) * 1800 for s0, s1 in end_segs)
                    if best_end is None or tot < best_end[0]:
                        best_end = (tot, st, end_segs)

            for nd, (dx, dy) in enumerate(((1, 0), (-1, 0), (0, 1), (0, -1))):
                if hd == self.OPP_H[nd]:
                    continue
                nix, niy = ix + dx, iy + dy
                if not (0 <= nix < self.nx and 0 <= niy < self.ny):
                    continue
                if dx > 0 and not self.valid_h[ix][iy]:
                    continue
                if dx < 0 and not self.valid_h[ix - 1][iy]:
                    continue
                if dy > 0 and not self.valid_v[ix][iy]:
                    continue
                if dy < 0 and not self.valid_v[ix][iy - 1]:
                    continue

                nxp, nyp = self.xs_all[nix], self.ys_all[niy]
                if self.overlaps_seg((x, y), (nxp, nyp), pad=1):
                    continue
                step = abs(nxp - x) + abs(nyp - y) + (750 if nd != hd else 0)
                step += self.crosses_seg((x, y), (nxp, nyp)) * 1800
                if keep_rect is not None:
                    kx1, ky1 = keep_rect["x"] + 6, keep_rect["y"] + 6
                    kx2, ky2 = keep_rect["x"] + keep_rect["w"] - 6, keep_rect["y"] + keep_rect["h"] - 6
                    if not (kx1 <= nxp <= kx2 and ky1 <= nyp <= ky2):
                        step += 120000
                else:
                    if nyp < all_top_y or nyp > all_bot_y or nxp < all_left_x or nxp > all_right_x:
                        step += 80000
                    for pb in disallowed_boxes:
                        if seg_hits_box(x, y, nxp, nyp, pb, pad=0):
                            step += 80000
                            break

                ng = g + step
                nst = (nix, niy, nd)
                if ng < best.get(nst, 10**18):
                    best[nst] = ng
                    parent[nst] = st
                    heapq.heappush(pq, (ng + abs(nxp - gx) + abs(nyp - gy), ng, nix, niy, nd))

        if best_end is None:
            return None
        _, st, end_segs = best_end
        chain: list[tuple[int, int, int]] = []
        cur: tuple[int, int, int] | None = st
        while cur is not None:
            chain.append(cur)
            cur = parent[cur]
        chain.reverse()
        init_segs = start_meta[chain[0]]
        pts: list[tuple[int, int]] = [init_segs[0][0]]
        for _, s1 in init_segs:
            pts.append(s1)
        for ix, iy, _ in chain[1:]:
            pts.append((self.xs_all[ix], self.ys_all[iy]))
        for _, s1 in end_segs:
            pts.append(s1)
        return simplify_ortho(pts)

    def preferred_sides(self, a: dict, b: dict) -> list[tuple[str, str]]:
        dx, dy = b["cx"] - a["cx"], b["cy"] - a["cy"]
        pairs: list[tuple[str, str]] = []
        if abs(dx) >= abs(dy):
            pairs.append(("R", "L") if dx >= 0 else ("L", "R"))
            pairs.append(("B", "T") if dy >= 0 else ("T", "B"))
        else:
            pairs.append(("B", "T") if dy >= 0 else ("T", "B"))
            pairs.append(("R", "L") if dx >= 0 else ("L", "R"))
        for sa in ("R", "B", "L", "T"):
            for sb in ("L", "T", "R", "B"):
                if (sa, sb) not in pairs:
                    pairs.append((sa, sb))
        return pairs

    def commit(self, fk: str, tk: str, pts: list[tuple[int, int]]) -> list[tuple[int, int]]:
        for end_k, pt in ((fk, pts[0]), (tk, pts[-1])):
            box = self.cls_info[end_k]
            px, py = pt
            if abs(px - (box["x"] - 1)) <= 2:
                self.used_ports[(end_k, "L")].append(py)
            elif abs(px - (box["x"] + box["w"] + 1)) <= 2:
                self.used_ports[(end_k, "R")].append(py)
            elif abs(py - (box["y"] - 1)) <= 2:
                self.used_ports[(end_k, "T")].append(px)
            else:
                self.used_ports[(end_k, "B")].append(px)
        for p0, p1 in zip(pts, pts[1:]):
            if p0[1] == p1[1]:
                self.reserved_h[p0[1]].append((min(p0[0], p1[0]), max(p0[0], p1[0])))
            else:
                self.reserved_v[p0[0]].append((min(p0[1], p1[1]), max(p0[1], p1[1])))
        return pts

    def route_pair(self, fk: str, tk: str) -> list[tuple[int, int]]:
        a, b = self.cls_info[fk], self.cls_info[tk]
        allowed_pkgs = {a["pkg"], b["pkg"]}
        side_pairs = self.preferred_sides(a, b)

        for sa, sb in side_pairs[:2]:
            pa_c = self.free_port_candidates(a, sa, b)
            pb_c = self.free_port_candidates(b, sb, a)
            if sa in ("L", "R") and sb in ("L", "R"):
                shared = sorted(set(pa_c) & set(pb_c), key=lambda y: abs(y - (a["cy"] + b["cy"]) // 2))
                for py in shared:
                    if sa == "R" and sb == "L" and a["x"] + a["w"] < b["x"]:
                        p0, p1 = (a["x"] + a["w"] + 1, py), (b["x"] - 1, py)
                    elif sa == "L" and sb == "R" and b["x"] + b["w"] < a["x"]:
                        p0, p1 = (a["x"] - 1, py), (b["x"] + b["w"] + 1, py)
                    else:
                        continue
                    if not self.seg_hits_any(p0[0], p0[1], p1[0], p1[1], own=(fk, tk)) and not self.overlaps_seg(p0, p1) and self.crosses_seg(p0, p1) == 0:
                        return self.commit(fk, tk, [p0, p1])
            elif sa in ("T", "B") and sb in ("T", "B"):
                shared = sorted(set(pa_c) & set(pb_c), key=lambda x: abs(x - (a["cx"] + b["cx"]) // 2))
                for px in shared:
                    if sa == "B" and sb == "T" and a["y"] + a["h"] < b["y"]:
                        p0, p1 = (px, a["y"] + a["h"] + 1), (px, b["y"] - 1)
                    elif sa == "T" and sb == "B" and b["y"] + b["h"] < a["y"]:
                        p0, p1 = (px, a["y"] - 1), (px, b["y"] + b["h"] + 1)
                    else:
                        continue
                    if not self.seg_hits_any(p0[0], p0[1], p1[0], p1[1], own=(fk, tk)) and not self.overlaps_seg(p0, p1) and self.crosses_seg(p0, p1) == 0:
                        return self.commit(fk, tk, [p0, p1])

        dir_map = {"R": 0, "L": 1, "B": 2, "T": 3}
        for batch in (side_pairs[:4], side_pairs):
            starts = []
            goal_map: dict[tuple[int, int], list[tuple[int, tuple[int, int], tuple[tuple[int, int], ...]]]] = defaultdict(list)
            for sa, sb in batch:
                for ca in self.free_port_candidates(a, sa, b)[:6]:
                    p0 = self.border_point(a, sa, ca)
                    for ix, iy in self.port_access_indices(a, sa, ca):
                        npt = (self.xs_all[ix], self.ys_all[iy])
                        segs = ((p0, (npt[0], p0[1])), ((npt[0], p0[1]), npt)) if sa in ("L", "R") else ((p0, (p0[0], npt[1])), ((p0[0], npt[1]), npt))
                        hd = dir_map[sa] if segs[1][0] == segs[1][1] else (dir_map["B"] if segs[1][1][1] > segs[1][0][1] else dir_map["T"]) if sa in ("L", "R") else (dir_map["R"] if segs[1][1][0] > segs[1][0][0] else dir_map["L"])
                        if segs[1][0] == segs[1][1]:
                            segs = (segs[0],)
                        if any(self.seg_hits_any(s0[0], s0[1], s1[0], s1[1], own=(fk, tk)) for s0, s1 in segs):
                            continue
                        cost = abs(npt[0] - p0[0]) + abs(npt[1] - p0[1]) + (600 if len(segs) > 1 else 0) + (abs(ca - (a["cy"] if sa in ("L", "R") else a["cx"])) // 4)
                        starts.append((cost, ix, iy, hd, npt, segs))
                for cb in self.free_port_candidates(b, sb, a)[:6]:
                    p1 = self.border_point(b, sb, cb)
                    for ix, iy in self.port_access_indices(b, sb, cb):
                        npt = (self.xs_all[ix], self.ys_all[iy])
                        segs = ((npt, (npt[0], p1[1])), ((npt[0], p1[1]), p1)) if sb in ("L", "R") else ((npt, (p1[0], npt[1])), ((p1[0], npt[1]), p1))
                        if segs[0][0] == segs[0][1]:
                            segs = (segs[1],)
                        if any(self.seg_hits_any(s0[0], s0[1], s1[0], s1[1], own=(fk, tk)) for s0, s1 in segs):
                            continue
                        cost = abs(p1[0] - npt[0]) + abs(p1[1] - npt[1]) + (600 if len(segs) > 1 else 0) + (abs(cb - (b["cy"] if sb in ("L", "R") else b["cx"])) // 4)
                        goal_map[(ix, iy)].append((cost, npt, segs))
            if starts and goal_map:
                same_pkg = a["pkg"] if a["pkg"] == b["pkg"] else None
                pts = self.astar(starts, goal_map, (b["cx"], b["cy"]), allowed_pkgs, same_pkg=same_pkg)
                if pts is not None:
                    return self.commit(fk, tk, pts)

        raise RuntimeError(f"Failed orthogonal route for {fk} -> {tk}")


def rect_hits_rect(a: tuple[int, int, int, int], b: tuple[int, int, int, int], pad: int = 2) -> bool:
    ax, ay, aw, ah = a
    bx, by, bw, bh = b
    return not (ax + aw + pad <= bx or bx + bw + pad <= ax or ay + ah + pad <= by or by + bh + pad <= ay)


def rect_hits_seg(rx: int, ry: int, rw: int, rh: int, p0: tuple[int, int], p1: tuple[int, int], pad: int = 2) -> bool:
    x1, y1, x2, y2 = rx - pad, ry - pad, rx + rw + pad, ry + rh + pad
    if p0[0] == p1[0]:
        lo, hi = min(p0[1], p1[1]), max(p0[1], p1[1])
        return x1 <= p0[0] <= x2 and hi >= y1 and lo <= y2
    lo, hi = min(p0[0], p1[0]), max(p0[0], p1[0])
    return y1 <= p0[1] <= y2 and hi >= x1 and lo <= x2


def place_mult_rect(
    p0: tuple[int, int],
    p1: tuple[int, int],
    text: str,
    is_from: bool,
    diamond: bool,
    all_boxes: list[dict],
    all_segs: list[tuple[tuple[int, int], tuple[int, int]]],
    placed_rects: list[tuple[int, int, int, int]],
) -> tuple[int, int, int, int]:
    w = 27 if len(text) <= 3 else 32
    h = 15
    dx = 1 if p1[0] > p0[0] else (-1 if p1[0] < p0[0] else 0)
    dy = 1 if p1[1] > p0[1] else (-1 if p1[1] < p0[1] else 0)
    base_off = 16 if (is_from and diamond) else 6
    cands: list[tuple[int, int]] = []
    if dx != 0:
        for extra in (0, 14, 28):
            off = base_off + extra
            cx = p0[0] + dx * off if dx > 0 else p0[0] - off - w
            cands.append((cx, p0[1] - h - 3))
            cands.append((cx, p0[1] + 4))
    else:
        for off in (14, 4, 26):
            cy = p0[1] + dy * off if dy > 0 else p0[1] - off - h
            cands.append((p0[0] + 6, cy))
            cands.append((p0[0] - w - 6, cy))
    for cx, cy in cands:
        cand = (int(cx), int(cy), w, h)
        if any(rect_hits_rect(cand, (b["x"], b["y"], b["w"], b["h"]), pad=1) for b in all_boxes):
            continue
        if any(rect_hits_seg(*cand, s0, s1, pad=1) for s0, s1 in all_segs):
            continue
        if any(rect_hits_rect(cand, r, pad=2) for r in placed_rects):
            continue
        placed_rects.append(cand)
        return cand
    fb = (int(cands[0][0]), int(cands[0][1]), w, h)
    placed_rects.append(fb)
    return fb


def audit_detailed_xml(xml_path: Path) -> dict[str, int]:
    """Validate unique IDs, ID refs, disjoint Packages, ZOrder hierarchy, and 0-overlap orthogonal geometry."""
    root = ET.parse(xml_path).getroot()
    ids = [e.attrib["Id"] for e in root.iter() if "Id" in e.attrib]
    assert len(ids) == len(set(ids)), "Duplicate IDs!"
    id_set = set(ids)
    ref_attrs = (
        "Idref", "MetaModelElement", "Model", "From", "To",
        "EndModelElement", "EndRelationshipFromMetaModelElement", "EndRelationshipToMetaModelElement",
    )
    bad = [(e.tag, a, e.attrib[a]) for e in root.iter() for a in ref_attrs if a in e.attrib and e.attrib[a] not in id_set]
    assert not bad, f"Broken refs: {bad[:5]}"

    cls_boxes: dict[str, dict] = {}
    pkg_boxes: dict[str, dict] = {}
    cls_zs: list[int] = []
    pkg_zs: list[int] = []
    for sh in root.findall("./Diagrams/ClassDiagram/Shapes//Package"):
        pkg_boxes[sh.attrib["Id"]] = {
            "x": int(float(sh.attrib["X"])), "y": int(float(sh.attrib["Y"])),
            "w": int(float(sh.attrib["Width"])), "h": int(float(sh.attrib["Height"])),
            "name": sh.attrib.get("Name", ""),
        }
        pkg_zs.append(int(sh.attrib.get("ZOrder", 0)))
    for sh in root.findall("./Diagrams/ClassDiagram/Shapes//Class"):
        cls_boxes[sh.attrib["Id"]] = {
            "x": int(float(sh.attrib["X"])), "y": int(float(sh.attrib["Y"])),
            "w": int(float(sh.attrib["Width"])), "h": int(float(sh.attrib["Height"])),
            "name": sh.attrib.get("Name", ""),
        }
        cls_zs.append(int(sh.attrib.get("ZOrder", 0)))

    if pkg_zs and cls_zs:
        assert max(cls_zs) < min(pkg_zs), f"ZOrder hazard: max(Class ZOrder)={max(cls_zs)} >= min(Package ZOrder)={min(pkg_zs)}"

    plist = list(pkg_boxes.values())
    for i in range(len(plist)):
        for j in range(i + 1, len(plist)):
            a, b = plist[i], plist[j]
            assert not rect_hits_rect((a["x"], a["y"], a["w"], a["h"]), (b["x"], b["y"], b["w"], b["h"]), pad=10), f"Packages overlap: {a['name']} vs {b['name']}"

    h_segs: dict[int, list[tuple[int, int, int]]] = defaultdict(list)
    v_segs: dict[int, list[tuple[int, int, int]]] = defaultdict(list)
    port_groups: dict[tuple[str, str], list[int]] = defaultdict(list)
    non_ortho = box_hits = u_turns = 0

    conns = list(root.findall("./Diagrams/ClassDiagram/Connectors/*"))
    for eid, c in enumerate(conns):
        pts = [(int(float(p.attrib["X"])), int(float(p.attrib["Y"]))) for p in c.findall("./Points/Point")]
        for p0, p1 in zip(pts, pts[1:]):
            if p0[0] != p1[0] and p0[1] != p1[1]:
                non_ortho += 1
            elif p0[1] == p1[1]:
                lo, hi = sorted((p0[0], p1[0]))
                h_segs[p0[1]].append((lo, hi, eid))
            else:
                lo, hi = sorted((p0[1], p1[1]))
                v_segs[p0[0]].append((lo, hi, eid))
            for sh in cls_boxes.values():
                if seg_hits_box(p0[0], p0[1], p1[0], p1[1], sh, pad=0):
                    box_hits += 1
        for i in range(len(pts) - 2):
            dx1, dy1 = pts[i + 1][0] - pts[i][0], pts[i + 1][1] - pts[i][1]
            dx2, dy2 = pts[i + 2][0] - pts[i + 1][0], pts[i + 2][1] - pts[i + 1][1]
            if dx1 * dx2 + dy1 * dy2 < 0:
                u_turns += 1
        for end_attr, pt in (("From", pts[0]), ("To", pts[-1])):
            sid = c.attrib.get(end_attr, "")
            if sid in cls_boxes:
                sh = cls_boxes[sid]
                px, py = pt
                if abs(px - (sh["x"] - 1)) <= 2:
                    port_groups[(sid, "L")].append(py)
                elif abs(px - (sh["x"] + sh["w"] + 1)) <= 2:
                    port_groups[(sid, "R")].append(py)
                elif abs(py - (sh["y"] - 1)) <= 2:
                    port_groups[(sid, "T")].append(px)
                elif abs(py - (sh["y"] + sh["h"] + 1)) <= 2:
                    port_groups[(sid, "B")].append(px)

    col_overlaps = 0
    for mp in (h_segs, v_segs):
        for lst in mp.values():
            for i in range(len(lst)):
                for j in range(i + 1, len(lst)):
                    a0, b0, e0 = lst[i]
                    a1, b1, e1 = lst[j]
                    if e0 != e1 and min(b0, b1) - max(a0, a1) >= 0:
                        col_overlaps += 1

    crossings = sum(
        1
        for y, hl in h_segs.items()
        for hx0, hx1, he in hl
        for x, vl in v_segs.items()
        if hx0 < x < hx1
        for vy0, vy1, ve in vl
        if he != ve and vy0 < y < vy1
    )
    min_port_gap = min(
        (lst[i + 1] - lst[i] for vals in port_groups.values() for lst in [sorted(vals)] for i in range(len(lst) - 1)),
        default=999,
    )
    return {
        "packages": len(pkg_boxes),
        "classes": len(cls_boxes),
        "connectors": len(conns),
        "dependencies": sum(1 for c in conns if c.tag == "Dependency"),
        "arrowed_assocs": sum(1 for c in conns if c.tag == "Association" and c.attrib.get("ShowNavigationArrows", "0") != "0"),
        "generalizations": sum(1 for c in conns if c.tag == "Generalization"),
        "realizations": sum(1 for c in conns if c.tag == "Realization"),
        "unique_ids": len(ids),
        "non_ortho": non_ortho,
        "box_hits": box_hits,
        "u_turns": u_turns,
        "col_overlaps": col_overlaps,
        "crossings": crossings,
        "min_port_gap": min_port_gap,
    }


def verify_with_vp_cli(
    xml_path: Path,
    out_vp_png: Path | None = None,
    vp_scripts: Path = DEFAULT_VP_SCRIPTS,
) -> dict[str, int]:
    """Run Visual Paradigm CE ImportXML.bat -file + ExportXML.bat -simple and optionally copy rendered PNG."""
    with tempfile.TemporaryDirectory(prefix="vp-verify-") as tmpd:
        tdp = Path(tmpd)
        vpp = tdp / "verify.vpp"
        exp_dir = tdp / "exp"
        exp_dir.mkdir()
        r_imp = subprocess.run(
            ["cmd", "/c", "ImportXML.bat", "-project", str(vpp), "-file", str(xml_path)],
            cwd=str(vp_scripts),
            capture_output=True,
            text=True,
        )
        r_exp = subprocess.run(
            ["cmd", "/c", "ExportXML.bat", "-project", str(vpp), "-out", str(exp_dir), "-simple"],
            cwd=str(vp_scripts),
            capture_output=True,
            text=True,
        )
        assert r_imp.returncode == 0 and r_exp.returncode == 0, (r_imp.stdout, r_exp.stdout)
        exp_xml = ET.parse(exp_dir / "project.xml").getroot()
        png_files = list(exp_dir.glob("*.png"))
        if out_vp_png is not None and png_files:
            out_vp_png.parent.mkdir(parents=True, exist_ok=True)
            shutil.copy2(png_files[0], out_vp_png)
        return {
            "packages": len(exp_xml.findall("./Models/Package")),
            "model_classes": len(exp_xml.findall("./Models/Package/ModelChildren/Class")),
            "diag_pkgs": len(exp_xml.findall("./Diagrams/ClassDiagram/Shapes/Package")),
            "diag_classes": len(exp_xml.findall("./Diagrams/ClassDiagram/Shapes//Class")),
            "diag_conns": len(exp_xml.findall("./Diagrams/ClassDiagram/Connectors/*")),
        }


def main() -> None:
    parser = argparse.ArgumentParser(description="Audit Visual Paradigm Detailed Class Diagram XML.")
    parser.add_argument("--audit-xml", required=True, help="Path to detailed class diagram XML")
    parser.add_argument("--vp-check", action="store_true", help="Also verify ImportXML/ExportXML via VP CLI")
    args = parser.parse_args()
    p = Path(args.audit_xml)
    metrics = audit_detailed_xml(p)
    print("[AUDIT]", metrics)
    assert metrics["non_ortho"] == 0 and metrics["box_hits"] == 0 and metrics["u_turns"] == 0 and metrics["col_overlaps"] == 0, metrics
    if args.vp_check:
        rt = verify_with_vp_cli(p)
        print("[VP ROUNDTRIP]", rt)


if __name__ == "__main__":
    main()
