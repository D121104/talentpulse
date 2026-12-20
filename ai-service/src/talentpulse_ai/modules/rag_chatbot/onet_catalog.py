from __future__ import annotations

import csv
import json
import re
import sqlite3
import sys
import unicodedata
from collections import defaultdict
from collections.abc import Iterator
from contextlib import closing
from io import TextIOWrapper
from pathlib import Path
from typing import Literal
from zipfile import ZipFile

CATALOG_PATH = Path(__file__).with_name("onet_catalog_v31.sqlite3")
MAX_SKILLS = 10
MatchBasis = Literal["exact_title", "occupation_code", "project_alias", "onet_alias"]
ALIASES = {
    "ke toan": ("13-2011.00",),
    "dieu duong": ("29-1141.00",),
    "tho dien": ("47-2111.00",),
    "giao vien tieu hoc": ("25-2021.00",),
    "nha khoa hoc du lieu": ("15-2051.00",),
    "lap trinh vien": ("15-1252.00",),
    "ai engineer": ("15-1221.00", "15-1252.00", "15-2051.00"),
    "ky su ai": ("15-1221.00", "15-1252.00", "15-2051.00"),
}


def normalize_query(value: str) -> str:
    folded = unicodedata.normalize("NFKD", value.casefold().replace("\u0111", "d"))
    plain = "".join(char for char in folded if not unicodedata.combining(char))
    return " ".join(re.findall(r"[^\W_]+", plain))


def lookup(
    path: Path, query: str
) -> tuple[MatchBasis | None, list[tuple[str, str]], tuple[str, str] | None]:
    """Return at most three title matches; load skills only for a unique occupation."""
    with closing(sqlite3.connect(f"{path.resolve().as_uri()}?mode=ro", uri=True)) as db:
        codes: tuple[str, ...] = ()
        basis: MatchBasis | None = None
        if db.execute("SELECT 1 FROM occupations WHERE code = ?", (query.strip(),)).fetchone():
            codes, basis = (query.strip(),), "occupation_code"
        else:
            name = normalize_query(query)
            exact = db.execute(
                "SELECT code FROM names WHERE name = ? AND priority = 0 ORDER BY code LIMIT 3",
                (name,),
            ).fetchall()
            if exact:
                codes, basis = tuple(row[0] for row in exact), "exact_title"
            elif name in ALIASES:
                codes, basis = ALIASES[name], "project_alias"
            else:
                alternate = db.execute(
                    "SELECT code FROM names WHERE name = ? AND priority = 1 ORDER BY code LIMIT 3",
                    (name,),
                ).fetchall()
                codes, basis = tuple(row[0] for row in alternate), "onet_alias"
        matches: list[tuple[str, str]] = []
        for code in codes:
            row = db.execute("SELECT title FROM occupations WHERE code = ?", (code,)).fetchone()
            if row is not None:
                matches.append((code, row[0]))
        if len(matches) == 1:
            details = db.execute(
                "SELECT description, skills FROM occupations WHERE code = ?", (matches[0][0],)
            ).fetchone()
            assert details is not None
            return basis, matches, (details[0], details[1])
        return None, matches, None


def _rows(archive: ZipFile, name: str) -> Iterator[dict[str, str]]:
    with TextIOWrapper(archive.open(f"db_31_0_text/{name}.txt"), encoding="utf-8-sig") as source:
        yield from csv.DictReader(source, delimiter="\t")


def build_catalog(archive_path: Path, output: Path) -> None:
    with ZipFile(archive_path) as archive:
        occupations = {
            row["O*NET-SOC Code"]: (row["Title"], row["Description"])
            for row in _rows(archive, "Occupation Data")
        }
        descriptions = {
            row["Element ID"]: row["Description"]
            for row in _rows(archive, "Content Model Reference")
        }
        names = {
            (normalize_query(name), code, 1)
            for table, columns in (
                ("Job Titles", ("Job Title", "Short Title")),
                ("Sample of Reported Titles", ("Reported Job Title",)),
            )
            for row in _rows(archive, table)
            if (code := row["O*NET-SOC Code"]) in occupations
            for column in columns
            if (name := row[column].strip())
        }
        names.update((normalize_query(title), code, 0) for code, (title, _) in occupations.items())
        skills: dict[str, dict[str, dict[str, str | float | None]]] = defaultdict(dict)
        for table, domain in (
            ("Essential Skills", "essential"),
            ("Transferable Skills", "transferable"),
        ):
            for row in _rows(archive, table):
                code, element = row["O*NET-SOC Code"], row["Element ID"]
                if code not in occupations or row["Scale ID"] not in {"IM", "LV"}:
                    continue
                item = skills[code].setdefault(
                    element,
                    {
                        "element_id": element,
                        "element_name": row["Element Name"],
                        "domain": domain,
                        "description": descriptions[element],
                        "importance": None,
                        "importance_suppression": None,
                        "level": None,
                        "level_suppression": None,
                        "level_not_relevant": None,
                    },
                )
                field = "importance" if row["Scale ID"] == "IM" else "level"
                suppressed, irrelevant = row["Recommend Suppress"], row["Not Relevant"]
                item[f"{field}_suppression"] = suppressed or None
                if field == "level":
                    item["level_not_relevant"] = irrelevant or None
                if suppressed != "Y" and irrelevant != "Y" and row["Data Value"]:
                    item[field] = float(row["Data Value"])

    with closing(sqlite3.connect(output)) as connection, connection:
        connection.executescript("""
            CREATE TABLE occupations (
                code TEXT PRIMARY KEY, title TEXT, description TEXT, skills TEXT
            );
            CREATE TABLE names (
                name TEXT, priority INT, code TEXT, PRIMARY KEY (name, priority, code)
            ) WITHOUT ROWID;
        """)
        connection.executemany(
            "INSERT INTO occupations VALUES (?, ?, ?, ?)",
            (
                (code, title, description, json.dumps(list(skills[code].values())))
                for code, (title, description) in occupations.items()
            ),
        )
        connection.executemany(
            "INSERT INTO names (name, code, priority) VALUES (?, ?, ?)", sorted(names)
        )


if __name__ == "__main__":
    build_catalog(Path(sys.argv[1]), Path(sys.argv[2]))
