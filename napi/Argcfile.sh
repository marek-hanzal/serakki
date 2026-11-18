#!/usr/bin/env bash

set -euo pipefail

# @describe Serakki Node-API addon
napi_dir=$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd -P)
source "$napi_dir/../engine/build-environment.sh"
source "$engine_dir/build-macos.sh"
source "$engine_dir/macos-debug.sh"
source "$napi_dir/build-macos.sh"
source "$napi_dir/build-windows.sh"

napi_target() {
	local host="$1"
	case "${argc_target:-$host}" in
		macos | darwin_arm64) printf '%s\n' macos ;;
		windows | win32_x64) printf '%s\n' windows ;;
		*) echo "Unsupported Node-API build host: $host" >&2; return 2 ;;
	esac
}

# @cmd Prepare the pinned target toolchain for the addon
# @option --target[macos|windows] Target platform (defaults to the host)
# @option --archive <PATH> Reuse the official Boost archive after checksum verification
setup() (
	cd -- "$napi_dir/.." || return $?
	local host target archive=""
	host=$(engine_node -p 'process.platform + "_" + process.arch') || return $?
	target=$(napi_target "$host") || return $?
	if [[ -n "${argc_archive:-}" ]]; then archive=$(engine_input_path "$argc_archive") || return $?; fi
	if [[ "$target" == windows ]]; then
		engine_windows_setup "$host" "$archive"
	elif [[ -n "$archive" ]]; then
		argc --argc-run "$engine_dir/Argcfile.sh" setup --archive "$archive"
	else
		argc --argc-run "$engine_dir/Argcfile.sh" setup
	fi
)

# @cmd Build the C++ Node-API 8 addon
# @option --target[macos|windows] Target platform (defaults to the host)
# @flag --adapter-only Compile only the macOS adapter object
build() (
	cd -- "$napi_dir/.." || return $?
	local host target
	host=$(engine_node -p 'process.platform + "_" + process.arch') || return $?
	target=$(napi_target "$host") || return $?
	if [[ "$target" == macos ]]; then
		engine_macos_addon_build "${argc_adapter_only:-0}"
	else
		[[ "${argc_adapter_only:-0}" != 1 ]] || { echo '--adapter-only requires the macOS target.' >&2; return 2; }
		engine_windows_build "$host"
	fi
)

# @cmd Print compile commands for the prepared native host
compile-commands() (
	cd -- "$napi_dir/.." || return $?
	local host node_root
	host=$(engine_node -p 'process.platform + "_" + process.arch') || return $?
	case "$host" in
		darwin_arm64)
			node_root=$(engine_mise where node) || return $?
			engine_macos_compile_commands "$node_root/include/node" "$napi_dir/src"
			;;
		win32_x64) engine_windows_build "$host" commands ;;
		*) echo "Unsupported Node-API build host: $host" >&2; return 2 ;;
	esac
)

# @cmd Format authored C++ for the addon
format() {
	engine_format_cpp "$napi_dir/src"
}

# @cmd Check addon C++ formatting and defects on macOS
lint() {
	local node_root
	node_root=$(engine_mise where node) || return $?
	engine_lint_cpp "$node_root/include/node" "$napi_dir/src"
}

# @cmd Resolve native-addon module-relative addresses using a verified frozen dSYM
# @arg manifest! Generated C++ native-addon debug manifest path
# @arg addresses+ Module-relative hexadecimal addresses, for example 0x95ce3
symbolize() {
	local manifest llvm node_root
	manifest=$(engine_input_path "$argc_manifest") || return $?
	llvm=$(engine_mise where github:llvm/llvm-project) || return $?
	node_root=$(engine_mise where node) || return $?
	"$node_root/bin/node" --input-type=module - "$manifest" "$llvm/bin/llvm-symbolizer" "$engine_dir/Argcfile.sh" "${argc_addresses[@]}" <<'JS'
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync } from "node:fs";
import { readFile } from "node:fs/promises";
import { basename, dirname, join, resolve } from "node:path";

const [sourceManifest, symbolizer, engineArgcfile, ...addresses] = process.argv.slice(2);
assert.ok(addresses.length > 0 && addresses.every(value => /^0x[0-9a-fA-F]{1,16}$/.test(value)),
  "Expected module-relative hexadecimal addresses; subtract the recorded image load address from runtime PCs");
const manifest = resolve(sourceManifest), output = dirname(manifest), lock = join(output, ".build-lock");
const raw = await readFile(manifest);
const manifestHashFn = bytes => createHash("sha256").update(bytes).digest("hex");
const original = manifestHashFn(raw);
assert.ok(!existsSync(lock), "A build still owns this debug artifact");
execFileSync("argc", ["--argc-run", engineArgcfile, "debug-check", manifest], { stdio: ["ignore", 2, 2] });
assert.ok(!existsSync(lock), "A build started during debug validation");
assert.equal(manifestHashFn(await readFile(manifest)), original, "Debug manifest changed before lookup");
const debug = JSON.parse(raw.toString("utf8"));
assert.equal(debug.artifact.path, "serakki-engine.node",
  "napi symbolize only supports generated native-addon manifests; core executable manifests are unsupported");
const relative = join("Contents", "Resources", "DWARF", basename(debug.artifact.path));
assert.ok(debug.dsym.files.some(file => file.path === relative), "Verified dSYM has no matching DWARF image");
const dwarf = join(output, debug.dsym.path, relative);
execFileSync(symbolizer, ["--obj=" + dwarf, "--relative-address", "--default-arch=arm64", "--no-debuginfod",
  "--inlines", "--demangle", "--addresses", "--pretty-print", ...addresses], { stdio: "inherit" });
assert.ok(!existsSync(lock), "A build started during symbol lookup");
assert.equal(manifestHashFn(await readFile(manifest)), original, "Debug manifest changed during lookup");
JS
}

eval "$(argc --argc-eval "$napi_dir/Argcfile.sh" "$@")"; exit "$?"
