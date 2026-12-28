"""Serving the built React client at the root, with SPA fallback."""

from __future__ import annotations

from pathlib import Path

from fastapi.testclient import TestClient

from pinakes.app import create_app


def test_root_serves_index_html(built_client: TestClient) -> None:
    response = built_client.get("/")
    assert response.status_code == 200
    assert response.headers["content-type"].startswith("text/html")
    assert "<title>pinakes</title>" in response.text


def test_hashed_assets_are_served(built_client: TestClient) -> None:
    response = built_client.get("/assets/index-abc123.js")
    assert response.status_code == 200
    assert "console.log('pinakes')" in response.text


def test_client_side_routes_fall_back_to_the_shell(built_client: TestClient) -> None:
    """Deep links are the browser router's, not the server's."""
    for url in ("/atlas", "/languages/lang-42", "/deeply/nested/view"):
        response = built_client.get(url)
        assert response.status_code == 200, url
        assert "<title>pinakes</title>" in response.text


def test_the_static_mount_never_shadows_the_api(built_client: TestClient) -> None:
    """The mount is last, so every `/api/*` route still answers.

    This used to name a still-unported path and assert its **501**, because only
    an unported route proved the 501 catalog itself outranks the mount. The
    catalog is empty since pinakes:80 US-1 ported the last route, so what is
    left to prove is the mount order against the routers — the deepest baseline
    path and the shallowest additive one, both of which the SPA fallback would
    otherwise answer with `index.html` and a 200.
    """
    assert built_client.get("/api/openapi.json").status_code == 200
    assert built_client.get("/api/languages/nope").status_code == 404
    assert built_client.get("/api/health").status_code == 200
    assert "<title>" not in built_client.get("/api/health").text


def test_unknown_backend_paths_404_rather_than_serving_html(
    built_client: TestClient,
) -> None:
    """Deliberate divergence from `server/vite.ts`; see pinakes.client."""
    for url in ("/api/no-such-route", "/.well-known/nope", "/mcp/nope"):
        response = built_client.get(url)
        assert response.status_code == 404, url
        assert not response.text.startswith("<!doctype html>"), url


def test_health_reports_the_build(built_client: TestClient) -> None:
    assert built_client.get("/api/health").json()["clientBuilt"] is True


def test_without_a_build_the_root_explains_itself(unbuilt_client: TestClient) -> None:
    """A developer who has not run the build gets an answer, not a stack trace."""
    response = unbuilt_client.get("/")
    assert response.status_code == 503
    body = response.json()
    assert body["error"] == "client_not_built"
    assert "npm run build" in body["message"]


def test_without_a_build_the_api_still_works(unbuilt_client: TestClient) -> None:
    assert unbuilt_client.get("/api/health").status_code == 200
    assert unbuilt_client.get("/api/openapi.json").status_code == 200


def test_a_dist_without_index_html_counts_as_unbuilt(tmp_path: Path) -> None:
    """Half a build is not a build — an empty directory must not be mounted."""
    (tmp_path / "assets").mkdir()
    app = create_app(client_directory=tmp_path)
    assert app.state.client_built is False


def test_a_missing_asset_is_not_the_page(built_client: TestClient) -> None:
    """A page left open over a release asks for scripts that are gone; HTML in
    their place would be kept by the service worker as if it were the script."""
    assert built_client.get("/assets/index-gone.js").status_code == 404


def test_only_hashed_files_are_kept_by_the_browser(built_client: TestClient) -> None:
    assert built_client.get("/").headers["cache-control"] == "no-cache"
    assert built_client.get("/stories").headers["cache-control"] == "no-cache"


def test_large_answers_are_packed(built_client: TestClient) -> None:
    answer = built_client.get("/openapi.json", headers={"Accept-Encoding": "gzip"})
    assert answer.headers["content-encoding"] == "gzip"
    assert int(answer.headers["content-length"]) < len(answer.content) / 4
