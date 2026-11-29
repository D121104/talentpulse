"""Zero-overlap orthogonal multi-port A* channel router and Visual Paradigm XML auditor.

Provides:
- ZeroOverlapRouter: grid-aligned multi-lane channel router guaranteeing 0 collinear overlaps,
  spaced box border ports (>= 13px), 0 box intersections, and 0 U-turns.
- render_class_svg_preview: generates an HTML+SVG preview with aggregation diamonds.
- audit_vp_xml: parses any Visual Paradigm ClassDiagram/UseCaseDiagram/ORMDiagram XML to verify unique IDs,
  valid ID references, orthogonality, collinear overlaps, crossings, box hits, and port gaps.
"""

from __future__ import annotations

import argparse
import heapq
import xml.etree.ElementTree as ET
from collections import defaultdict
from pathlib import Path
from xml.sax.saxutils import escape


def seg_hits_box(x1: int, y1: int, x2: int, y2: int, box: dict, pad: int = 8) -> bool:
    """Return True if orthogonal segment (x1,y1)-(x2,y2) intersects box inflated by pad."""
    bx1, by1 = box["x"] - pad, box["y"] - pad
    bx2, by2 = box["x"] + box["w"] + pad, box["y"] + box["h"] + pad
    if x1 == x2:
        lo, hi = (y1, y2) if y1 <= y2 else (y2, y1)
        return bx1 <= x1 <= bx2 and hi >= by1 and lo <= by2
    lo, hi = (x1, x2) if x1 <= x2 else (x2, x1)
    return by1 <= y1 <= by2 and hi >= bx1 and lo <= bx2


def simplify_ortho(pts: list[tuple[int, int]]) -> list[tuple[int, int]]:
    """Remove duplicate consecutive points and intermediate collinear points."""
    out: list[tuple[int, int]] = []
    for p in pts:
        if not out or out[-1] != p:
            out.append(p)
    cleaned: list[tuple[int, int]] = []
    for p in out:
        while len(cleaned) >= 2:
            x0, y0 = cleaned[-2]
            x1, y1 = cleaned[-1]
            x2, y2 = p
            if (x0 == x1 == x2) or (y0 == y1 == y2):
                cleaned.pop()
            else:
                break
        cleaned.append(p)
    return cleaned


def two_segs_overlap(
    s1: tuple[tuple[int, int], tuple[int, int]],
    s2: tuple[tuple[int, int], tuple[int, int]],
    pad: int = 2,
) -> bool:
    """Return True if two orthogonal segments are collinear and within pad pixels."""
    a0, a1 = s1
    b0, b1 = s2
    if a0[1] == a1[1] and b0[1] == b1[1] and a0[1] == b0[1]:
        al, ah = sorted((a0[0], a1[0]))
        bl, bh = sorted((b0[0], b1[0]))
        return min(ah, bh) - max(al, bl) >= -pad
    if a0[0] == a1[0] and b0[0] == b1[0] and a0[0] == b0[0]:
        al, ah = sorted((a0[1], a1[1]))
        bl, bh = sorted((b0[1], b1[1]))
        return min(ah, bh) - max(al, bl) >= -pad
    return False


class ZeroOverlapRouter:
    """Grid-cell channel A* router with multi-port reservation."""

    OPP_H = {0: 1, 1: 0, 2: 3, 3: 2}

    def __init__(
        self,
        cls_info: dict[str, dict],
        col_x: dict[int, int],
        col_right: dict[int, int],
        row_y: dict[int, int],
        row_bottom: dict[int, int],
        num_cols: int,
        num_rows: int,
        outer_margin: int = 160,
        num_lanes: int = 11,
        lane_step: int = 12,
    ) -> None:
        self.cls_info = cls_info
        self.aisle_v: list[list[int]] = []
        self.xs_all: list[int] = []
        half = (num_lanes - 1) // 2

        for c in range(num_cols + 1):
            if c == 0:
                center = outer_margin // 2
            elif c == num_cols:
                center = col_right[num_cols - 1] + outer_margin // 2
            else:
                center = (col_right[c - 1] + col_x[c]) // 2
            idxs: list[int] = []
            for k in range(-half, half + 1):
                idxs.append(len(self.xs_all))
                self.xs_all.append(center + k * lane_step)
            self.aisle_v.append(idxs)

        self.street_h: list[list[int]] = []
        self.ys_all: list[int] = []
        for r in range(num_rows + 1):
            if r == 0:
                center = outer_margin // 2
            elif r == num_rows:
                center = row_bottom[num_rows - 1] + outer_margin // 2
            else:
                center = (row_bottom[r - 1] + row_y[r]) // 2
            idxs = []
            for k in range(-half, half + 1):
                idxs.append(len(self.ys_all))
                self.ys_all.append(center + k * lane_step)
            self.street_h.append(idxs)

        self.nx = len(self.xs_all)
        self.ny = len(self.ys_all)

        self.valid_h = [
            [
                not self.seg_hits_any(self.xs_all[ix], self.ys_all[iy], self.xs_all[ix + 1], self.ys_all[iy], pad=6)
                for iy in range(self.ny)
            ]
            for ix in range(self.nx - 1)
        ]
        self.valid_v = [
            [
                not self.seg_hits_any(self.xs_all[ix], self.ys_all[iy], self.xs_all[ix], self.ys_all[iy + 1], pad=6)
                for iy in range(self.ny - 1)
            ]
            for ix in range(self.nx)
        ]

        self.used_ports: dict[tuple[str, str], list[int]] = defaultdict(list)
        self.reserved_h: dict[int, list[tuple[int, int]]] = defaultdict(list)
        self.reserved_v: dict[int, list[tuple[int, int]]] = defaultdict(list)

    def seg_hits_any(self, x1: int, y1: int, x2: int, y2: int, pad: int = 8, own: tuple[str, ...] = ()) -> bool:
        for k, info in self.cls_info.items():
            eff_pad = 0 if k in own else pad
            if seg_hits_box(x1, y1, x2, y2, info, pad=eff_pad):
                return True
        return False

    def port_is_free(self, key: str, side: str, coord: int, min_gap: int = 13) -> bool:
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
        if p0[1] == p1[1]:
            return self.overlaps_h(p0[1], p0[0], p1[0], pad=pad)
        return self.overlaps_v(p0[0], p0[1], p1[1], pad=pad)

    def crosses_h(self, y: int, x0: int, x1: int) -> int:
        lo, hi = (x0, x1) if x0 < x1 else (x1, x0)
        return sum(
            1
            for vx, segs in self.reserved_v.items()
            if lo < vx < hi
            for y0, y1 in segs
            if y0 < y < y1
        )

    def crosses_v(self, x: int, y0: int, y1: int) -> int:
        lo, hi = (y0, y1) if y0 < y1 else (y1, y0)
        return sum(
            1
            for hy, segs in self.reserved_h.items()
            if lo < hy < hi
            for x0, x1 in segs
            if x0 < x < x1
        )

    def crosses_seg(self, p0: tuple[int, int], p1: tuple[int, int]) -> int:
        return self.crosses_h(p0[1], p0[0], p1[0]) if p0[1] == p1[1] else self.crosses_v(p0[0], p0[1], p1[1])

    def free_port_candidates(self, box: dict, side: str, target_box: dict) -> list[int]:
        if side in ("T", "B"):
            lo, hi = box["x"] + 16, box["x"] + box["w"] - 16
            cands = [box["cx"] + k * 14 for k in range(-14, 15) if lo <= box["cx"] + k * 14 <= hi] or [box["cx"]]
            cands = [p for p in cands if self.port_is_free(box["key"], side, p)]
            cands.sort(key=lambda p: abs(p - target_box["cx"]) * 0.4 + abs(p - box["cx"]))
            return cands[:12]
        lo, hi = box["y"] + 12, box["y"] + box["h"] - 12
        cands = [box["cy"] + k * 14 for k in range(-28, 29) if lo <= box["cy"] + k * 14 <= hi] or [box["cy"]]
        cands = [p for p in cands if self.port_is_free(box["key"], side, p)]
        cands.sort(key=lambda p: abs(p - target_box["cy"]) * 0.4 + abs(p - box["cy"]))
        return cands[:14]

    @staticmethod
    def side_preference(box: dict, target: dict) -> dict[str, int]:
        dx = target["cx"] - box["cx"]
        dy = target["cy"] - box["cy"]
        costs: dict[str, int] = {}
        if abs(dx) >= abs(dy):
            primary_h, opp_h = ("R", "L") if dx >= 0 else ("L", "R")
            primary_v, opp_v = ("B", "T") if dy >= 0 else ("T", "B")
            costs[primary_h] = 0
            costs[primary_v] = 55 if abs(dy) > 40 else 130
            costs[opp_v] = 170
            costs[opp_h] = 360
        else:
            primary_v, opp_v = ("B", "T") if dy >= 0 else ("T", "B")
            primary_h, opp_h = ("R", "L") if dx >= 0 else ("L", "R")
            costs[primary_v] = 0
            costs[primary_h] = 55 if abs(dx) > 40 else 130
            costs[opp_h] = 170
            costs[opp_v] = 360
        return costs

    def build_port_stubs(self, box: dict, other: dict, is_start: bool) -> list[dict]:
        prefs = self.side_preference(box, other)
        col, row = box["col"], box["row"]
        entries: list[dict] = []

        for side in ("T", "B", "L", "R"):
            cands = self.free_port_candidates(box, side, other)
            if not cands:
                continue
            scost = prefs[side]

            if side in ("T", "B"):
                y_border = box["y"] - 1 if side == "T" else box["y"] + box["h"] + 1
                lane_ys = self.street_h[row if side == "T" else row + 1]
                corner_xs = [(self.aisle_v[col][-1], -1), (self.aisle_v[col + 1][0], +1)]

                for px in cands:
                    port_pen = abs(px - box["cx"]) // 6
                    for iy in lane_ys:
                        gy = self.ys_all[iy]
                        p_border, p_turn = (px, y_border), (px, gy)
                        if self.seg_hits_any(*p_border, *p_turn, pad=4, own=(box["key"],)) or self.overlaps_seg(p_border, p_turn):
                            continue
                        c1 = self.crosses_seg(p_border, p_turn)
                        l1 = abs(gy - y_border)
                        for ix_c, xdir in corner_xs:
                            gx = self.xs_all[ix_c]
                            p_corner = (gx, gy)
                            if self.seg_hits_any(*p_turn, *p_corner, pad=4, own=(box["key"],)) or self.overlaps_seg(p_turn, p_corner):
                                continue
                            c2 = self.crosses_seg(p_turn, p_corner)
                            cost = scost + port_pen + l1 + abs(gx - px) + 120 + (c1 + c2) * 260
                            if is_start:
                                entries.append({
                                    "ix": ix_c,
                                    "iy": iy,
                                    "hd": 1 if xdir < 0 else 0,
                                    "pts": [p_border, p_turn, p_corner],
                                    "segs": [(p_border, p_turn), (p_turn, p_corner)],
                                    "cost": cost,
                                })
                            else:
                                entries.append({
                                    "ix": ix_c,
                                    "iy": iy,
                                    "enter_hd": 0 if xdir < 0 else 1,
                                    "pts": [p_corner, p_turn, p_border],
                                    "segs": [(p_corner, p_turn), (p_turn, p_border)],
                                    "cost": cost,
                                })
            else:
                x_border = box["x"] - 1 if side == "L" else box["x"] + box["w"] + 1
                lane_xs = self.aisle_v[col if side == "L" else col + 1]
                corner_ys = [(self.street_h[row][-1], -1), (self.street_h[row + 1][0], +1)]

                for py in cands:
                    port_pen = abs(py - box["cy"]) // 6
                    for ix in lane_xs:
                        gx = self.xs_all[ix]
                        p_border, p_turn = (x_border, py), (gx, py)
                        if self.seg_hits_any(*p_border, *p_turn, pad=4, own=(box["key"],)) or self.overlaps_seg(p_border, p_turn):
                            continue
                        c1 = self.crosses_seg(p_border, p_turn)
                        l1 = abs(gx - x_border)
                        for iy_c, ydir in corner_ys:
                            gy = self.ys_all[iy_c]
                            p_corner = (gx, gy)
                            if self.seg_hits_any(*p_turn, *p_corner, pad=4, own=(box["key"],)) or self.overlaps_seg(p_turn, p_corner):
                                continue
                            c2 = self.crosses_seg(p_turn, p_corner)
                            cost = scost + port_pen + l1 + abs(gy - py) + 120 + (c1 + c2) * 260
                            if is_start:
                                entries.append({
                                    "ix": ix,
                                    "iy": iy_c,
                                    "hd": 3 if ydir < 0 else 2,
                                    "pts": [p_border, p_turn, p_corner],
                                    "segs": [(p_border, p_turn), (p_turn, p_corner)],
                                    "cost": cost,
                                })
                            else:
                                entries.append({
                                    "ix": ix,
                                    "iy": iy_c,
                                    "enter_hd": 2 if ydir < 0 else 3,
                                    "pts": [p_corner, p_turn, p_border],
                                    "segs": [(p_corner, p_turn), (p_turn, p_border)],
                                    "cost": cost,
                                })
        return entries

    def try_direct_neighbor(self, a: dict, b: dict) -> list[tuple[int, int]] | None:
        dx, dy = b["cx"] - a["cx"], b["cy"] - a["cy"]
        if a["row"] == b["row"] and abs(a["col"] - b["col"]) == 1:
            y_lo = max(a["y"] + 12, b["y"] + 12)
            y_hi = min(a["y"] + a["h"] - 12, b["y"] + b["h"] - 12)
            if y_lo <= y_hi:
                side_a, side_b = ("R", "L") if dx > 0 else ("L", "R")
                mid = (y_lo + y_hi) // 2
                cands = [mid + k * 14 for k in range(-20, 21) if y_lo <= mid + k * 14 <= y_hi]
                xa = a["x"] + a["w"] + 1 if dx > 0 else a["x"] - 1
                xb = b["x"] - 1 if dx > 0 else b["x"] + b["w"] + 1
                valid = [
                    (self.crosses_h(py, xa, xb), abs(py - mid), py)
                    for py in cands
                    if self.port_is_free(a["key"], side_a, py)
                    and self.port_is_free(b["key"], side_b, py)
                    and not self.overlaps_h(py, xa, xb)
                    and not self.seg_hits_any(xa, py, xb, py, pad=4, own=(a["key"], b["key"]))
                ]
                if valid:
                    valid.sort()
                    if valid[0][0] <= 2:
                        return [(xa, valid[0][2]), (xb, valid[0][2])]

        if a["col"] == b["col"] and abs(a["row"] - b["row"]) == 1:
            x_lo = max(a["x"] + 16, b["x"] + 16)
            x_hi = min(a["x"] + a["w"] - 16, b["x"] + b["w"] - 16)
            if x_lo <= x_hi:
                side_a, side_b = ("B", "T") if dy > 0 else ("T", "B")
                mid = (x_lo + x_hi) // 2
                cands = [mid + k * 14 for k in range(-12, 13) if x_lo <= mid + k * 14 <= x_hi]
                ya = a["y"] + a["h"] + 1 if dy > 0 else a["y"] - 1
                yb = b["y"] - 1 if dy > 0 else b["y"] + b["h"] + 1
                valid = [
                    (self.crosses_v(px, ya, yb), abs(px - mid), px)
                    for px in cands
                    if self.port_is_free(a["key"], side_a, px)
                    and self.port_is_free(b["key"], side_b, px)
                    and not self.overlaps_v(px, ya, yb)
                    and not self.seg_hits_any(px, ya, px, yb, pad=4, own=(a["key"], b["key"]))
                ]
                if valid:
                    valid.sort()
                    if valid[0][0] <= 2:
                        return [(valid[0][2], ya), (valid[0][2], yb)]
        return None

    def commit_edge(self, fk: str, tk: str, pts: list[tuple[int, int]]) -> None:
        assert len(pts) >= 2
        a, b = self.cls_info[fk], self.cls_info[tk]
        p_start = pts[0]
        if fk == tk:
            self.used_ports[(fk, "B")].append(p_start[0])
            self.used_ports[(fk, "L")].append(pts[-1][1])
        else:
            if p_start[0] == a["x"] - 1:
                self.used_ports[(fk, "L")].append(p_start[1])
            elif p_start[0] == a["x"] + a["w"] + 1:
                self.used_ports[(fk, "R")].append(p_start[1])
            elif p_start[1] == a["y"] - 1:
                self.used_ports[(fk, "T")].append(p_start[0])
            elif p_start[1] == a["y"] + a["h"] + 1:
                self.used_ports[(fk, "B")].append(p_start[0])

            p_end = pts[-1]
            if p_end[0] == b["x"] - 1:
                self.used_ports[(tk, "L")].append(p_end[1])
            elif p_end[0] == b["x"] + b["w"] + 1:
                self.used_ports[(tk, "R")].append(p_end[1])
            elif p_end[1] == b["y"] - 1:
                self.used_ports[(tk, "T")].append(p_end[0])
            elif p_end[1] == b["y"] + b["h"] + 1:
                self.used_ports[(tk, "B")].append(p_end[0])

        for p0, p1 in zip(pts, pts[1:]):
            if p0[1] == p1[1]:
                lo, hi = sorted((p0[0], p1[0]))
                self.reserved_h[p0[1]].append((lo, hi))
            else:
                lo, hi = sorted((p0[1], p1[1]))
                self.reserved_v[p0[0]].append((lo, hi))

    def route_pair(self, fk: str, tk: str) -> list[tuple[int, int]]:
        a, b = self.cls_info[fk], self.cls_info[tk]
        if fk == tk:
            for ox in (32, 46):
                for oy in (28, 42):
                    px = a["x"] + min(42, a["w"] // 3)
                    py = a["y"] + a["h"] - min(a["h"] - 18, 36)
                    loop_pts = [
                        (px, a["y"] + a["h"] + 1),
                        (px, a["y"] + a["h"] + oy),
                        (a["x"] - ox, a["y"] + a["h"] + oy),
                        (a["x"] - ox, py),
                        (a["x"] - 1, py),
                    ]
                    if (
                        self.port_is_free(fk, "B", px)
                        and self.port_is_free(fk, "L", py)
                        and not any(self.overlaps_seg(p0, p1) for p0, p1 in zip(loop_pts, loop_pts[1:]))
                        and not any(self.seg_hits_any(*p0, *p1, pad=0) for p0, p1 in zip(loop_pts, loop_pts[1:]))
                    ):
                        self.commit_edge(fk, tk, loop_pts)
                        return loop_pts
            raise RuntimeError(f"Could not place self-loop on {a['name']}")

        direct = self.try_direct_neighbor(a, b)
        if direct is not None:
            self.commit_edge(fk, tk, direct)
            return direct

        starts = self.build_port_stubs(a, b, is_start=True)
        goals = self.build_port_stubs(b, a, is_start=False)
        assert starts and goals, f"No free ports/stubs between {a['name']} and {b['name']}"

        goals_at: dict[tuple[int, int], list[dict]] = defaultdict(list)
        for g in goals:
            goals_at[(g["ix"], g["iy"])].append(g)

        bx1, by1, bx2, by2 = b["x"], b["y"], b["x"] + b["w"], b["y"] + b["h"]

        def heuristic(ix: int, iy: int) -> int:
            x, y = self.xs_all[ix], self.ys_all[iy]
            return max(0, bx1 - x, x - bx2) + max(0, by1 - y, y - by2)

        ok_h = [
            [self.valid_h[ix][iy] and not self.overlaps_h(self.ys_all[iy], self.xs_all[ix], self.xs_all[ix + 1]) for iy in range(self.ny)]
            for ix in range(self.nx - 1)
        ]
        ok_v = [
            [self.valid_v[ix][iy] and not self.overlaps_v(self.xs_all[ix], self.ys_all[iy], self.ys_all[iy + 1]) for iy in range(self.ny - 1)]
            for ix in range(self.nx)
        ]
        ch_tab: dict[tuple[int, int], int] = {}
        cv_tab: dict[tuple[int, int], int] = {}

        def step_h(ix: int, iy: int) -> int:
            k = (ix, iy)
            if k not in ch_tab:
                ch_tab[k] = self.crosses_h(self.ys_all[iy], self.xs_all[ix], self.xs_all[ix + 1]) * 240
            return (self.xs_all[ix + 1] - self.xs_all[ix]) + ch_tab[k]

        def step_v(ix: int, iy: int) -> int:
            k = (ix, iy)
            if k not in cv_tab:
                cv_tab[k] = self.crosses_v(self.xs_all[ix], self.ys_all[iy], self.ys_all[iy + 1]) * 240
            return (self.ys_all[iy + 1] - self.ys_all[iy]) + cv_tab[k]

        pq: list[tuple[int, int, int, int, int, int]] = []
        best_dist: dict[tuple[int, int, int], int] = {}
        parent: dict[tuple[int, int, int], tuple[int, int, int] | None] = {}

        for s_idx, st in enumerate(starts):
            key = (st["ix"], st["iy"], st["hd"])
            if st["cost"] < best_dist.get(key, 10**12):
                best_dist[key] = st["cost"]
                parent[key] = None
                heapq.heappush(pq, (st["cost"] + heuristic(st["ix"], st["iy"]), st["cost"], st["ix"], st["iy"], st["hd"], s_idx))

        best_full_cost = 10**12
        best_pts: list[tuple[int, int]] | None = None

        while pq:
            f, g, ix, iy, hd, s_idx = heapq.heappop(pq)
            if f >= best_full_cost:
                break
            if g > best_dist.get((ix, iy, hd), 10**12):
                continue

            if (ix, iy) in goals_at:
                s_entry = starts[s_idx]
                for gl in goals_at[(ix, iy)]:
                    eh = gl["enter_hd"]
                    if eh == self.OPP_H[hd]:
                        continue
                    if any(two_segs_overlap(ss, gs) for ss in s_entry["segs"] for gs in gl["segs"]):
                        continue
                    total_cost = g + gl["cost"] + (0 if eh == hd else 120)
                    if total_cost < best_full_cost:
                        chain: list[tuple[int, int]] = []
                        cur: tuple[int, int, int] | None = (ix, iy, hd)
                        while cur is not None:
                            chain.append((self.xs_all[cur[0]], self.ys_all[cur[1]]))
                            cur = parent[cur]
                        chain.reverse()
                        cand_pts = simplify_ortho(s_entry["pts"] + chain[1:-1] + gl["pts"])
                        segs_self = list(zip(cand_pts, cand_pts[1:]))
                        if not any(
                            two_segs_overlap(segs_self[i], segs_self[j])
                            for i in range(len(segs_self))
                            for j in range(i + 2, len(segs_self))
                        ):
                            best_full_cost = total_cost
                            best_pts = cand_pts

            opp = self.OPP_H[hd]
            moves = []
            if opp != 0 and ix + 1 < self.nx and ok_h[ix][iy]:
                moves.append((ix + 1, iy, 0, step_h(ix, iy)))
            if opp != 1 and ix - 1 >= 0 and ok_h[ix - 1][iy]:
                moves.append((ix - 1, iy, 1, step_h(ix - 1, iy)))
            if opp != 2 and iy + 1 < self.ny and ok_v[ix][iy]:
                moves.append((ix, iy + 1, 2, step_v(ix, iy)))
            if opp != 3 and iy - 1 >= 0 and ok_v[ix][iy - 1]:
                moves.append((ix, iy - 1, 3, step_v(ix, iy - 1)))

            for nix, niy, nd, sc in moves:
                ng = g + sc + (0 if nd == hd else 120)
                nst = (nix, niy, nd)
                if ng < best_dist.get(nst, 10**12):
                    best_dist[nst] = ng
                    parent[nst] = (ix, iy, hd)
                    heapq.heappush(pq, (ng + heuristic(nix, niy), ng, nix, niy, nd, s_idx))

        assert best_pts is not None, f"No zero-overlap orthogonal route between {a['name']} and {b['name']}"
        self.commit_edge(fk, tk, best_pts)
        return best_pts


def render_class_svg_preview(
    out_html: Path,
    total_w: int,
    total_h: int,
    cls_info: dict[str, dict],
    preview_edges: list[tuple[str, list[tuple[int, int]]]],
) -> None:
    """Write standalone HTML+SVG preview for headless Chrome screenshot inspection."""
    svg_parts = [
        f'<svg viewBox="0 0 {total_w} {total_h}" width="{total_w}" height="{total_h}" xmlns="http://www.w3.org/2000/svg" style="background:#fff;font-family:Dialog,Segoe UI,Arial,sans-serif;">'
    ]
    for agg, pts in preview_edges:
        pstr = " ".join(f"{x},{y}" for x, y in pts)
        svg_parts.append(f'<polyline points="{pstr}" fill="none" stroke="#000" stroke-width="1.2"/>')
        x0, y0 = pts[0]
        x1, y1 = pts[1]
        dx = 1 if x1 > x0 else (-1 if x1 < x0 else 0)
        dy = 1 if y1 > y0 else (-1 if y1 < y0 else 0)
        px, py = -dy, dx
        d_pts = f"{x0},{y0} {x0+dx*6+px*4},{y0+dy*6+py*4} {x0+dx*12},{y0+dy*12} {x0+dx*6-px*4},{y0+dy*6-py*4}"
        fill_c = "#000" if agg == "Composited" else "#fff"
        svg_parts.append(f'<polygon points="{d_pts}" fill="{fill_c}" stroke="#000" stroke-width="1.1"/>')
    for info in cls_info.values():
        x, y, w, h = info["x"], info["y"], info["w"], info["h"]
        svg_parts.append(f'<rect x="{x}" y="{y}" width="{w}" height="{h}" fill="rgb(122,207,245)" stroke="#000" stroke-width="1.2"/>')
        svg_parts.append(f'<line x1="{x}" y1="{y+18}" x2="{x+w}" y2="{y+18}" stroke="#000" stroke-width="1"/>')
        svg_parts.append(f'<text x="{x+w/2}" y="{y+12}" font-size="11" font-weight="700" text-anchor="middle">{escape(info["name"])}</text>')
        for i, (aname, atype, is_arr) in enumerate(info["attrs"]):
            t = f"- {aname} : {atype}{'[]' if is_arr else ''}"
            svg_parts.append(f'<text x="{x+6}" y="{y+30+i*15}" font-size="10.5">{escape(t)}</text>')
    svg_parts.append("</svg>")
    out_html.write_text(
        f"<!DOCTYPE html><html><body style='margin:0'>{''.join(svg_parts)}</body></html>",
        encoding="utf-8",
    )


def audit_vp_xml(xml_path: Path) -> dict[str, int | float]:
    """Validate IDs, ID references, orthogonality, box clearance, overlaps, crossings, and port gaps."""
    root = ET.parse(xml_path).getroot()
    ids = [e.attrib["Id"] for e in root.iter() if "Id" in e.attrib]
    assert len(ids) == len(set(ids)), "Duplicate IDs found!"
    id_set = set(ids)
    ref_attrs = (
        "Idref",
        "MetaModelElement",
        "Model",
        "From",
        "To",
        "EndModelElement",
        "EndRelationshipFromMetaModelElement",
        "EndRelationshipToMetaModelElement",
        "TagDefinition",
        "TagDefinitionStereotype",
        "ForeignKey",
        "RefColumn",
    )
    bad_refs = [
        (e.tag, a, e.attrib[a])
        for e in root.iter()
        for a in ref_attrs
        if a in e.attrib and e.attrib[a] not in id_set
    ]
    assert not bad_refs, f"Broken ID references: {bad_refs[:10]}"

    # Extract shapes across Diagrams (Class, Actor, UseCase, System)
    shapes: dict[str, dict] = {}
    for diag in root.findall("./Diagrams/*"):
        for sh in diag.findall("./Shapes//*"):
            if all(k in sh.attrib for k in ("Id", "X", "Y", "Width", "Height")) and sh.tag != "System":
                shapes[sh.attrib["Id"]] = {
                    "x": int(float(sh.attrib["X"])),
                    "y": int(float(sh.attrib["Y"])),
                    "w": int(float(sh.attrib["Width"])),
                    "h": int(float(sh.attrib["Height"])),
                    "name": sh.attrib.get("Name", sh.tag),
                }

    h_segs: dict[int, list[tuple[int, int, int]]] = defaultdict(list)
    v_segs: dict[int, list[tuple[int, int, int]]] = defaultdict(list)
    port_groups: dict[tuple[str, str], list[int]] = defaultdict(list)
    non_ortho = 0
    box_hits = 0
    u_turns = 0
    bends: list[int] = []

    conns = root.findall("./Diagrams/*/Connectors/*")
    for eid, c in enumerate(conns):
        pts = [(int(float(p.attrib["X"])), int(float(p.attrib["Y"]))) for p in c.findall("./Points/Point")]
        if len(pts) < 2:
            continue
        bends.append(len(pts) - 2)
        for p0, p1 in zip(pts, pts[1:]):
            if p0[0] != p1[0] and p0[1] != p1[1]:
                non_ortho += 1
            elif p0[1] == p1[1]:
                lo, hi = sorted((p0[0], p1[0]))
                h_segs[p0[1]].append((lo, hi, eid))
            else:
                lo, hi = sorted((p0[1], p1[1]))
                v_segs[p0[0]].append((lo, hi, eid))
            for sh in shapes.values():
                if seg_hits_box(p0[0], p0[1], p1[0], p1[1], sh, pad=0):
                    box_hits += 1
        for i in range(len(pts) - 2):
            dx1, dy1 = pts[i + 1][0] - pts[i][0], pts[i + 1][1] - pts[i][1]
            dx2, dy2 = pts[i + 2][0] - pts[i + 1][0], pts[i + 2][1] - pts[i + 1][1]
            if dx1 * dx2 + dy1 * dy2 < 0:
                u_turns += 1
        for end_attr, pt in (("From", pts[0]), ("To", pts[-1])):
            sid = c.attrib.get(end_attr, "")
            if sid in shapes:
                sh = shapes[sid]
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
        "shapes": len(shapes),
        "connectors": len(conns),
        "unique_ids": len(ids),
        "non_ortho": non_ortho,
        "box_hits": box_hits,
        "u_turns": u_turns,
        "col_overlaps": col_overlaps,
        "crossings": crossings,
        "min_port_gap": min_port_gap,
        "max_bends": max(bends, default=0),
        "avg_bends": round(sum(bends) / len(bends), 2) if bends else 0.0,
    }


def main() -> None:
    parser = argparse.ArgumentParser(description="Audit Visual Paradigm XML diagram geometry and IDs.")
    parser.add_argument("--audit-xml", required=True, help="Path to Visual Paradigm project.xml file")
    args = parser.parse_args()
    metrics = audit_vp_xml(Path(args.audit_xml))
    print(metrics)
    assert metrics["non_ortho"] == 0, f"Non-orthogonal segments: {metrics['non_ortho']}"
    assert metrics["box_hits"] == 0, f"Segments intersecting shapes: {metrics['box_hits']}"
    assert metrics["u_turns"] == 0, f"U-turn segments: {metrics['u_turns']}"
    assert metrics["col_overlaps"] == 0, f"Collinear overlaps: {metrics['col_overlaps']}"


if __name__ == "__main__":
    main()
