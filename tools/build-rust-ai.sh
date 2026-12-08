#!/usr/bin/env bash
set -euo pipefail

cd "$(dirname "$0")/.."
target_dir=${1:-/tmp/wip-rust-ai}
mkdir -p "$target_dir"
flags=(--edition=2021 -C opt-level=3 -C panic=abort -C strip=symbols -C lto=fat -C codegen-units=1)
rustc +1.85.1 "${flags[@]}" tools/rust-ai-wasm.rs -o "$target_dir/rust-ai"
rustc +1.85.1 "${flags[@]}" --target wasm32-unknown-unknown --crate-type cdylib \
  -C link-arg=--max-memory=4194304 tools/rust-ai-wasm.rs -o "$target_dir/rust-ai.wasm"
test "$(wc -c < "$target_dir/rust-ai.wasm")" -le 65536
test "$(gzip -n -c "$target_dir/rust-ai.wasm" | wc -c)" -le 24576
