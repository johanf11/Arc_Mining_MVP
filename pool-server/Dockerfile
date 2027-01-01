FROM python:3.12-slim

ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    ARC_POOL_API_HOST=0.0.0.0 \
    ARC_POOL_API_PORT=8080 \
    ARC_POOL_DB_PATH=/data/pool_metrics.db

WORKDIR /app

RUN apt-get update -qq \
    && apt-get install -y --no-install-recommends curl sqlite3 \
    && rm -rf /var/lib/apt/lists/*

COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt

COPY xbt_pow.py db_logger.py ratum_adapter.py fee_policy.py ./

RUN mkdir -p /data && useradd --system --uid 10001 arcpool && chown -R arcpool:arcpool /app /data
USER arcpool

EXPOSE 8080

HEALTHCHECK --interval=30s --timeout=5s --start-period=10s --retries=3 \
  CMD curl -fsS http://127.0.0.1:8080/api/health || exit 1

CMD ["python", "db_logger.py"]
