"""Tests for the credentialed DOI handoff on a published corpus (102 US-1)."""

from __future__ import annotations

import hashlib
import json
from pathlib import Path

import pytest

from pinakes_engine import cli
from pinakes_engine.orchestrate.publish import publish_corpus, record_doi


def _write(path: Path, text: str) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(text, encoding="utf-8")


def _corpus(tmp_path: Path) -> Path:
    root = tmp_path / "corpus"
    _write(
        root / "nodes" / "language.tsv",
        "csid:ID\t:LABEL\tname\tlicense\n"
        "cs:language:Q1\tLanguage\tLanguage\tCC-BY-4.0\n",
    )
    _write(
        root / "edges" / "descends-from.tsv",
        ":START_ID\t:END_ID\t:TYPE\n"
        "cs:language:Q1\tcs:language:Q1\tDESCENDS_FROM\n",
    )
    _write(root / "manifest.json", '{"nodes_by_label": {"Language": 1}}')
    return root


def test_recorded_snapshot_pins_doi_version_and_archive_sha256(tmp_path: Path) -> None:
    result = publish_corpus(_corpus(tmp_path), tmp_path / "dist")
    doi = "10.5281/zenodo.123456"

    assert record_doi(result.manifest, doi, archive=result.archive)

    manifest = json.loads(result.manifest.read_text(encoding="utf-8"))
    assert manifest["doi"] == doi
    assert manifest["version"] == result.version
    assert manifest["sha256"] == hashlib.sha256(result.archive.read_bytes()).hexdigest()
    assert manifest["sha256"] == result.sha256
    assert manifest["archive"] == result.archive.name


def test_recording_the_same_snapshot_twice_is_a_no_op(tmp_path: Path) -> None:
    result = publish_corpus(_corpus(tmp_path), tmp_path / "dist")
    doi = "10.5281/zenodo.123456"

    assert record_doi(result.manifest, doi, archive=result.archive)
    before = result.manifest.read_bytes()
    assert not record_doi(result.manifest, doi, archive=result.archive)
    assert result.manifest.read_bytes() == before


def test_recording_a_different_doi_cannot_overwrite_a_snapshot(tmp_path: Path) -> None:
    result = publish_corpus(_corpus(tmp_path), tmp_path / "dist")
    record_doi(result.manifest, "10.5281/zenodo.123456", archive=result.archive)

    with pytest.raises(ValueError, match="already has DOI"):
        record_doi(result.manifest, "10.5281/zenodo.654321", archive=result.archive)


def test_cli_record_doi_verifies_the_archive_and_is_idempotent(
    tmp_path: Path, capsys: pytest.CaptureFixture[str]
) -> None:
    result = publish_corpus(_corpus(tmp_path), tmp_path / "dist")
    args = [
        "record-doi",
        str(result.manifest),
        "10.5281/zenodo.123456",
        "--archive",
        str(result.archive),
    ]

    assert cli.main(args) == 0
    assert "recorded DOI" in capsys.readouterr().out
    assert cli.main(args) == 0
    assert "already recorded" in capsys.readouterr().out
