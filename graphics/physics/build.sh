#!/bin/sh
# Rebuild with rustup target add wasm32-unknown-unknown
set -eu
cd "$(dirname "$0")/../.."
rustc --edition 2021 --crate-type cdylib --target wasm32-unknown-unknown \
  -C opt-level=z -C panic=abort -C strip=symbols -C lto=fat \
  graphics/physics/bench.rs -o assets/lab/bench/physics.wasm
