FROM python:3.12-slim

ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    UV_LINK_MODE=copy \
    UV_COMPILE_BYTECODE=1 \
    MANUAL_CAMINHO_LOCAL=/app/dados/manual-m204.json \
    HOST=0.0.0.0 \
    PORT=8080

COPY --from=ghcr.io/astral-sh/uv:0.12.23 /uv /uvx /bin/

WORKDIR /app

COPY pyproject.toml uv.lock ./
COPY src ./src
COPY dados ./dados

RUN uv sync --locked --no-dev \
    && groupadd --system agente \
    && useradd --system --gid agente --home-dir /app --no-create-home agente \
    && chown -R agente:agente /app

USER agente

EXPOSE 8080

CMD ["/app/.venv/bin/python", "-m", "sismo_agente.entrypoint"]
