"""The embedded agora engine installs on every platform this repo runs on.

``translation-py`` is a real runtime dependency that is not on PyPI: it is vendored
as one prebuilt wheel per platform under ``vendor/`` and selected by the markers in
``[tool.uv.sources]``. A missing platform does not fail softly, it makes ``uv sync``
fail outright. That is how CI stayed red while only a macOS wheel was vendored, so
these tests pin the coverage rather than leaving it to whichever machine syncs next.
"""

from __future__ import annotations

import tomllib
from pathlib import Path

import pytest
from packaging.markers import Marker

#: Package root (``engine/``): this file is ``engine/tests/<name>.py``.
_PACKAGE_ROOT = Path(__file__).resolve().parents[1]

#: The distribution name of the embedded agora translation engine.
ENGINE_DIST = "translation-py"

#: Every (``sys_platform``, ``platform_machine``) we install on, with the wheel
#: platform tag that serves it: developer Macs, CI runners, and the linux image
#: under Docker on either architecture.
PLATFORMS = {
    ("darwin", "arm64"): "macosx_11_0_arm64",
    ("linux", "x86_64"): "manylinux_2_28_x86_64",
    ("linux", "aarch64"): "manylinux_2_28_aarch64",
}


def _pyproject() -> dict:
    text = (_PACKAGE_ROOT / "pyproject.toml").read_text(encoding="utf-8")
    return tomllib.loads(text)


def test_engine_is_a_real_dependency() -> None:
    """``translation-py`` is a hard runtime dependency, not an extra.

    :mod:`pinakes_engine.translation` raises rather than falling back to the
    retired Python emitters when the engine is missing. That guard is only
    honest if the dependency is genuinely required.
    """
    deps = _pyproject()["project"]["dependencies"]
    names = [d.split(";")[0].split("[")[0].strip().strip('"') for d in deps]
    assert ENGINE_DIST in names, (
        f"{ENGINE_DIST} must stay in [project.dependencies]; found {names}"
    )

    extras = _pyproject()["project"].get("optional-dependencies", {})
    for extra, entries in extras.items():
        assert ENGINE_DIST not in " ".join(entries), (
            f"{ENGINE_DIST} was demoted into the '{extra}' extra. Vendor a wheel for "
            "the platform that is missing one instead; see vendor/README.md."
        )


@pytest.mark.parametrize(("platform", "tag"), PLATFORMS.items())
def test_each_platform_resolves_to_exactly_one_vendored_wheel(
    platform: tuple[str, str], tag: str
) -> None:
    """The source markers are disjoint, and each names the right committed wheel."""
    sys_platform, machine = platform
    env = {"sys_platform": sys_platform, "platform_machine": machine}
    sources = _pyproject()["tool"]["uv"]["sources"][ENGINE_DIST]
    matches = [s["path"] for s in sources if Marker(s["marker"]).evaluate(env)]
    assert len(matches) == 1, f"{platform} matches {matches}"

    wheel = _PACKAGE_ROOT / matches[0]
    assert wheel.is_file(), f"vendored wheel missing: {wheel}"
    assert wheel.stem.endswith(f"-{tag}")
