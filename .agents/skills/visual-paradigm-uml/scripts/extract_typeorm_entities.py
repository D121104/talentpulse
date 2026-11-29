"""Extract verified TypeORM @Entity columns and optionally audit dead/unused columns across the repo."""

from __future__ import annotations

import argparse
import os
import re
from pathlib import Path

COL_DECS = (
    "@PrimaryGeneratedColumn",
    "@PrimaryColumn",
    "@Column",
    "@CreateDateColumn",
    "@UpdateDateColumn",
    "@DeleteDateColumn",
    "@VersionColumn",
)
SKIP_DIRS = {"node_modules", ".venv", "dist", "build", ".next", "__pycache__", ".git", "coverage"}


def extract_entity_columns(entity_path: Path) -> tuple[str, str, list[tuple[str, str, str, str]]]:
    """Parse exact @Entity columns using balanced-brace TypeScript body scanning."""
    txt = entity_path.read_text(encoding="utf-8", errors="ignore")
    m_ent = re.search(r"@Entity\(['\"]([^'\"]+)['\"]\)", txt)
    table_name = m_ent.group(1) if m_ent else "?"
    idx = txt.find("@Entity(")
    sub_clean = re.sub(r"//.*", "", txt[idx:])
    m_cls = re.search(r"export class (\w+)", sub_clean)
    assert m_cls is not None, f"Could not find class declaration in {entity_path}"
    cname = m_cls.group(1)

    class_start = sub_clean.find("{", m_cls.end()) + 1
    depth, i = 1, class_start
    while i < len(sub_clean) and depth > 0:
        if sub_clean[i] == "{":
            depth += 1
        elif sub_clean[i] == "}":
            depth -= 1
        i += 1
    body = sub_clean[class_start : i - 1]

    cols: list[tuple[str, str, str, str]] = []
    pos, n = 0, len(body)
    cur_col_dec: tuple[str, str] | None = None

    while pos < n:
        ch = body[pos]
        if ch in " \t\r\n":
            pos += 1
            continue
        if ch == "@":
            m = re.match(r"@(\w+)", body[pos:])
            assert m is not None
            dname = "@" + m.group(1)
            pos += len(dname)
            while pos < n and body[pos] in " \t\r\n":
                pos += 1
            arg = ""
            if pos < n and body[pos] == "(":
                pbal = 1
                start_a = pos + 1
                pos += 1
                in_str = None
                while pos < n and pbal > 0:
                    c = body[pos]
                    if in_str:
                        if c == "\\":
                            pos += 2
                            continue
                        if c == in_str:
                            in_str = None
                    else:
                        if c in ("'", '"', "`"):
                            in_str = c
                        elif c == "(":
                            pbal += 1
                        elif c == ")":
                            pbal -= 1
                    pos += 1
                arg = " ".join(body[start_a : pos - 1].split())
            if dname in COL_DECS:
                cur_col_dec = (dname, arg)
            continue

        m_id = re.match(r"([a-zA-Z_]\w*)", body[pos:])
        if m_id:
            ident = m_id.group(1)
            j = pos + len(ident)
            while j < n and body[j] in " \t\r\n":
                j += 1
            if j < n and body[j] == "(":
                pbal = 1
                j += 1
                while j < n and pbal > 0:
                    if body[j] == "(":
                        pbal += 1
                    elif body[j] == ")":
                        pbal -= 1
                    j += 1
                while j < n and body[j] in " \t\r\n":
                    j += 1
                if j < n and body[j] == "{":
                    bbal = 1
                    j += 1
                    while j < n and bbal > 0:
                        if body[j] == "{":
                            bbal += 1
                        elif body[j] == "}":
                            bbal -= 1
                        j += 1
                cur_col_dec = None
                pos = j
                continue

            pbal = bbal = 0
            in_str = None
            k = pos
            while k < n:
                c = body[k]
                if in_str:
                    if c == "\\":
                        k += 2
                        continue
                    if c == in_str:
                        in_str = None
                else:
                    if c in ("'", '"', "`"):
                        in_str = c
                    elif c == "(":
                        pbal += 1
                    elif c == ")":
                        pbal -= 1
                    elif c == "{":
                        bbal += 1
                    elif c == "}":
                        bbal -= 1
                    elif c == ";" and pbal == 0 and bbal == 0:
                        k += 1
                        break
                k += 1
            prop_stmt = " ".join(body[pos:k].split())
            if cur_col_dec:
                pm = re.match(r"([a-zA-Z_]\w*)\s*[?!]?\s*:\s*(.+?);?$", prop_stmt)
                if pm:
                    cols.append((pm.group(1), pm.group(2), cur_col_dec[0], cur_col_dec[1]))
            cur_col_dec = None
            pos = k
            continue
        pos += 1

    raw_cnt = sum(len(re.findall(re.escape(d) + r"\s*\(", body)) for d in COL_DECS)
    assert len(cols) == raw_cnt, f"Column mismatch in {cname}: parsed {len(cols)} vs raw {raw_cnt}"
    return cname, table_name, cols


def to_snake(name: str) -> str:
    return re.sub(r"(?<!^)(?=[A-Z])", "_", name).lower()


def collect_tokens(folder: Path, exts: set[str]) -> list[tuple[Path, set[str]]]:
    items: list[tuple[Path, set[str]]] = []
    if not folder.exists():
        return items
    rx = re.compile(r"\b[a-zA-Z_]\w*\b")
    for dp, dns, fns in os.walk(folder):
        dns[:] = [d for d in dns if d not in SKIP_DIRS]
        for fn in sorted(fns):
            p = Path(dp) / fn
            if p.suffix not in exts or ".spec." in fn or ".test." in fn or "\\migrations\\" in str(p) or "\\entities\\" in str(p):
                continue
            items.append((p, set(rx.findall(p.read_text(encoding="utf-8", errors="ignore")))))
    return items


def main() -> None:
    parser = argparse.ArgumentParser(description="Extract TypeORM entities and optionally audit column usage.")
    parser.add_argument("--root", default=".", help="Repository root path")
    parser.add_argument("--audit-usage", action="store_true", help="Flag columns unreferenced in owning module or across codebase")
    args = parser.parse_args()

    root = Path(args.root).resolve()
    be_src = root / "backend" / "src"
    entity_files = [
        Path(dp) / fn
        for dp, dns, fns in os.walk(be_src)
        for _ in [dns.__setitem__(slice(None), [d for d in dns if d not in SKIP_DIRS])]
        for fn in sorted(fns)
        if fn.endswith(".ts") and "@Entity(" in (Path(dp) / fn).read_text(encoding="utf-8", errors="ignore")
    ]

    parsed = [(p, *extract_entity_columns(p)) for p in sorted(entity_files)]
    total_cols = sum(len(cols) for _, _, _, cols in parsed)
    print(f"Verified {len(parsed)} TypeORM entities, {total_cols} total columns.")
    for _, cname, table, cols in parsed:
        print(f"  {cname} ({table}): {len(cols)} cols")

    if args.audit_usage:
        be_tokens = collect_tokens(be_src, {".ts"})
        fe_tokens = collect_tokens(root / "frontend" / "src", {".ts", ".tsx"})
        ai_tokens = collect_tokens(root / "ai-service" / "src", {".py"})
        print("\n=== Low-usage / module-unused columns ===")
        for ep, cname, _, cols in parsed:
            mod_dir = ep.parent.parent
            for col, _, _, _ in cols:
                if col in ("_id", "createdAt", "updatedAt"):
                    continue
                pats = {col, to_snake(col)}
                be_all = [p for p, toks in be_tokens if pats & toks]
                be_mod = [p for p in be_all if mod_dir in p.parents]
                fe_all = [p for p, toks in fe_tokens if pats & toks]
                ai_all = [p for p, toks in ai_tokens if pats & toks]
                if not be_mod or (len(be_all) <= 1 and not ai_all):
                    print(f"  {cname}.{col}: BE_mod={len(be_mod)} BE_all={len(be_all)} FE={len(fe_all)} AI={len(ai_all)}")


if __name__ == "__main__":
    main()
