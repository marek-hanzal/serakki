#!/usr/bin/env bash

set -euo pipefail

# @describe Serakki WebAssembly engine
wasm_dir=$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd -P)
source "$wasm_dir/../engine/build-environment.sh"
source "$wasm_dir/build.sh"

# @cmd Prepare the pinned WASI SDK and the exact wasm32 Boost closure
setup() { engine_wasm setup; }

# @cmd Build or admit the WebAssembly reactor with the SKB2 C ABI
build() { engine_wasm build; }

# @cmd Print compile commands for the prepared WASI toolchain
compile-commands() { engine_wasm commands; }

# @cmd Format authored C++ for the WASM reactor
format() {
	source "$engine_dir/build-macos.sh"
	engine_format_cpp "$wasm_dir/src"
}

eval "$(argc --argc-eval "$wasm_dir/Argcfile.sh" "$@")"; exit "$?"
