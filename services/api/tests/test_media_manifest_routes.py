"""The client-facing projection of the validated real media manifest."""

from __future__ import annotations

from fastapi.testclient import TestClient


def test_media_manifest_exposes_real_assets_and_role_coverage(
    unbuilt_client: TestClient,
) -> None:
    response = unbuilt_client.get("/api/media-manifest")

    assert response.status_code == 200
    body = response.json()
    assert body["version"] == 1
    assert body["assets"]
    assert {asset["role"] for asset in body["assets"]} == {
        "ipa-pronunciation",
        "music-pronunciation",
        "artifact-model",
    }
    assert all(
        asset["url"] and asset["license"] and asset["checksum"] and asset["sourceUrl"]
        for asset in body["assets"]
    )
    assert body["coverage"]["realAssets"] == len(body["assets"])
    assert {role["role"] for role in body["coverage"]["roles"]} == {
        "ipa-pronunciation",
        "music-pronunciation",
        "artifact-model",
    }
