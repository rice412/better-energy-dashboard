FROM python:3.12-slim

ENV PYTHONUNBUFFERED=1 \
    PYTHONDONTWRITEBYTECODE=1 \
    BED_CONFIG_DIR=/config \
    PORT=8099

WORKDIR /srv

COPY app/requirements.txt app/requirements.txt
RUN pip install --no-cache-dir -r app/requirements.txt

COPY app app
COPY web web

# Erst hier: eine neue Version soll die Installation der Pakete darüber nicht ungültig machen
ARG VERSION=dev
ENV BED_VERSION=${VERSION}

# settings.yaml liegt hier (als Volume mounten, damit Einstellungen Updates überleben)
VOLUME ["/config"]
EXPOSE 8099

HEALTHCHECK --interval=30s --timeout=5s --start-period=10s \
  CMD python -c "import urllib.request,sys; urllib.request.urlopen('http://127.0.0.1:8099/api/health', timeout=4)" || exit 1

CMD ["python", "-m", "uvicorn", "app.main:app", "--host", "0.0.0.0", "--port", "8099"]
