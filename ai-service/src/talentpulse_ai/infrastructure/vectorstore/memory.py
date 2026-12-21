from __future__ import annotations

from collections.abc import Mapping, Sequence
from uuid import UUID

from talentpulse_ai.modules.rag_chatbot.retrieval.locations import (
    LOCATION_KEYS_FIELD,
    location_keys,
)
from talentpulse_ai.modules.rag_chatbot.schemas import RetrievedChunk


def _matches_location(payload: Mapping[str, object], condition: object) -> bool:
    """Evaluate location clauses only; this adapter is a ranked-fixture test double."""
    if not isinstance(condition, dict):
        return True
    for group in ("must", "should"):
        clauses = condition.get(group)
        if isinstance(clauses, list) and clauses:
            matches = [_matches_location(payload, clause) for clause in clauses]
            if not (all(matches) if group == "must" else any(matches)):
                return False
    key = condition.get("key")
    if key not in {"location", LOCATION_KEYS_FIELD}:
        return True
    match = condition.get("match")
    if not isinstance(match, dict):
        return False
    expected = match.get("value")
    actual = payload.get(str(key))
    return expected in actual if isinstance(actual, list) else actual == expected


class InMemoryVectorRetriever:
    def __init__(self, chunks: list[RetrievedChunk] | None = None, dimensions: int = 32) -> None:
        self.chunks = chunks or []
        self.dimensions = dimensions
        self.provider_name = "memory"
        self.model_name = "memory-v1"
        self.points: dict[str, tuple[list[float], dict[str, object]]] = {}
        self.last_filter: dict[str, object] | None = None
        self.last_limit: int | None = None

    def search(
        self, vector: list[float], query_filter: dict[str, object], limit: int
    ) -> list[RetrievedChunk]:
        del vector
        self.last_filter = query_filter
        self.last_limit = limit
        candidates: list[tuple[RetrievedChunk, Mapping[str, object]]] = [
            (
                chunk,
                {
                    **chunk.metadata,
                    LOCATION_KEYS_FIELD: location_keys(chunk.metadata.get("location")),
                },
            )
            for chunk in self.chunks
        ]
        for _, payload in self.points.values():
            metadata = {
                key: ",".join(value) if isinstance(value, list) else str(value)
                for key, value in payload.items()
                if value is not None
            }
            candidates.append(
                (RetrievedChunk(UUID(str(payload["job_id"])), 1.0, metadata), payload)
            )
        matches = []
        for chunk, candidate_payload in candidates:
            if _matches_location(candidate_payload, query_filter):
                matches.append(chunk)
        return matches[:limit]

    def upsert_point(
        self, point_id: str, vector: Sequence[float], payload: Mapping[str, object]
    ) -> None:
        if len(vector) != self.dimensions:
            raise ValueError("vector dimensions do not match configuration")
        self.points[point_id] = (list(vector), dict(payload))

    def delete_point(self, point_id: str) -> None:
        self.points.pop(point_id, None)
