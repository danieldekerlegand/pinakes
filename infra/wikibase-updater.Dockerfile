FROM python:3.13.7-slim@sha256:5f55cdf0c5d9dc1a415637a5ccc4a9e18663ad203673173b8cda8f8dcacef689

WORKDIR /app
COPY wikibase-updater.py /app/wikibase-updater.py

ENTRYPOINT ["python", "/app/wikibase-updater.py"]
