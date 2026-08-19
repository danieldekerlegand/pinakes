FROM python:3.13.7-slim@sha256:5f55cdf0c5d9dc1a415637a5ccc4a9e18663ad203673173b8cda8f8dcacef689

WORKDIR /app
# The RDF projection is shared with infra/wikibase-export-rdf.py, so the image
# needs both files; the updater imports it by module name from /app.
COPY wikibase_rdf.py /app/wikibase_rdf.py
COPY wikibase-updater.py /app/wikibase-updater.py

ENTRYPOINT ["python", "/app/wikibase-updater.py"]
