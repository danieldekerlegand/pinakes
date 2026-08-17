"""The read-only real media manifest consumed by the client viewers."""

from __future__ import annotations

from typing import Any

from fastapi import APIRouter
from pinakes_engine.acquire.media_manifest import (
    coverage_by_entity_type,
    coverage_by_role,
    load_manifest,
)

router = APIRouter(tags=["media"])

MANIFEST_VERSION = 1


def _asset_payload(asset: Any) -> dict[str, Any]:
    return {
        "entityType": asset.entity_type,
        "entityId": asset.entity_id,
        "role": asset.role,
        "mediaType": asset.media_type,
        "form": asset.form,
        "title": asset.title,
        "url": asset.url,
        "mimeType": asset.mime_type,
        "checksum": asset.checksum,
        "license": asset.license,
        "attribution": asset.attribution,
        "source": asset.source,
        "sourceUrl": asset.source_url,
        "retrievedAt": asset.retrieved_at,
        "confidence": asset.confidence,
    }


@router.get("/api/media-manifest")
def media_manifest() -> dict[str, Any]:
    """Return validated real assets plus the coverage numbers shown in reports."""
    assets = load_manifest()
    roles = [
        {
            "role": coverage.role,
            "mediaType": coverage.media_type,
            "assets": coverage.assets,
            "entities": coverage.entities,
            "entityTypes": list(coverage.entity_types),
        }
        for coverage in coverage_by_role(assets)
    ]
    entity_types = coverage_by_entity_type(assets)
    return {
        "version": MANIFEST_VERSION,
        "assets": [_asset_payload(asset) for asset in assets],
        "coverage": {
            "realAssets": len(assets),
            "realEntities": sum(entity_types.values()),
            "entityTypes": entity_types,
            "roles": roles,
        },
    }
