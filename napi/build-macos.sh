# Node-API build for macOS arm64; Xmake owns the core dependency and incremental work.
engine_macos_addon_build() (
	local output="$PWD/.out/engine/native"
	if [[ "${2:-0}" == 1 ]]; then output="$PWD/.out/engine/native-profile"; fi
	engine_xmake_configure "$napi_dir" macosx release "$output" || return $?
	if [[ "${1:-0}" == 1 ]]; then
		engine_mise exec -- xmake object -P "$napi_dir" -t engine-addon "$napi_dir/src/addon.cpp"
		return $?
	fi
	if [[ "${2:-0}" != 1 ]]; then engine_xmake_build "$napi_dir" engine-addon; return $?; fi
	mkdir -p "$output"
	local sdk llvm node_root resource linker before after
	sdk=$(xcrun --sdk macosx --show-sdk-path)
	llvm=$(engine_mise where github:llvm/llvm-project)
	node_root=$(engine_mise where node)
	resource=$(run_engine clang++ -print-resource-dir)
	linker=$(xcrun --find ld)
	local -a inputs=(napi/src/addon.cpp napi/mise.toml napi/build-macos.sh napi/xmake.lua "$node_root/include/node")
	before=$(engine_build_fingerprint "$output/build-inputs.before.json" "$sdk" "$llvm" "$node_root" "$resource" "$linker" native "${inputs[@]}") || return $?
	engine_xmake_build "$napi_dir" --rebuild engine-addon || return $?
	engine_debug_artifact "$output/serakki-engine.node" "$llvm" "$node_root" "$before" || return $?
	after=$(engine_build_fingerprint "$output/build-inputs.after.json" "$sdk" "$llvm" "$node_root" "$resource" "$linker" native "${inputs[@]}") || return $?
	[[ "$before" == "$after" ]]
)
