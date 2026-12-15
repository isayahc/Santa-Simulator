#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
# Keep local checkout and registry paths out of the browser artifact.
export CARGO_ENCODED_RUSTFLAGS="--remap-path-prefix=$PWD=/game"$'\x1f'"--remap-path-prefix=${CARGO_HOME:-$HOME/.cargo}=/cargo"
cargo build --manifest-path runtime/Cargo.toml --locked --release --target wasm32-unknown-unknown
cp runtime/target/wasm32-unknown-unknown/release/workshop.wasm src/workshop.wasm
