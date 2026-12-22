from __future__ import annotations

import asyncio
import logging
from collections.abc import AsyncIterator
from contextlib import asynccontextmanager
from typing import Any, cast
from urllib.parse import urlparse

from fastapi import FastAPI, Request
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse

from talentpulse_ai.agent_foundation.approval import ApprovalManager
from talentpulse_ai.agent_foundation.model import AgentModelAdapter
from talentpulse_ai.core.config import Settings, get_settings
from talentpulse_ai.core.exceptions import ServiceError
from talentpulse_ai.dependencies import (
    _build_capability_selector,
    _build_services,
    _local_environment,
)
from talentpulse_ai.infrastructure.agent_checkpointer import AgentCheckpointer
from talentpulse_ai.infrastructure.llm.bedrock import BedrockNovaGenerationAdapter
from talentpulse_ai.infrastructure.provider_factory import (
    create_bedrock_client_with_timeout,
    validate_ec2_qdrant_url,
)
from talentpulse_ai.modules.agent_foundation.router import router as agent_foundation_router
from talentpulse_ai.modules.cv_analysis.analysis import MatchAnalysisService
from talentpulse_ai.modules.cv_analysis.cv_facts import CVFactExtractor
from talentpulse_ai.modules.cv_analysis.evidence import EvidenceService
from talentpulse_ai.modules.cv_analysis.matching import EmbeddingSemanticScorer, MatchService
from talentpulse_ai.modules.cv_analysis.router import router
from talentpulse_ai.modules.cv_generator.agent import CvGenerationAgent
from talentpulse_ai.modules.cv_generator.router import router as cv_generation_router
from talentpulse_ai.modules.job_indexing.router import router as indexing_router
from talentpulse_ai.modules.job_indexing.schemas import DocumentEmbeddingProvider, JobVectorWriter
from talentpulse_ai.modules.rag_chatbot.agent import CareerChatAgent
from talentpulse_ai.modules.rag_chatbot.ingestion.indexer import JobIndexingService
from talentpulse_ai.modules.rag_chatbot.intent import IntentService
from talentpulse_ai.modules.rag_chatbot.router import router as rag_router
from talentpulse_ai.modules.rag_chatbot.schemas import (
    EmbeddingProvider,
    GenerationProvider,
    VectorRetriever,
)

_LOGGER = logging.getLogger(__name__)


async def _cleanup_expired_approvals(manager: ApprovalManager) -> None:
    while True:
        await asyncio.sleep(300)
        try:
            await asyncio.to_thread(manager.cleanup_expired)
        except Exception as exc:
            _LOGGER.error(
                "approval checkpoint cleanup failed error_type=%s",
                type(exc).__name__,
            )


def _validate_non_local_auth(settings: Settings) -> None:
    if _local_environment(settings):
        return
    asymmetric_algorithms = {
        "RS256",
        "RS384",
        "RS512",
        "PS256",
        "PS384",
        "PS512",
        "ES256",
        "ES384",
        "ES512",
    }
    if (
        not settings.auth_required
        or not settings.jwt_public_key
        or settings.jwt_secret
        or not settings.jwt_issuer
        or not settings.jwt_audience
        or not settings.jwt_subject
        or not settings.jwt_algorithms
        or any(algorithm not in asymmetric_algorithms for algorithm in settings.jwt_algorithms)
    ):
        raise RuntimeError(
            "Non-local environments require asymmetric JWT configuration with issuer, audience, "
            "subject, and an asymmetric algorithm."
        )


def _provider_has_methods(provider: object, *methods: str) -> bool:
    return all(callable(getattr(provider, method, None)) for method in methods)


def _readiness_failure(settings: Settings, application: FastAPI) -> str | None:
    """Validate local wiring and configuration without contacting external providers."""
    embedding = getattr(application.state, "embedding_provider", None)
    vector = getattr(application.state, "vector_provider", None)
    generation = getattr(application.state, "generation_provider", None)
    if not _provider_has_methods(embedding, "embed_query", "embed_document"):
        return "embedding_provider"
    if not _provider_has_methods(vector, "search", "upsert_point", "delete_point"):
        return "vector_provider"
    if not _provider_has_methods(generation, "generate"):
        return "generation_provider"

    embedding_dimensions = getattr(embedding, "dimensions", None)
    vector_dimensions = getattr(vector, "dimensions", None)
    if not isinstance(embedding_dimensions, int) or embedding_dimensions != vector_dimensions:
        return "provider_dimensions"

    if _local_environment(settings):
        return None

    try:
        _validate_non_local_auth(settings)
    except Exception:
        return "service_auth"

    ec2 = settings.environment.casefold() == "ec2"
    if ec2:
        try:
            validate_ec2_qdrant_url(settings.qdrant_url or "")
        except RuntimeError:
            return "qdrant_url"
        embedding_model = (
            settings.ollama_embedding_model
            if settings.embedding_provider == "ollama"
            else settings.cohere_model
        )
        dimensions = (
            settings.ollama_embedding_dimensions
            if settings.embedding_provider == "ollama"
            else settings.cohere_dimensions
        )
        generation_model = {
            "bedrock": settings.bedrock_model,
            "gemini": settings.gemini_model,
            "ollama": settings.ollama_generation_model,
        }.get(settings.generation_provider)
        if settings.embedding_provider not in {"cohere", "ollama"}:
            return "embedding_provider"
        if getattr(generation, "provider_name", None) != settings.generation_provider:
            return "generation_provider"
        if not generation_model or getattr(generation, "model_name", None) != generation_model:
            return "generation_model"
        required = [
            embedding_model,
            settings.qdrant_collection,
            settings.qdrant_alias,
            settings.qdrant_index_version,
        ]
        if settings.embedding_provider == "cohere" or settings.generation_provider == "bedrock":
            required.append(settings.bedrock_region)
        if "ollama" in {settings.embedding_provider, settings.generation_provider}:
            parsed_ollama = urlparse(settings.ollama_url)
            if parsed_ollama.scheme not in {"http", "https"} or not parsed_ollama.hostname:
                return "ollama_url"
        if settings.generation_provider == "gemini" and not settings.gemini_api_key:
            return "provider_configuration"
    else:
        parsed_url = urlparse(settings.qdrant_url or "")
        if parsed_url.scheme != "https" or not parsed_url.hostname:
            return "qdrant_url"
        embedding_model = settings.cohere_model
        dimensions = settings.cohere_dimensions
        required = [
            settings.cohere_model,
            settings.bedrock_region,
            settings.bedrock_model,
            settings.qdrant_collection,
            settings.qdrant_alias,
            settings.qdrant_index_version,
        ]
    if not all(isinstance(value, str) and value.strip() for value in required):
        return "provider_configuration"
    expected_embedding = settings.embedding_provider if ec2 else "cohere"
    if getattr(embedding, "provider_name", None) != expected_embedding:
        return "embedding_provider"
    if getattr(embedding, "model_name", None) != embedding_model:
        return "embedding_model"
    if embedding_dimensions != dimensions:
        return "provider_dimensions"
    if getattr(vector, "provider_name", None) != "qdrant":
        return "vector_provider"
    if getattr(vector, "collection_name", None) != settings.qdrant_collection:
        return "qdrant_collection"
    if getattr(vector, "collection_alias", None) != settings.qdrant_alias:
        return "qdrant_alias"
    if getattr(vector, "index_version", None) != settings.qdrant_index_version:
        return "qdrant_index_version"
    return None


def create_app(
    settings: Settings | None = None,
    *,
    embedding_provider: EmbeddingProvider | None = None,
    vector_retriever: VectorRetriever | None = None,
    generation_provider: GenerationProvider | None = None,
    matching_service: MatchService | None = None,
    cv_fact_extractor: CVFactExtractor | None = None,
) -> FastAPI:
    active_settings = settings or get_settings()
    if not _local_environment(active_settings) and not active_settings.auth_required:
        raise RuntimeError("Authentication cannot be disabled outside local/development/test.")
    _validate_non_local_auth(active_settings)
    retrieval_service, generation_service, active_embedding, active_vector = _build_services(
        active_settings, embedding_provider, vector_retriever, generation_provider
    )

    @asynccontextmanager
    async def lifespan(application: FastAPI) -> AsyncIterator[None]:
        database_url = active_settings.agent_checkpoint_database_url
        if database_url is None:
            application.state.agent_checkpointer = None
            application.state.approval_manager = None
            yield
            return

        checkpointer = AgentCheckpointer(database_url)
        await asyncio.to_thread(checkpointer.open)
        cleanup_task: asyncio.Task[None] | None = None
        try:
            manager = ApprovalManager(
                checkpointer,
                {},
                can_start_approval=lambda _request: False,
            )
            await asyncio.to_thread(manager.cleanup_expired)
            application.state.agent_checkpointer = checkpointer
            application.state.approval_manager = manager
            cleanup_task = asyncio.create_task(_cleanup_expired_approvals(manager))
            yield
        finally:
            if cleanup_task is not None:
                cleanup_task.cancel()
                try:
                    await cleanup_task
                except asyncio.CancelledError:
                    pass
            await asyncio.to_thread(checkpointer.close)

    application = FastAPI(
        title="TalentPulse AI Service",
        version="0.1.0",
        lifespan=lifespan,
    )
    application.state.settings = active_settings
    # The hosted backend waits 30 seconds for RAG generation, including response overhead.
    agent_generation_service = CareerChatAgent(
        AgentModelAdapter(generation_service.provider),
        allow_extended_timeout=_local_environment(active_settings),
    )
    agent_registered = _provider_has_methods(
        generation_service.provider, "generate_structured"
    ) or _provider_has_methods(generation_service.provider, "generate_with_timeout")
    application.state.capability_selector = _build_capability_selector(
        active_settings,
        frozenset({"rag.generate"}) if agent_registered else frozenset(),
    )
    application.state.agent_generation_service = agent_generation_service
    application.state.retrieval_service = retrieval_service
    application.state.generation_service = generation_service
    application.state.embedding_provider = active_embedding
    application.state.vector_provider = active_vector
    application.state.generation_provider = generation_service.provider
    application.state.intent_service = IntentService(generation_service.provider)
    application.state.match_analysis_service = MatchAnalysisService(generation_service.provider)
    application.state.cv_generation_agent = CvGenerationAgent(
        AgentModelAdapter(
            generation_service.provider,
            direct_output=True,
            max_output_tokens=(
                524_288
                if getattr(generation_service.provider, "provider_name", None) == "bedrock"
                else None
            ),
        ),
    )
    cv_facts = cv_fact_extractor
    evidence_provider = generation_service.provider
    region = active_settings.bedrock_region
    if (
        cv_facts is None
        and active_settings.generation_provider == "bedrock"
        and region
        and matching_service is None
    ):
        extraction_model = BedrockNovaGenerationAdapter(
            None,
            active_settings.bedrock_cv_extraction_model,
            agent_client_factory=lambda timeout: create_bedrock_client_with_timeout(
                region, timeout
            ),
            include_provider_message=False,
        )
        if not extraction_model.supports_structured_outputs:
            raise RuntimeError("Bedrock CV extraction requires a structured-output model.")
        evidence_provider = extraction_model
        cv_facts = CVFactExtractor(extraction_model.generate_structured)
    application.state.matching_service = matching_service or MatchService(
        EmbeddingSemanticScorer(
            active_embedding,
            version=getattr(active_embedding, "model_name", "embedding-semantic-v1"),
        ),
        evidence_service=EvidenceService(evidence_provider, cv_facts=cv_facts),
    )
    application.state.job_indexing_service = JobIndexingService(
        cast(DocumentEmbeddingProvider, active_embedding),
        cast(JobVectorWriter, active_vector),
    )
    application.include_router(router)
    application.include_router(cv_generation_router)
    application.include_router(agent_foundation_router)
    application.include_router(rag_router)
    application.include_router(indexing_router)

    @application.get("/health/live")
    def health_live() -> dict[str, str]:
        return {"status": "ok"}

    @application.get("/health/ready")
    def health_ready() -> JSONResponse:
        failure = _readiness_failure(active_settings, application)
        if failure is not None:
            return JSONResponse(
                status_code=503,
                content={
                    "status": "not_ready",
                    "code": "not_ready",
                    "message": "Service is not ready.",
                },
            )
        return JSONResponse(status_code=200, content={"status": "ok"})

    @application.get("/health")
    def health() -> dict[str, str]:
        return {"status": "ok"}

    @application.exception_handler(ServiceError)
    async def service_error_handler(request: Request, exc: ServiceError) -> JSONResponse:
        del request
        return JSONResponse(
            status_code=exc.status_code, content={"code": exc.code, "message": exc.message}
        )

    @application.exception_handler(RequestValidationError)
    async def validation_error_handler(
        request: Request, exc: RequestValidationError
    ) -> JSONResponse:
        del request, exc
        return JSONResponse(
            status_code=422,
            content={"code": "invalid_request", "message": "Request failed schema validation."},
        )

    default_openapi = application.openapi

    def public_openapi() -> dict[str, Any]:
        schema = default_openapi()
        # These public component IDs predate the package migration; model provenance stays real.
        aliases = {
            "talentpulse_ai__modules__cv_analysis__schemas__JobProfile": (
                "app__domain__contracts__JobProfile"
            ),
            "talentpulse_ai__modules__cv_generator__schemas__JobProfile": (
                "app__domain__cv_generation__JobProfile"
            ),
        }
        components = schema.get("components", {}).get("schemas", {})
        for internal, public in aliases.items():
            if internal in components:
                components[public] = components.pop(internal)
        references = {
            f"#/components/schemas/{internal}": f"#/components/schemas/{public}"
            for internal, public in aliases.items()
        }

        def preserve_references(value: object) -> None:
            if isinstance(value, dict):
                reference = value.get("$ref")
                if isinstance(reference, str) and reference in references:
                    value["$ref"] = references[reference]
                for child in value.values():
                    preserve_references(child)
            elif isinstance(value, list):
                for child in value:
                    preserve_references(child)

        preserve_references(schema)
        return schema

    application.openapi = public_openapi  # type: ignore[method-assign]
    return application


app = create_app()
