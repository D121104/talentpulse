FROM python:3.12.8-slim-bookworm AS runtime

ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    UV_COMPILE_BYTECODE=1 \
    UV_LINK_MODE=copy \
    PATH=/app/.venv/bin:$PATH

WORKDIR /app

RUN apt-get update \
    && DEBIAN_FRONTEND=noninteractive apt-get upgrade -y \
    && rm -rf /var/lib/apt/lists/* \
    && pip install --no-cache-dir --disable-pip-version-check uv==0.12.6 \
    && useradd --create-home --uid 10001 --shell /usr/sbin/nologin app \
    && chown -R app:app /app

COPY pyproject.toml uv.lock ./
RUN uv sync --locked --no-dev \
    && uv pip install --python /app/.venv/bin/python --no-cache uvicorn==0.35.0

COPY src ./src
RUN chown -R app:app /app

RUN printf '%s\n' \
    '#!/bin/sh' \
    'set -eu' \
    'test -r /run/secrets/ai-env || { echo \"runtime secret file is missing\" >&2; exit 1; }' \
    'set -a' \
    '. /run/secrets/ai-env' \
    'set +a' \
    'exec "$@"' > /usr/local/bin/talentpulse-env-loader \
    && chmod 0555 /usr/local/bin/talentpulse-env-loader

USER app

EXPOSE 8000
HEALTHCHECK --interval=30s --timeout=5s --start-period=20s --retries=5 \
    CMD python -c "import urllib.request; urllib.request.urlopen('http://127.0.0.1:8000/health', timeout=3)"

CMD ["uvicorn", "talentpulse_ai.main:app", "--app-dir", "src", "--host", "0.0.0.0", "--port", "8000"]
