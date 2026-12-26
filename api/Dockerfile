# Build from the root of the repository: the image also holds the sheets.
FROM ghcr.io/astral-sh/uv:0.14-python3.12-trixie-slim

WORKDIR /srv/api
ENV UV_COMPILE_BYTECODE=1 UV_LINK_MODE=copy UV_PYTHON_DOWNLOADS=never \
    PATH=/srv/api/.venv/bin:$PATH PYTHONUNBUFFERED=1 FASTEMBED_CACHE_PATH=/models
COPY api/pyproject.toml api/uv.lock ./
RUN uv sync --frozen --no-dev

COPY api/app ./app
COPY knowledge /srv/knowledge

# The volume mounted on /models takes the owner of this folder.
RUN useradd --no-create-home meet && install -d -o meet /models
USER meet

EXPOSE 8000
# Changed sheets are indexed before the API listens. One worker only: conversations and quotas are in memory.
CMD ["sh", "-c", "python -m app.knowledge && exec uvicorn app.main:app --host 0.0.0.0"]
