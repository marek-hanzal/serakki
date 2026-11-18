#!/usr/bin/env bash

set -euo pipefail

# @describe Serakki C++ engine
source "$(dirname -- "${BASH_SOURCE[0]}")/build-environment.sh"
source "$engine_dir/build-macos.sh"
source "$engine_dir/macos-debug.sh"

# @cmd Prepare the pinned macOS compiler and Boost headers
# @option --archive <PATH> Reuse this official Boost archive after checksum verification
setup() {
	if [[ -n "${argc_archive:-}" ]]; then
		engine_macos_setup "$(engine_input_path "$argc_archive")"
	else
		engine_macos_setup
	fi
}

# @cmd Build the C++ core and its native owning scenarios
# @flag --sanitize Build with AddressSanitizer and UndefinedBehaviorSanitizer
build() {
	local variant=release
	if [[ "${argc_sanitize:-0}" == 1 ]]; then variant=sanitize; fi
	build_engine_core "$variant"
}

# @cmd Build and run the C++ native owning scenarios
# @flag --sanitize Execute the instrumented memory-safety build
test() {
	local variant=release
	if [[ "${argc_sanitize:-0}" == 1 ]]; then variant=sanitize; fi
	build_engine_core "$variant" || return $?
	"$engine_dir/.out/$variant/engine-tests"
}

# @cmd Print macOS compile commands for the core and its tests
compile-commands() {
	engine_macos_compile_commands "" "$engine_dir/src" "$engine_dir/test"
}

# @cmd Format authored C++ engine source and tests
format() {
	engine_format_cpp "$engine_dir/src" "$engine_dir/test"
}

# @cmd Check engine C++ formatting and defects
lint() {
	engine_lint_cpp "" "$engine_dir/src" "$engine_dir/test"
}

# @cmd Verify the Mach-O engine image and deployment target
# @arg image! <PATH> Engine executable or bundle
verify-image() {
	verify_macos_engine_image "$(engine_input_path "$argc_image")"
}

# @cmd Verify a frozen native image, matching dSYM and retained LTO objects
# @arg manifest! <PATH> Generated debug manifest
debug-check() {
	local manifest output
	manifest=$(engine_input_path "$argc_manifest") || return $?
	output=$(dirname "$manifest") || return $?
	[[ ! -d "$output/.build-lock" ]] || { echo 'A build still owns this debug artifact.' >&2; return 2; }
	check_engine_debug_artifact "$manifest" || return $?
	[[ ! -d "$output/.build-lock" ]] || { echo 'A build started during debug validation.' >&2; return 2; }
}

# @cmd Verify the pinned ThinLTO plugin with the selected Apple linker and SDK libc++
lto-probe() (
	local output="$engine_dir/.out/lto-probe" sdk llvm
	sdk=$(xcrun --sdk macosx --show-sdk-path) || return $?
	llvm=$(engine_mise where github:llvm/llvm-project) || return $?
	mkdir -p "$output" || return $?
	cat >"$output/value.cpp" <<'CPP'
int serakki_lto_probe_value() { return 23; }
CPP
	cat >"$output/main.cpp" <<'CPP'
#include <iostream>
#include <string>
int serakki_lto_probe_value();
int main() {
    const auto answer = std::to_string(serakki_lto_probe_value());
    std::cout << answer << '\n';
    return answer == "23" ? 0 : 1;
}
CPP
	# Clang's Darwin driver selects its own matching libLTO for Apple ld.
	run_engine clang++ -std=c++23 -arch arm64 -mmacosx-version-min=14.0 -O3 -g -fno-omit-frame-pointer -ffp-contract=off \
		-flto=thin -isysroot "$sdk" -nostdinc++ -isystem "$sdk/usr/include/c++/v1" -v \
		"$output/value.cpp" "$output/main.cpp" -o "$output/probe" >"$output/link.log" 2>&1 || return $?
	"$output/probe" || return $?
	otool -L "$output/probe" || return $?
	"$llvm/bin/ld64.lld" --version
)

eval "$(argc --argc-eval "$engine_dir/Argcfile.sh" "$@")"; exit "$?"
