# Node-API build for macOS arm64. The release archive is owned by engine.

engine_macos_addon_build() (
	local root="$PWD" output="$PWD/.out/engine/native" sdk llvm node_root resource linker before after engine_build_lock engine_core_copy_lock=""
	[[ "$(uname -s)" == Darwin && "$(uname -m)" == arm64 ]] || {
		echo 'The C++ addon build targets macOS arm64.' >&2; return 2;
	}
	sdk=$(xcrun --sdk macosx --show-sdk-path) || return $?
	llvm=$(engine_mise where github:llvm/llvm-project) || return $?
	node_root=$(engine_mise where node) || return $?
	resource=$(run_engine clang++ -print-resource-dir) || return $?
	linker=$(xcrun --find ld) || return $?
	mkdir -p "$output" || return $?
	engine_build_lock="$output/.build-lock"
	mkdir "$engine_build_lock" 2>/dev/null || {
		echo 'A C++ addon build already owns this output directory.' >&2; return 2;
	}
	trap 'engine_build_exit=$?; rm -rf "$output/.link"; if [[ -n "$engine_core_copy_lock" ]]; then rmdir "$engine_core_copy_lock"; fi; rmdir "$engine_build_lock"; exit "$engine_build_exit"' EXIT
	rm -rf "$output/.link" || return $?
	mkdir -p "$output/.link" || return $?
	local -a addon_inputs=(napi/src/addon.cpp napi/Argcfile.sh napi/build-macos.sh engine/build-environment.sh "$node_root/include/node")
	before=$(engine_build_fingerprint "$output/.link/build-inputs.before.json" "$sdk" "$llvm" "$node_root" "$resource" "$linker" native "${addon_inputs[@]}") || return $?
	if [[ "${1:-0}" != 1 ]]; then
		argc --argc-run "$engine_dir/Argcfile.sh" build || return $?
		local release_output="$engine_dir/.out/release"
		mkdir "$release_output/.build-lock" 2>/dev/null || {
			echo 'A C++ release build started before addon archive staging.' >&2; return 2;
		}
		engine_core_copy_lock="$release_output/.build-lock"
		"$node_root/bin/node" --input-type=module - "$output/.link/build-inputs.before.json" "$release_output/build-inputs.after.json" "$engine_dir" <<'JS' || return $?
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { resolve } from "node:path";
const [nativePath, corePath, engine] = process.argv.slice(2);
const native = JSON.parse(await readFile(nativePath, "utf8"));
const core = JSON.parse(await readFile(corePath, "utf8"));
const nativeInputs = new Map(native.files.map(({ path, sha256 }) => [resolve(path), sha256]));
for (const { path, sha256 } of core.files) {
  assert.equal(nativeInputs.get(resolve(engine, path)), sha256, `Core/addon build input differs: ${path}`);
}
assert.equal(core.configuration.variant, "release", "Addon requires the release core");
const { variant: coreVariant, ...coreConfiguration } = core.configuration;
const { variant: nativeVariant, ...nativeConfiguration } = native.configuration;
assert.deepEqual(coreConfiguration, nativeConfiguration, "C++ core/addon compiler settings differ");
JS
		cp "$release_output/libserakki-engine.a" "$output/.link/libserakki-engine.a" || return $?
		rmdir "$engine_core_copy_lock" || return $?
		engine_core_copy_lock=""
	fi
	local -a flags
	engine_macos_flags "$sdk" || return $?
	flags+=(-O3 -DNDEBUG -isystem "$node_root/include/node")
	run_engine clang++ "${flags[@]}" -MD -MF "$output/.link/addon.d" -c "$root/napi/src/addon.cpp" -o "$output/.link/addon.o" || return $?
	engine_check_dependencies "$node_root" "$output/.link/build-inputs.before.json" "$sdk" "$output/.link/addon.d" || return $?
	if [[ "${1:-0}" != 1 ]]; then
		if [[ "${SERAKKI_ENGINE_LTO:-thin}" == thin ]]; then flags+=(-Wl,-object_path_lto,"$output/.link/lto"); fi
		run_engine clang++ "${flags[@]}" -bundle -undefined dynamic_lookup "$output/.link/addon.o" \
			"$output/.link/libserakki-engine.a" -o "$output/.link/serakki-engine.node" || return $?
		engine_debug_artifact "$output/.link/serakki-engine.node" "$llvm" "$node_root" "$before" || return $?
	fi
	after=$(engine_build_fingerprint "$output/.link/build-inputs.after.json" "$sdk" "$llvm" "$node_root" "$resource" "$linker" native "${addon_inputs[@]}") || return $?
	[[ "$before" == "$after" ]] || {
		echo 'C++ addon inputs changed during compilation; candidate artifacts were not published.' >&2; return 1;
	}
	if [[ "${1:-0}" != 1 ]]; then
		check_engine_debug_artifact "$output/.link/serakki-engine.node.debug.json" || return $?
		rm -rf "$output/lto" || return $?
		if [[ -d "$output/.link/lto" ]]; then mv "$output/.link/lto" "$output/lto" || return $?; fi
		rm -rf "$output/serakki-engine.node.dSYM" || return $?
		mv "$output/.link/serakki-engine.node.dSYM" "$output/serakki-engine.node.dSYM" || return $?
		mv "$output/.link/serakki-engine.node" "$output/serakki-engine.node" || return $?
		mv "$output/.link/addon.o" "$output/addon.o" || return $?
		mv "$output/.link/build-inputs.before.json" "$output/build-inputs.before.json" || return $?
		mv "$output/.link/build-inputs.after.json" "$output/build-inputs.after.json" || return $?
		mv "$output/.link/serakki-engine.node.debug.json" "$output/serakki-engine.node.debug.json"
	else
		mv "$output/.link/addon.o" "$output/adapter-only.o" || return $?
		mv "$output/.link/build-inputs.before.json" "$output/adapter-only.build-inputs.before.json" || return $?
		mv "$output/.link/build-inputs.after.json" "$output/adapter-only.build-inputs.after.json"
	fi
)
