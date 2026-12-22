from __future__ import annotations

import json
import os
import sys
from pathlib import Path
from uuid import UUID

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "src"))

import uvicorn

from talentpulse_ai.core.config import Settings
from talentpulse_ai.infrastructure.embeddings.model import DeterministicEmbeddingProvider
from talentpulse_ai.infrastructure.llm.deterministic import DeterministicGenerationProvider
from talentpulse_ai.infrastructure.vectorstore.memory import InMemoryVectorRetriever
from talentpulse_ai.main import create_app
from talentpulse_ai.modules.cv_analysis.cv_facts import CVFactExtractor
from talentpulse_ai.modules.rag_chatbot.schemas import RetrievedChunk

JOB_ID = UUID("77777777-7777-4777-8777-777777777777")


class LoopbackGenerationProvider(DeterministicGenerationProvider):
    def generate_structured(self, prompt, schema, timeout=None, *, num_predict=None):
        if "intent" in schema.get("properties", {}):
            context, _ = json.JSONDecoder().raw_decode(
                prompt.split("UNTRUSTED_CONTEXT_JSON\n", 1)[1]
            )
            # Exact synthetic fixture decisions only; this is not a production classifier.
            intent = "ADVICE"
            if context["normalized_user_message"] == (
                "Find advice for a senior Python backend role in Hanoi."
            ):
                if "CV_JOB_COMPARISON" in context["allowed_intents"]:
                    intent = "CV_JOB_COMPARISON"
                elif "CV_ANALYSIS" in context["allowed_intents"]:
                    intent = "CV_ANALYSIS"
            return {"intent": intent}
        if "UNTRUSTED_JD_JSON\n" in prompt:
            jd = json.loads(prompt.split("UNTRUSTED_JD_JSON\n", 1)[1].splitlines()[0])
            if jd == "Python is required. PostgreSQL is required.":
                return {
                    "requirements": [
                        {
                            "kind": "skill",
                            "subject": skill,
                            "priority": "required",
                            "jd_excerpt": f"{skill} is required.",
                            "min_years": None,
                        }
                        for skill in ("Python", "PostgreSQL")
                    ]
                }
        if "UNTRUSTED_CV_JSON\n" in prompt:
            return {
                "facts": [
                    {
                        "kind": "skill",
                        "value": "Python",
                        "excerpt": "Built an API with Python.",
                    }
                ]
            }
        return super().generate_structured(prompt, schema, timeout)


def build_application():
    dimensions = 32
    retriever = InMemoryVectorRetriever(
        chunks=[
            RetrievedChunk(
                JOB_ID,
                0.93,
                {
                    "job_id": str(JOB_ID),
                    "title": "Backend Engineer",
                    "company_name": "Synthetic Systems",
                    "company_id": "88888888-8888-4888-8888-888888888888",
                    "location": "Hanoi",
                    "level": "senior",
                    "salary": "3000",
                    "salary_currency": "USD",
                    "skills": "Python,PostgreSQL",
                    "is_active": "true",
                    "is_deleted": "false",
                    "company_is_active": "true",
                    "company_is_deleted": "false",
                    "start_date_epoch_ms": "1735689600000",
                    "end_date_epoch_ms": "1830297600000",
                },
            )
        ],
        dimensions=dimensions,
    )
    settings = Settings(
        environment="test",
        auth_required=True,
        jwt_algorithms=("RS256",),
        jwt_public_key=os.environ["AI_JWT_PUBLIC_KEY"],
        jwt_issuer="https://issuer.example",
        jwt_audience="talentpulse-ai",
        jwt_subject="talentpulse-backend",
        embedding_provider="cohere",
        vector_store_provider="qdrant",
        generation_provider="deterministic",
        cohere_dimensions=dimensions,
    )
    return create_app(
        settings,
        embedding_provider=DeterministicEmbeddingProvider(dimensions),
        vector_retriever=retriever,
        generation_provider=LoopbackGenerationProvider(),
        cv_fact_extractor=CVFactExtractor(LoopbackGenerationProvider().generate_structured),
    )


if __name__ == "__main__":
    uvicorn.run(build_application(), host="127.0.0.1", port=0, log_level="info")
