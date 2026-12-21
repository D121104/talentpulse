from __future__ import annotations

from contextlib import closing
from uuid import uuid4

import pytest
from qdrant_client import QdrantClient
from qdrant_client.models import Distance, VectorParams
from tests.indexing_fixtures import FakeEmbedding, make_delete, make_job, make_upsert

from talentpulse_ai.infrastructure.vectorstore.memory import InMemoryVectorRetriever
from talentpulse_ai.infrastructure.vectorstore.qdrant import QdrantVectorRetriever
from talentpulse_ai.modules.rag_chatbot.ingestion.indexer import (
    JobIndexingService,
    stable_job_point_id,
)
from talentpulse_ai.modules.rag_chatbot.retrieval.filters import translate_filters
from talentpulse_ai.modules.rag_chatbot.schemas import (
    ExplicitFilters,
    RetrievedChunk,
    StructuredFilterState,
)


@pytest.fixture(params=["memory", "qdrant"])
def store(request):
    if request.param == "memory":
        yield InMemoryVectorRetriever(dimensions=4)
    else:
        client = QdrantClient(":memory:")
        client.create_collection(
            "jobs", vectors_config=VectorParams(size=4, distance=Distance.COSINE)
        )
        yield QdrantVectorRetriever(client, "jobs", dimensions=4)
        client.close()


def index_job(store, location: str | None):
    job = make_job().model_copy(update={"location": location})
    JobIndexingService(FakeEmbedding(), store).upsert(make_upsert(job=job))
    return job


def search(store, location=None, *, locations=()):
    filters = translate_filters(
        StructuredFilterState(location=location),
        ExplicitFilters(locations=list(locations)),
        now_ms=1_735_689_600_000,
    )
    return {chunk.job_id for chunk in store.search([0.1, 0.2, 0.3, 0.4], filters, 20)}


@pytest.mark.parametrize("city", ["Hà Nội", "ha noi", "Hanoi", "  HÀ  NỘI  "])
def test_tc_js_15_city_matches_canonical_address_without_substring_false_positives(store, city):
    prefix = index_job(store, "Hà Nội: Số 1 Trần Hữu Dực, Mỹ Đình 2")
    suffix = index_job(store, "Số 1 Trần Hữu Dực, Nam Từ Liêm, TP. Hà Nội, Việt Nam")
    index_job(store, "123 đường Hà Nội, Quận 1, Hồ Chí Minh")
    index_job(store, "Hà Nội mở rộng")
    index_job(store, None)
    assert search(store, city) == {prefix.job_id, suffix.job_id}


def test_explicit_locations_are_or_but_state_and_full_address_remain_hard_constraints(store):
    address = "Hà Nội: Số 1 Trần Hữu Dực, Mỹ Đình 2"
    hanoi = index_job(store, address)
    hcm = index_job(store, "Số 2 Lê Lợi, Quận 1, TP. Hồ Chí Minh")
    index_job(store, "Hà Nội: Số 3 Trần Hữu Dực")
    assert search(store, address) == {hanoi.job_id}
    assert search(store, "ha noi: số 1 trần hữu dự c") == set()
    assert search(store, locations=[address, "HCMC"]) == {hanoi.job_id, hcm.job_id}
    assert search(store, "Hanoi", locations=["HCMC"]) == set()


def test_location_update_replaces_keys_and_delete_removes_point(store):
    job = index_job(store, "Hà Nội: Số 1 Trần Hữu Dực")
    service = JobIndexingService(FakeEmbedding(), store)
    changed = job.model_copy(update={"location": "Số 2 Lê Lợi, Hồ Chí Minh"})
    service.upsert(make_upsert(job=changed, key="updated-location"))
    assert search(store, "Hanoi") == set()
    assert search(store, "HCMC") == {job.job_id}
    service.delete(make_delete(job.job_id))
    assert search(store, "HCMC") == set()


def test_old_payload_is_exact_only_until_reindexed(store):
    job_id = uuid4()
    payload = {
        "job_id": str(job_id),
        "location": "Hà Nội: Số 1 Trần Hữu Dực",
        "is_active": True,
        "is_deleted": False,
        "company_is_active": True,
        "company_is_deleted": False,
        "start_date_epoch_ms": 0,
        "end_date_epoch_ms": 9_007_199_254_740_991,
    }
    store.upsert_point(str(uuid4()), [0.1, 0.2, 0.3, 0.4], payload)
    assert search(store, "Hanoi") == set()
    assert search(store, payload["location"]) == {job_id}


def test_memory_fixture_chunks_filter_location_before_limit():
    chunks = [
        RetrievedChunk(uuid4(), 0.9, {"location": "Hồ Chí Minh: Số 1 Lê Lợi"}),
        RetrievedChunk(uuid4(), 0.8, {"location": "Hà Nội: Số 1 Trần Hữu Dực"}),
    ]
    store = InMemoryVectorRetriever(chunks)
    filters = translate_filters(StructuredFilterState(location="Hanoi"), ExplicitFilters())
    assert [item.job_id for item in store.search([], filters, 1)] == [chunks[1].job_id]


@pytest.mark.parametrize(
    "location",
    [
        "Hà Nội Plaza, Quận 1, Hồ Chí Minh",
        "Số 1 Hà Nội, Quận 1, Hồ Chí Minh",
        "Số 1 đường Hanoi, Đà Nẵng",
        "Hà Nội: Văn phòng trên đường Hồ Chí Minh",
        "Hà Nội mở rộng: Số 1 Lê Lợi",
    ],
)
def test_city_components_do_not_match_partial_names_or_street_mentions(store, location):
    indexed = index_job(store, location)
    expected = {indexed.job_id} if location.startswith("Hà Nội:") else set()
    assert search(store, "Hanoi") == expected


def test_unknown_location_keeps_normalized_full_exact_match_not_inferred_city(store):
    address = "Số 1 Lê Lợi, Bắc Ninh"
    indexed = index_job(store, address)
    assert search(store, "Bắc Ninh") == set()
    assert search(store, "  SỐ 1 LÊ LỢI , BẮC NINH ") == {indexed.job_id}


def test_canonical_reindex_upgrades_same_stable_point_and_remains_idempotent(store):
    job = make_job().model_copy(update={"location": "Hà Nội: Số 1 Trần Hữu Dực"})
    request = make_upsert(job=job)
    point_id = str(stable_job_point_id(job.job_id, request.representation_version))
    store.upsert_point(
        point_id,
        [0.1, 0.2, 0.3, 0.4],
        {
            "job_id": str(job.job_id),
            "location": job.location,
            "is_active": True,
            "is_deleted": False,
            "company_is_active": True,
            "company_is_deleted": False,
            "start_date_epoch_ms": 0,
            "end_date_epoch_ms": 9_007_199_254_740_991,
        },
    )
    assert search(store, "Hanoi") == set()
    service = JobIndexingService(FakeEmbedding(), store)
    service.upsert(request)
    service.upsert(request)
    assert search(store, "Hanoi") == {job.job_id}


def test_qdrant_city_filter_preserves_salary_skills_lifecycle_and_version_constraints():
    with closing(QdrantClient(":memory:")) as client:
        client.create_collection(
            "jobs", vectors_config=VectorParams(size=4, distance=Distance.COSINE)
        )
        store = QdrantVectorRetriever(client, "jobs", dimensions=4, index_version="demo-v1")
        service = JobIndexingService(FakeEmbedding(), store)
        jobs = []
        for changes in [
            {},
            {"salary": 5_000_000},
            {"skills": ["Go"]},
            {"company_is_active": False},
        ]:
            job = make_job().model_copy(
                update={
                    "location": "Hà Nội: Số 1 Trần Hữu Dực",
                    "salary": 20_000_000,
                    "skills": ["Java"],
                    **changes,
                }
            )
            service.upsert(make_upsert(job=job, key=str(job.job_id)))
            jobs.append(job)
        filters = translate_filters(
            StructuredFilterState(location="Hà Nội", skills=["Java"]),
            ExplicitFilters(
                salary_gte=10_000_000,
                salary_lte=50_000_000,
                company_ids=[job.company_id for job in jobs],
            ),
            now_ms=1_735_689_600_000,
        )
        assert {chunk.job_id for chunk in store.search([0.1, 0.2, 0.3, 0.4], filters, 20)} == {
            jobs[0].job_id
        }
