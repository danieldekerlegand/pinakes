# Vendored wheels

`translation_py` is agora's translation core, exposed to Python through PyO3. agora publishes
no package, so the built wheels are committed here and selected per platform by
`[tool.uv.sources]` in [`../pyproject.toml`](../pyproject.toml).

| Wheel | Platform |
|---|---|
| `…-macosx_11_0_arm64.whl` | macOS on Apple silicon |
| `…-manylinux_2_28_x86_64.whl` | Linux x86-64 (glibc 2.28 or newer) |
| `…-manylinux_2_28_aarch64.whl` | Linux arm64 (glibc 2.28 or newer) |

The Linux pair was built from agora commit `7686820` with its committed `Cargo.lock`. The macOS
wheel is older, records no commit and lists different Rust dependencies, so **nothing shows that
macOS and Linux run the same engine code**: CI runs the byte-parity suite on Linux x86-64 only.
Building a macOS wheel needs a Mac. When one is at hand, rebuild every wheel from one commit,
together, and let the byte-parity suite (`engine/tests/test_translation_parity.py`) judge each.

To rebuild the Linux wheels, in an agora checkout at that commit:

```bash
cd translation/crates/py
for t in x86_64 aarch64; do
  maturin build --release --locked --zig --compatibility manylinux_2_28 \
    --target "$t-unknown-linux-gnu" -o dist
done
```

It needs `maturin`, `ziglang` (both on PyPI) and both `rustup` targets. Afterwards run
`uv lock` at the repo root and the engine suite.
