# syntax=docker/dockerfile:1
FROM python:3.12.8-slim-bookworm AS base

RUN apt-get update \
    && DEBIAN_FRONTEND=noninteractive apt-get upgrade -y \
    && rm -rf /var/lib/apt/lists/*

FROM base AS dependencies
ENV UV_LINK_MODE=copy UV_PYTHON_DOWNLOADS=never
WORKDIR /app

RUN --mount=type=cache,target=/root/.cache/pip \
    pip install --disable-pip-version-check uv==0.12.6
COPY pyproject.toml uv.lock ./
RUN --mount=type=cache,target=/root/.cache/uv \
    uv sync --locked --no-dev \
    && uv pip install --python /app/.venv/bin/python uvicorn==0.35.0

FROM base AS occupations
ADD --checksum=sha256:6883548adf5fde64cf6f801b35d15519c9225f2732c3cab0e281c652d16b23a9 https://www.onetcenter.org/dl_files/database/db_31_0_text.zip /tmp/onet.zip
COPY src/talentpulse_ai/modules/rag_chatbot/onet_catalog.py /tmp/onet_catalog.py
RUN python /tmp/onet_catalog.py /tmp/onet.zip /tmp/onet_catalog_v31.sqlite3

FROM base AS runtime

ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    PATH=/app/.venv/bin:$PATH

WORKDIR /app

RUN useradd --create-home --uid 10001 --shell /usr/sbin/nologin app \
    && chown app:app /app

RUN printf '%s\n' \
    '#!/bin/sh' \
    'set -eu' \
    'test -r /run/secrets/ai-env || { echo \"runtime secret file is missing\" >&2; exit 1; }' \
    'set -a' \
    '. /run/secrets/ai-env' \
    'set +a' \
    'exec "$@"' > /usr/local/bin/talentpulse-env-loader \
    && chmod 0555 /usr/local/bin/talentpulse-env-loader

COPY --from=dependencies --chown=app:app /app/.venv ./.venv
COPY --chown=app:app src ./src
COPY --from=occupations --chmod=0444 /tmp/onet_catalog_v31.sqlite3 ./src/talentpulse_ai/modules/rag_chatbot/

USER app

EXPOSE 8000
HEALTHCHECK --interval=30s --timeout=5s --start-period=20s --retries=5 \
    CMD python -c "import urllib.request; urllib.request.urlopen('http://127.0.0.1:8000/health', timeout=3)"

CMD ["uvicorn", "talentpulse_ai.main:app", "--app-dir", "src", "--host", "0.0.0.0", "--port", "8000"]
