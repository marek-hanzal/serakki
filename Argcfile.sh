#!/usr/bin/env bash

set -euo pipefail

if [[ "${SERAKKI_MISE_ACTIVE:-}" != "1" ]]; then
	if ! command -v mise >/dev/null 2>&1; then
		echo "Serakki repository commands require mise: https://mise.jdx.dev" >&2
		exit 127
	fi
	export SERAKKI_MISE_ACTIVE=1
	exec mise exec -- bash "$0" "$@"
fi

# @describe Serakki repository commands

application_mode() {
	case "${argc_mode:-game}" in
		game|mini) printf '%s\n' "${argc_mode:-game}" ;;
		*) echo 'Expected application mode game or mini.' >&2; return 2 ;;
	esac
}

require_projects() {
	if [[ -z "${argc_project+x}" ]]; then
		echo 'Select game content explicitly with --project <PATH> (repeat for additional games), or use --skip-game.' >&2
		return 2
	fi
	if [[ "$1" == mini && ${#argc_project[@]} != 1 ]]; then
		echo 'A Mini distribution accepts only its default game.' >&2
		return 2
	fi
}

run_repo_utils() {
	tsx src/serakki-utils/serakki-utils.ts "$@"
}

bundled_game_directory() {
	if [[ ! -f .out/desktop/game/default/pack.json ]]; then
		echo "Expected a staged default game directory." >&2
		return 1
	fi
	printf '%s\n' .out/desktop/game/default
}

verify_packaged_games() {
	local artifact
	for artifact in .out/desktop/legal/*.md; do
		cmp "$artifact" "$1/../licenses/$(basename -- "$artifact")" || return $?
	done
	diff -rq -x EULA.md -x PRIVACY.md .output/public/licenses "$1/../licenses" || return $?
	diff -rq .out/desktop/game "$1"
}

desktop_version() {
	node -p "require('./package.json').version"
}

clean_desktop() {
	rm -rf .out/desktop
}

native_build_environment() {
	unset SERAKKI_BUILD_TARGET SERAKKI_APP_ORIGIN
}

prepare_native_website() (
	native_build_environment
	prepare_website
)

build_start() (
	native_build_environment
	tsx src/application-build/script/build.ts start "$1" || return $?
	[[ -s .output/public/licenses/THIRD-PARTY-NOTICES.txt ]]
)

build_steam_overlay_surface() {
    if [[ "$(uname -s)" != Darwin ]]; then return 0; fi
    mkdir -p .out/desktop/steam/osx || return $?
    xcrun clang -dynamiclib -fobjc-arc -Wall -Wextra -Werror \
        -arch arm64 -mmacosx-version-min=12.0 \
        -framework Cocoa -framework MetalKit -framework Metal \
        electron/main/SteamOverlayView.m -o .out/desktop/steam/osx/libserakki_overlay.dylib
}

assert_steam_sdk() {
	local root="$1" file
	for file in osx/libsteam_api.dylib win64/steam_api64.dll; do
		if [[ ! -f "$root/$file" || ! -s "$root/$file" ]]; then
			printf 'Missing or empty Steam SDK library: %s/%s. Prepare SDK 1.65 with argc steam-sdk.\n' "$root" "$file" >&2
			return 1
		fi
	done
}

compile_desktop() (
	native_build_environment
	build_start "$1" || return $?
	tsx src/application-build/script/build.ts desktop "$1" || return $?
	node --check .out/desktop/build/main/index.js || return $?
	node --check .out/desktop/build/main/rust-shadow.js || return $?
	mkdir -p .out/desktop/legal
	cp EULA.md PRIVACY.md .out/desktop/legal/
	rm -rf .out/desktop/steam
	mkdir -p .out/desktop/steam
	if [[ -d .steam/sdk/redistributable_bin ]]; then
		cp -R .steam/sdk/redistributable_bin/. .out/desktop/steam/ || return $?
	fi
    build_steam_overlay_surface
)

build_desktop() {
	prepare_native_website || return $?
	compile_desktop "$1"
}

stage_game_directories() (
	local runner="$1" silent="${2:-0}" project source previous
	local -a build_arguments build_command selected
	build_command=(node .out/desktop/build/main/cli/serakki.js)
	if [[ "$runner" == source ]]; then build_command=(tsx src/serakki-cli/serakki.ts); fi
	# Preparation failure must not leave a previous distribution ready for packaging.
	rm -rf .out/desktop/game
	for project in "${argc_project[@]}"; do
		source=$(cd "$project" && pwd -P) || return $?
		for previous in "${selected[@]:-}"; do
			if [[ "$source" == "$previous" ]]; then
				echo "Duplicate project selection: $project" >&2
				return 2
			fi
		done
		selected+=("$source")
	done
	for project in "${argc_project[@]}"; do
		build_arguments=(game build --project "$project")
		if [[ "$silent" == 1 ]]; then build_arguments+=(--silent); fi
		"${build_command[@]}" "${build_arguments[@]}" || return $?
	done
	stage_built_game_directories "${argc_project[@]}"
)

# Only the current release recipe passes already built projects between its editions.
stage_built_game_directories() (
	local project source
	local -a sources=() stage_arguments
	rm -rf .out/desktop/game || return $?
	for project in "$@"; do
		source="$project/build"
		if [[ ! -f "$source/pack.json" ]]; then
			echo "Expected a built game directory at $source." >&2
			return 1
		fi
		sources+=("$source")
	done
	stage_arguments=(game-directory stage "${sources[0]}" --output .out/desktop/game)
	for source in "${sources[@]:1}"; do stage_arguments+=(--additional "$source"); done
	run_repo_utils "${stage_arguments[@]}"
)

format_check() {
	biome format .
	terraform fmt -check -recursive infra
}

lint_check() {
	biome lint . --max-diagnostics="${argc_max_diagnostics:-20}"
}

dependency_check() {
	depcruise \
		src electron shared test \
		infra/*.mjs infra/app/*.mjs \
		electron.vite.config.ts vite.config.ts vitest.config.ts \
		--output-type err-long
}

verify_macos_application() {
	local application packaged_asar packaged_cli version
	application=$1
	version=$(desktop_version)
	packaged_cli="$application/Contents/Resources/serakki-cli"
	packaged_asar="$application/Contents/Resources/app.asar"
	"$packaged_cli" --version | grep -F "$version" || return $?
	verify_packaged_games "$application/Contents/Resources/game" || return $?
	if grep -aEq '"[^"]+\.js\.map"' "$packaged_asar"; then
		echo "Packaged application contains JavaScript source maps." >&2
		return 1
	fi
}

verify_packaged_native() {
	local resources="$1" platform="$2" architecture="$3" file native
	diff -rq ".out/desktop/rust/${platform}_${architecture}" "$resources/engine" || return $?
	native="node_modules/koffi/build/koffi/${platform}_${architecture}/koffi.node"
	cmp ".out/desktop/koffi/${platform}_${architecture}/koffi.node" "$resources/app.asar.unpacked/$native" || return $?
	for file in .out/desktop/steam/*.dll .out/desktop/steam/*/*.dll \
		.out/desktop/steam/*/*.dylib .out/desktop/steam/*/*.so; do
		[[ -f "$file" ]] || continue
		cmp "$file" "$resources/steam/${file#.out/desktop/steam/}" || return $?
	done
}

export_release_artifacts() (
	local architecture="$1" output="$2" edition=serakki runtime extension artifact destination
	local -a artifacts sources=()
	shift 2
	runtime=$(compiled_desktop_mode) || return $?
	if [[ "$runtime" == mini ]]; then edition=serakki-mini; fi
	shopt -s nullglob
	for extension in "$@"; do
		artifacts=("$output"/*."$extension")
		if [[ "${#artifacts[@]}" != 1 ]] || [[ ! -s "${artifacts[0]}" ]]; then
			printf 'Expected exactly one nonempty %s installer.\n' "$extension" >&2
			return 1
		fi
		sources+=("${artifacts[0]}")
	done
	mkdir -p .out/release
	for artifact in "${sources[@]}"; do
		destination=".out/release/$edition-$architecture.${artifact##*.}"
		if ! { cp "$artifact" "$destination.tmp" && mv -f "$destination.tmp" "$destination"; }; then
			rm -f "$destination.tmp"
			return 1
		fi
		printf 'Prepared artifact: %s\n' "$destination"
	done
)

export_steam_payload() (
	local platform="$1" source="$2" runtime destination pending application
	case "$platform" in
		macos | windows) ;;
		*) echo 'Expected Steam payload platform: macos or windows.' >&2; return 2 ;;
	esac
	runtime=$(compiled_desktop_mode) || return $?
	destination=".out/steam/$runtime/$platform"
	pending="$destination.pending"
	rm -rf "$pending" || return $?
	mkdir -p "$pending" || return $?
	trap 'rm -rf "$pending"' EXIT
	if [[ "$platform" == macos ]]; then
		application="$pending/$(basename -- "$source")"
		cp -a "$source" "$application" || return $?
		# Framework links make recursive diff unreliable; the signed resource seal plus strict verification covers the bundle.
		cmp "$source/Contents/_CodeSignature/CodeResources" "$application/Contents/_CodeSignature/CodeResources" || return $?
		# The accepted DMG submission also notarized this app; Steam needs its own attached ticket.
		xcrun stapler staple "$application" || return $?
		xcrun stapler validate "$application" || return $?
		codesign --verify --deep --strict "$application" || return $?
		spctl --assess --type execute --verbose=2 "$application" || return $?
	else
		cp -a "$source/." "$pending/" || return $?
		diff -rq "$source" "$pending" || return $?
	fi
	rm -rf "$destination" || return $?
	mv "$pending" "$destination" || return $?
	printf 'Prepared Steam payload: %s\n' "$destination"
)

desktop_display_name() {
	if [[ "$1" == mini ]]; then printf '%s\n' 'Serakki Mini'; else printf '%s\n' Serakki; fi
}

run_desktop_packager() {
	local runtime identity display_name argument package_platform
	for argument in "$@"; do
		case "$argument" in
			--mac) package_platform=darwin ;;
			--win) package_platform=win32 ;;
		esac
	done
	[[ -n "${package_platform:-}" ]] || { echo 'Select one packaging platform.' >&2; return 2; }
	runtime=$(compiled_desktop_mode) || return $?
	identity="dev.serakki.$runtime"
	display_name=$(desktop_display_name "$runtime") || return $?
	SERAKKI_PACKAGE_PLATFORM="$package_platform" electron-builder \
		--config electron-builder.yml \
		--config.appId="$identity" \
		--config.productName="$display_name" \
		--config.nsis.shortcutName="$display_name" \
		--config.nsis.uninstallDisplayName="$display_name" \
		"$@"
}

verify_macos_signature() {
	local code="$1" team="$2" hardened="${3:-0}" signature
	codesign --verify --deep --strict "$code" || return $?
	signature=$(codesign --display --verbose=4 "$code" 2>&1) || return $?
	if ! grep -Fxq "TeamIdentifier=$team" <<<"$signature" || ! grep -Eq '^Timestamp=.' <<<"$signature"; then
		echo "Wrong signing team or missing secure timestamp: $code" >&2
		return 1
	fi
	if [[ "$hardened" == 1 ]] && ! grep -Fq '(runtime)' <<<"$signature"; then
		echo "Missing hardened runtime: $code" >&2
		return 1
	fi
}

package_macos_artifacts() {
	local purpose="${1:-build}"
	local output=.out/desktop/release/macos runtime display_name application artifact native evidence
	local team=4PC33M37YA identity='Marek Hanzal (4PC33M37YA)'
	local profile="${APPLE_KEYCHAIN_PROFILE:-serakki-notary}"
	local -a artifacts signing_options=(--config.mac.hardenedRuntime=false --config.forceCodeSigning=false)
	case "$purpose" in
		build) ;;
		release)
			if ! security find-identity -v -p codesigning | grep -Fq "\"Developer ID Application: $identity\""; then
				echo "Missing valid Developer ID Application signing identity: $identity" >&2
				return 1
			fi
			xcrun notarytool history --keychain-profile "$profile" --output-format json >/dev/null || return $?
			signing_options=(
				--config.mac.identity="$identity"
				--config.mac.hardenedRuntime=true
				--config.mac.entitlements=electron/resources/entitlements.mac.plist
				--config.mac.entitlementsInherit=electron/resources/entitlements.mac.inherit.plist
				--config.forceCodeSigning=true
			)
			;;
		*) echo 'Expected macOS packaging purpose: build or release.' >&2; return 2 ;;
	esac
	runtime=$(compiled_desktop_mode) || return $?
	display_name=$(desktop_display_name "$runtime") || return $?
	application="$output/mac-arm64/$display_name.app"
	CSC_IDENTITY_AUTO_DISCOVERY=false run_desktop_packager \
		--config.directories.output="$output" \
		--config.mac.notarize=false \
		"${signing_options[@]}" \
		--mac \
		--arm64 \
		--publish never || return $?
	verify_macos_application "$application" || return $?
	if [[ "$purpose" == build ]]; then
		export_release_artifacts arm64 "$output" dmg
		return $?
	fi
	evidence=".out/notarization/$runtime"
	mkdir -p "$evidence" || return $?
	verify_macos_signature "$application" "$team" 1 || return $?
	for native in "$application/Contents/Resources/app.asar.unpacked/node_modules/koffi/build/koffi/darwin_arm64/koffi.node" \
		"$application/Contents/Resources/engine/serakki-engine.node" \
		"$application/Contents/Resources/steam"/*/*.dylib; do
		[[ -f "$native" ]] || continue
		verify_macos_signature "$native" "$team" || return $?
	done
	shopt -s nullglob
	artifacts=("$output"/*.dmg)
	if [[ "${#artifacts[@]}" != 1 ]]; then echo 'Expected exactly one macOS DMG.' >&2; return 1; fi
	artifact=${artifacts[0]}
	codesign --sign "Developer ID Application: $identity" --timestamp --identifier "dev.serakki.$runtime.dmg" "$artifact" || return $?
	verify_macos_signature "$artifact" "$team" || return $?
	# The DMG is the distributed outer container; one ticket also covers its nested application.
	xcrun notarytool submit "$artifact" --keychain-profile "$profile" --wait --output-format json >"$evidence/submission.json" || return $?
	xcrun notarytool log "$(jq -er '.id' "$evidence/submission.json")" --keychain-profile "$profile" "$evidence/log.json" || return $?
	if ! jq -e '.status == "Accepted"' "$evidence/submission.json" >/dev/null; then
		echo "Apple rejected the DMG; inspect $evidence/log.json." >&2
		return 1
	fi
	xcrun stapler staple "$artifact" || return $?
	xcrun stapler validate "$artifact" || return $?
	spctl --assess --type open --context context:primary-signature --verbose=2 "$artifact" || return $?
	spctl --assess --type execute --verbose=2 "$application" || return $?
	shasum -a 256 "$artifact" >"$evidence/artifact.sha256" || return $?
	export_steam_payload macos "$application" || return $?
	export_release_artifacts arm64 "$output" dmg
}

package_windows_artifacts() {
	local purpose="${1:-build}" output=.out/desktop/release/windows
	bundled_game_directory >/dev/null
	ELECTRON_BUILDER_COMPRESSION_LEVEL=1 run_desktop_packager \
		--config.directories.output="$output" \
		--win \
		--x64 \
		--publish never || return $?
	verify_packaged_games "$output/win-unpacked/resources/game" || return $?
	if [[ "$purpose" == release ]]; then export_steam_payload windows "$output/win-unpacked" || return $?; fi
	export_release_artifacts x64 "$output" exe
}

# @cmd Install exact JavaScript dependencies and available host provider releases
install() {
	npm ci || return $?
	if _infra_provider_platform >/dev/null 2>&1; then
		infra-provider-install
	else
		echo 'JavaScript dependencies installed; Terraform provider releases support macOS arm64/amd64 and Linux amd64.'
	fi
}

# @cmd Add exact production dependencies and update the lockfile
# @arg packages+ Dependency packages
add() {
	npm install --save-exact "${argc_packages[@]}"
}

# @cmd Add exact development dependencies and update the lockfile
# @arg packages+ Dependency packages
add-dev() {
	npm install --save-dev --save-exact "${argc_packages[@]}"
}

# @cmd Refresh selected dependencies within their declared version ranges
# @arg packages+ Dependency packages
update() {
	npm update "${argc_packages[@]}"
}

# @cmd Remove JavaScript dependencies and update the lockfile
# @arg packages+ Dependency packages
remove() {
	npm uninstall "${argc_packages[@]}"
}

# @cmd Run repository-only Serakki utilities
# @arg arguments~ Arguments passed to serakki-utils
utils() {
	if [[ "${1:-}" == -- ]]; then
		shift
	fi
	run_repo_utils "$@"
}

# @cmd Run the fixed engine benchmark matrix and replace benchmark/engine.md
benchmark() {
	run_repo_utils repository engine-benchmark --repository .
}

run_engine_cpp() (
	cd engine-cpp
	mise exec -- "$@"
)

# @cmd Prepare the pinned macOS arm64 C++ compiler, formatter and static analyzer
cpp-setup() {
	mise trust engine-cpp/mise.toml || return $?
	# Installing native tools must not reinstall JavaScript through the root install hook.
	(cd engine-cpp && MISE_NO_HOOKS=1 mise install github:llvm/llvm-project)
}

cpp_build_fingerprint() {
	local manifest="$1" sdk="$2" llvm="$3" node_root="$4" resource="$5" linker="$6"
	"$node_root/bin/node" --input-type=module - "$manifest" "$sdk" "$llvm" "$node_root" "$resource" "$linker" <<'JS'
import { createHash } from "node:crypto";
import { createReadStream } from "node:fs";
import { readdir, writeFile } from "node:fs/promises";
import { relative, resolve } from "node:path";

const [manifest, sdk, llvm, nodeRoot, resource, linker] = process.argv.slice(2);
const root = process.cwd();
const files = new Set();
const collect = async (directory, accept = () => true) => {
  for (const entry of await readdir(directory, { withFileTypes: true })) {
    const path = resolve(directory, entry.name);
    if (entry.isDirectory()) await collect(path, accept);
    else if (entry.isFile() && accept(path)) files.add(path);
  }
};
for (const directory of ["engine-cpp/src", "engine-cpp/native-addon", "test/engine-cpp"])
  await collect(resolve(root, directory), path => /\.(?:cpp|hpp)$/.test(path));
await collect(resolve(root, "engine-cpp/vendor"));
await collect(resolve(root, "test/engine-rust"), path => path.endsWith(".json"));
await collect(resolve(sdk, "usr/include/c++/v1"));
await collect(resolve(nodeRoot, "include/node"));
await collect(resource);
for (const file of ["Argcfile.sh", "mise.toml", "engine-cpp/mise.toml", "engine-cpp/.clang-format", "engine-cpp/.clang-tidy"])
  files.add(resolve(root, file));
for (const path of [resolve(sdk, "SDKSettings.json"), resolve(llvm, "bin/clang++"), resolve(llvm, "bin/llvm-ar"),
  resolve(llvm, "bin/dsymutil"), resolve(llvm, "bin/llvm-dwarfdump"),
  resolve(llvm, "lib/libLTO.dylib"), "/usr/bin/ld", linker, process.execPath])
  files.add(path);
const combined = createHash("sha256");
combined.update(JSON.stringify({
  node: process.versions, platform: process.platform, architecture: process.arch,
  cppLto: process.env.SERAKKI_CPP_LTO || "thin",
  compilerEnvironment: Object.fromEntries(["CPATH", "C_INCLUDE_PATH", "CPLUS_INCLUDE_PATH", "SDKROOT", "DEVELOPER_DIR", "MACOSX_DEPLOYMENT_TARGET", "CCC_OVERRIDE_OPTIONS"]
    .map(key => [key, process.env[key] ?? ""]))
}));
const entries = [];
for (const path of [...files].sort()) {
  const hash = createHash("sha256");
  for await (const chunk of createReadStream(path)) hash.update(chunk);
  const sha256 = hash.digest("hex");
  const name = path.startsWith(`${root}/`) ? relative(root, path) : path;
  entries.push({ path: name, sha256 });
  combined.update(name).update("\0").update(sha256).update("\0");
}
const sha256 = combined.digest("hex");
await writeFile(manifest, JSON.stringify({ sha256, files: entries }, null, 2) + "\n");
process.stdout.write(sha256 + "\n");
JS
}

cpp_debug_artifact() {
	local binary="$1" llvm="$2" node_root="$3" input_hash="$4"
	# Link DWARF while every object still exists, before publishing or cleaning the candidate.
	"$llvm/bin/dsymutil" --num-threads 1 "$binary" -o "$binary.dSYM" >"$binary.dsymutil.log" 2>&1 || {
		cat "$binary.dsymutil.log" >&2; return 1;
	}
	if rg -n 'warning:|error:' "$binary.dsymutil.log" >&2; then
		echo 'C++ source debug information was incomplete; candidate artifacts were not published.' >&2; return 1
	fi
	"$llvm/bin/llvm-dwarfdump" --uuid "$binary" "$binary.dSYM" >"$binary.debug-uuid.txt" || return $?
	"$llvm/bin/llvm-dwarfdump" --show-section-sizes "$binary.dSYM" >"$binary.debug-sections.txt" || return $?
	"$node_root/bin/node" --input-type=module - "$binary" "$input_hash" <<'JS'
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { createReadStream } from "node:fs";
import { readdir, readFile, writeFile } from "node:fs/promises";
import { basename, dirname, join } from "node:path";

const [binary, buildInputSha256] = process.argv.slice(2);
const name = basename(binary);
const uuids = [...(await readFile(`${binary}.debug-uuid.txt`, "utf8")).matchAll(/^UUID: ([0-9A-F-]+) \(arm64\) /gm)];
assert.equal(uuids.length, 2, "Expected one arm64 binary and one dSYM UUID");
assert.equal(uuids[0][1], uuids[1][1], "Native artifact and dSYM UUIDs differ");
const sections = await readFile(`${binary}.debug-sections.txt`, "utf8");
const sectionBytes = section => {
  const match = sections.match(new RegExp(`^${section}\\s+(\\d+)`, "m"));
  assert.ok(match && Number(match[1]) > 0, `Missing ${section}`);
  return Number(match[1]);
};
const hash = async path => {
  const result = createHash("sha256");
  for await (const chunk of createReadStream(path)) result.update(chunk);
  return result.digest("hex");
};
const collect = async (directory, prefix = "") => {
  const files = [];
  for (const entry of (await readdir(directory, { withFileTypes: true })).sort((a, b) => a.name < b.name ? -1 : Number(a.name > b.name))) {
    const path = join(directory, entry.name), name = join(prefix, entry.name);
    if (entry.isDirectory()) files.push(...await collect(path, name));
    else if (entry.isFile()) files.push({ path: name, sha256: await hash(path) });
  }
  return files;
};
const lto = process.env.SERAKKI_CPP_LTO || "thin";
const ltoObjects = lto === "thin" ? await collect(join(dirname(binary), "lto"), "lto") : [];
assert.ok(lto !== "thin" || ltoObjects.length > 0, "ThinLTO backend objects were not retained");
await writeFile(`${binary}.debug.json`, JSON.stringify({
  buildInputSha256, cppLto: lto,
  artifact: { path: name, sha256: await hash(binary), uuid: uuids[0][1] },
  dsym: { path: `${name}.dSYM`, uuid: uuids[1][1], debugInfoBytes: sectionBytes("__debug_info"),
    debugLineBytes: sectionBytes("__debug_line"), files: await collect(`${binary}.dSYM`) },
  ltoObjects,
}, null, 2) + "\n");
JS
}

check_cpp_debug_artifact() {
	local manifest="$1" llvm node_root
	llvm=$(cd engine-cpp && mise where github:llvm/llvm-project) || return $?
	node_root=$(mise where node) || return $?
	"$node_root/bin/node" --input-type=module - "$manifest" "$llvm" <<'JS'
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { createReadStream } from "node:fs";
import { readFile } from "node:fs/promises";
import { dirname, join, resolve } from "node:path";

const [manifest, llvm] = process.argv.slice(2);
const output = dirname(resolve(manifest));
const hash = async path => {
  const result = createHash("sha256");
  for await (const chunk of createReadStream(path)) result.update(chunk);
  return result.digest("hex");
};
const original = await hash(manifest);
const expected = JSON.parse(await readFile(manifest, "utf8"));
const artifact = join(output, expected.artifact.path), dsym = join(output, expected.dsym.path);
assert.equal(await hash(artifact), expected.artifact.sha256, "Native artifact hash differs");
for (const file of expected.dsym.files)
  assert.equal(await hash(join(dsym, file.path)), file.sha256, `dSYM file differs: ${file.path}`);
for (const file of expected.ltoObjects)
  assert.equal(await hash(join(output, file.path)), file.sha256, `Retained LTO object differs: ${file.path}`);
const uuids = [...execFileSync(join(llvm, "bin/llvm-dwarfdump"), ["--uuid", artifact, dsym], { encoding: "utf8" })
  .matchAll(/^UUID: ([0-9A-F-]+) \(arm64\) /gm)];
assert.equal(uuids.length, 2, "Expected one arm64 native image and one dSYM");
assert.equal(uuids[0][1], uuids[1][1], "Native artifact and dSYM UUIDs differ");
assert.equal(uuids[0][1], expected.artifact.uuid, "Manifest native UUID differs");
assert.equal(uuids[1][1], expected.dsym.uuid, "Manifest dSYM UUID differs");
for (const name of ["build-inputs.before.json", "build-inputs.after.json"])
  assert.equal(JSON.parse(await readFile(join(output, name), "utf8")).sha256, expected.buildInputSha256, "Build input provenance differs");
assert.equal(await hash(manifest), original, "Debug manifest changed during validation");
console.log(JSON.stringify({ valid: true, manifest, artifactSha256: expected.artifact.sha256,
  uuid: uuids[0][1], ltoObjects: expected.ltoObjects.length }));
JS
}

build_cpp_core() (
	local variant="$1" root="$PWD" output="$PWD/.out/engine-cpp/$1" source object relative sdk llvm node_root resource linker before after cpp_build_lock
	[[ "$(uname -s)" == Darwin && "$(uname -m)" == arm64 ]] || {
		echo 'The initial C++ build targets macOS arm64.' >&2; return 2;
	}
	sdk=$(xcrun --sdk macosx --show-sdk-path) || return $?
	llvm=$(cd engine-cpp && mise where github:llvm/llvm-project) || return $?
	node_root=$(mise where node) || return $?
	resource=$(run_engine_cpp clang++ -print-resource-dir) || return $?
	linker=$(xcrun --find ld) || return $?
	local -a flags=(-std=c++23 -g -fPIC -fno-omit-frame-pointer -ffp-contract=off -Wall -Wextra -Wpedantic -Werror
		-Wconversion -Wsign-conversion -Wshadow -Wnon-virtual-dtor -Wold-style-cast
		-Woverloaded-virtual -Wnull-dereference -isysroot "$sdk" -nostdinc++
		-isystem "$sdk/usr/include/c++/v1" -I "$root/engine-cpp/src"
		-isystem "$root/engine-cpp/vendor")
	case "${SERAKKI_CPP_LTO:-thin}" in
		off) ;;
		thin) flags+=(-flto=thin) ;;
		*) echo 'SERAKKI_CPP_LTO must be off or thin.' >&2; return 2 ;;
	esac
	case "$variant" in
		release) flags+=(-O3 -DNDEBUG) ;;
		sanitize) flags+=(-O1 -fsanitize=address,undefined -fno-sanitize-recover=all) ;;
		*) echo 'Expected C++ variant: release or sanitize.' >&2; return 2 ;;
	esac
	mkdir -p "$output/objects" || return $?
	cpp_build_lock="$output/.build-lock"
	mkdir "$cpp_build_lock" 2>/dev/null || {
		echo "A C++ $variant build already owns this output directory." >&2; return 2;
	}
	trap 'cpp_build_exit=$?; rm -f "$output/libserakki-engine.tmp.a"; rm -rf "$output/.link"; rmdir "$cpp_build_lock"; exit "$cpp_build_exit"' EXIT
	rm -rf "$output/.link" || return $?
	mkdir -p "$output/.link" || return $?
	before=$(cpp_build_fingerprint "$output/.link/build-inputs.before.json" "$sdk" "$llvm" "$node_root" "$resource" "$linker") || return $?
	local -a objects=() tests=()
	while IFS= read -r source; do
		relative="${source#engine-cpp/src/}"
		object="$output/objects/${relative//\//.}.o"
		run_engine_cpp clang++ "${flags[@]}" -c "$root/$source" -o "$object" || return $?
		objects+=("$object")
	done < <(rg --files engine-cpp/src -g '*.cpp' | sort)
	rm -f "$output/libserakki-engine.tmp.a" || return $?
	run_engine_cpp llvm-ar rcs "$output/libserakki-engine.tmp.a" "${objects[@]}" || return $?
	while IFS= read -r source; do
		relative="${source#test/engine-cpp/}"
		object="$output/objects/test.${relative//\//.}.o"
		run_engine_cpp clang++ "${flags[@]}" -c "$root/$source" -o "$object" || return $?
		tests+=("$object")
	done < <(rg --files test/engine-cpp -g '*.cpp' | sort)
	if [[ "${SERAKKI_CPP_LTO:-thin}" == thin ]]; then flags+=(-Wl,-object_path_lto,"$output/.link/lto"); fi
	# SDK headers and the macOS runtime form one ABI pair, including PMR exception unwinding.
	run_engine_cpp clang++ "${flags[@]}" "${tests[@]}" "$output/libserakki-engine.tmp.a" -o "$output/.link/engine-tests" || return $?
	cpp_debug_artifact "$output/.link/engine-tests" "$llvm" "$node_root" "$before" || return $?
	after=$(cpp_build_fingerprint "$output/.link/build-inputs.after.json" "$sdk" "$llvm" "$node_root" "$resource" "$linker") || return $?
	[[ "$before" == "$after" ]] || {
		echo 'C++ build inputs changed during compilation; candidate artifacts were not published.' >&2; return 1;
	}
	check_cpp_debug_artifact "$output/.link/engine-tests.debug.json" || return $?
	rm -rf "$output/lto" || return $?
	if [[ -d "$output/.link/lto" ]]; then mv "$output/.link/lto" "$output/lto" || return $?; fi
	mv "$output/libserakki-engine.tmp.a" "$output/libserakki-engine.a" || return $?
	rm -rf "$output/engine-tests.dSYM" || return $?
	mv "$output/.link/engine-tests.dSYM" "$output/engine-tests.dSYM" || return $?
	mv "$output/.link/engine-tests" "$output/engine-tests" || return $?
	mv "$output/.link/build-inputs.before.json" "$output/build-inputs.before.json" || return $?
	mv "$output/.link/build-inputs.after.json" "$output/build-inputs.after.json" || return $?
	mv "$output/.link/engine-tests.debug.json" "$output/engine-tests.debug.json"
)

# @cmd Build the independent C++ core and its native regression executable
# @flag --sanitize Build with AddressSanitizer and UndefinedBehaviorSanitizer
cpp-build() {
	local variant=release
	if [[ "${argc_sanitize:-0}" == 1 ]]; then variant=sanitize; fi
	build_cpp_core "$variant"
}

# @cmd Build and run native C++ regression scenarios
# @flag --sanitize Execute the instrumented memory-safety build
cpp-check() {
	local variant=release
	if [[ "${argc_sanitize:-0}" == 1 ]]; then variant=sanitize; fi
	build_cpp_core "$variant" || return $?
	".out/engine-cpp/$variant/engine-tests"
}

# @cmd Build the host C++ Node-API 8 addon using the pinned local Node headers
# @flag --adapter-only Compile the host boundary without linking the engine
cpp-native-build() (
	local root="$PWD" output="$PWD/.out/engine-cpp/native" sdk llvm node_root resource linker before after cpp_build_lock
	[[ "$(uname -s)" == Darwin && "$(uname -m)" == arm64 ]] || {
		echo 'The initial C++ addon build targets macOS arm64.' >&2; return 2;
	}
	sdk=$(xcrun --sdk macosx --show-sdk-path) || return $?
	llvm=$(cd engine-cpp && mise where github:llvm/llvm-project) || return $?
	node_root=$(mise where node) || return $?
	resource=$(run_engine_cpp clang++ -print-resource-dir) || return $?
	linker=$(xcrun --find ld) || return $?
	mkdir -p "$output" || return $?
	cpp_build_lock="$output/.build-lock"
	mkdir "$cpp_build_lock" 2>/dev/null || {
		echo 'A C++ addon build already owns this output directory.' >&2; return 2;
	}
	trap 'cpp_build_exit=$?; rm -rf "$output/.link"; rmdir "$cpp_build_lock"; exit "$cpp_build_exit"' EXIT
	rm -rf "$output/.link" || return $?
	mkdir -p "$output/.link" || return $?
	before=$(cpp_build_fingerprint "$output/.link/build-inputs.before.json" "$sdk" "$llvm" "$node_root" "$resource" "$linker") || return $?
	if [[ "${argc_adapter_only:-0}" != 1 ]]; then build_cpp_core release || return $?; fi
	local -a flags=(-std=c++23 -O3 -DNDEBUG -g -fPIC -fno-omit-frame-pointer -ffp-contract=off
		-Wall -Wextra -Wpedantic -Werror -Wconversion -Wsign-conversion -Wshadow
		-Wnon-virtual-dtor -Wold-style-cast -Woverloaded-virtual -Wnull-dereference
		-isysroot "$sdk" -nostdinc++ -isystem "$sdk/usr/include/c++/v1"
		-I "$root/engine-cpp/src" -isystem "$root/engine-cpp/vendor"
		-isystem "$node_root/include/node")
	case "${SERAKKI_CPP_LTO:-thin}" in
		off) ;;
		thin) flags+=(-flto=thin) ;;
		*) echo 'SERAKKI_CPP_LTO must be off or thin.' >&2; return 2 ;;
	esac
	run_engine_cpp clang++ "${flags[@]}" -c "$root/engine-cpp/native-addon/addon.cpp" -o "$output/.link/addon.o" || return $?
	if [[ "${argc_adapter_only:-0}" != 1 ]]; then
		if [[ "${SERAKKI_CPP_LTO:-thin}" == thin ]]; then flags+=(-Wl,-object_path_lto,"$output/.link/lto"); fi
		run_engine_cpp clang++ "${flags[@]}" -bundle -undefined dynamic_lookup "$output/.link/addon.o" \
			"$root/.out/engine-cpp/release/libserakki-engine.a" -o "$output/.link/serakki-engine.node" || return $?
		cpp_debug_artifact "$output/.link/serakki-engine.node" "$llvm" "$node_root" "$before" || return $?
	fi
	after=$(cpp_build_fingerprint "$output/.link/build-inputs.after.json" "$sdk" "$llvm" "$node_root" "$resource" "$linker") || return $?
	[[ "$before" == "$after" ]] || {
		echo 'C++ addon inputs changed during compilation; candidate artifacts were not published.' >&2; return 1;
	}
	if [[ "${argc_adapter_only:-0}" != 1 ]]; then
		check_cpp_debug_artifact "$output/.link/serakki-engine.node.debug.json" || return $?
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

# @cmd Verify a frozen native image, matching dSYM and retained LTO objects
# @arg manifest Path to a generated debug manifest
cpp-debug-check() {
	local manifest="${argc_manifest:-.out/engine-cpp/native/serakki-engine.node.debug.json}"
	local output
	output=$(dirname "$manifest") || return $?
	[[ ! -d "$output/.build-lock" ]] || { echo 'A build still owns this debug artifact.' >&2; return 2; }
	check_cpp_debug_artifact "$manifest" || return $?
	[[ ! -d "$output/.build-lock" ]] || { echo 'A build started during debug validation.' >&2; return 2; }
}

# @cmd Resolve native-addon module-relative addresses using a verified frozen dSYM
# @arg manifest! Generated C++ native-addon debug manifest path
# @arg addresses+ Module-relative hexadecimal addresses, for example 0x95ce3
cpp-symbolize() {
	local manifest="${argc_manifest:?}" llvm node_root
	llvm=$(cd engine-cpp && mise where github:llvm/llvm-project) || return $?
	node_root=$(mise where node) || return $?
	"$node_root/bin/node" --input-type=module - "$manifest" "$llvm/bin/llvm-symbolizer" "${argc_addresses[@]}" <<'JS'
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync } from "node:fs";
import { readFile } from "node:fs/promises";
import { basename, dirname, join, resolve } from "node:path";

const [sourceManifest, symbolizer, ...addresses] = process.argv.slice(2);
assert.ok(addresses.length > 0 && addresses.every(value => /^0x[0-9a-fA-F]{1,16}$/.test(value)),
  "Expected module-relative hexadecimal addresses; subtract the recorded image load address from runtime PCs");
const manifest = resolve(sourceManifest), output = dirname(manifest), lock = join(output, ".build-lock");
const raw = await readFile(manifest);
const manifestHashFn = bytes => createHash("sha256").update(bytes).digest("hex");
const original = manifestHashFn(raw);
assert.ok(!existsSync(lock), "A build still owns this debug artifact");
execFileSync("mise", ["exec", "--", "argc", "cpp-debug-check", manifest], { stdio: ["ignore", 2, 2] });
assert.ok(!existsSync(lock), "A build started during debug validation");
assert.equal(manifestHashFn(await readFile(manifest)), original, "Debug manifest changed before lookup");
const debug = JSON.parse(raw.toString("utf8"));
assert.equal(debug.artifact.path, "serakki-engine.node",
  "cpp-symbolize only supports generated native-addon manifests; core executable manifests are unsupported");
const relative = join("Contents", "Resources", "DWARF", basename(debug.artifact.path));
assert.ok(debug.dsym.files.some(file => file.path === relative), "Verified dSYM has no matching DWARF image");
const dwarf = join(output, debug.dsym.path, relative);
execFileSync(symbolizer, ["--obj=" + dwarf, "--relative-address", "--default-arch=arm64", "--no-debuginfod",
  "--inlines", "--demangle", "--addresses", "--pretty-print", ...addresses], { stdio: "inherit" });
assert.ok(!existsSync(lock), "A build started during symbol lookup");
assert.equal(manifestHashFn(await readFile(manifest)), original, "Debug manifest changed during lookup");
JS
}

# @cmd Verify the pinned ThinLTO plugin with the selected Apple linker and SDK libc++
cpp-lto-probe() (
	local root="$PWD" output="$PWD/.out/cpp-quest/lto/probe" sdk llvm
	sdk=$(xcrun --sdk macosx --show-sdk-path) || return $?
	llvm=$(cd engine-cpp && mise where github:llvm/llvm-project) || return $?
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
	run_engine_cpp clang++ -std=c++23 -O3 -g -fno-omit-frame-pointer -ffp-contract=off \
		-flto=thin -isysroot "$sdk" -nostdinc++ -isystem "$sdk/usr/include/c++/v1" -v \
		"$output/value.cpp" "$output/main.cpp" -o "$output/probe" >"$output/link.log" 2>&1 || return $?
	"$output/probe" || return $?
	otool -L "$output/probe" || return $?
	"$llvm/bin/ld64.lld" --version
)

# @cmd Compare current TypeScript and C++ on the shared native engine parity traces
cpp-shadow() {
	cpp-native-build || return $?
	tsc -p engine-rust/tsconfig.json --noEmit --noUnusedLocals --noUnusedParameters || return $?
	SERAKKI_NATIVE_ENGINE_BINDING=cpp tsx engine-rust/shadow-runner.ts
}

# @cmd Compare TypeScript, native Rust and native C++ on the same frozen benchmark matrix
# @flag --prepare-only Freeze common inputs and both artifacts without running timings
# @arg cases~ Optional named scenarios; the full matrix replaces benchmark/engine.md
cpp-benchmark() {
	cpp-native-build || return $?
	rust-build || return $?
	tsc -p engine-rust/tsconfig.json --noEmit --noUnusedLocals --noUnusedParameters || return $?
	local -a args=(--cpp)
	if [[ -n "${argc_prepare_only:-}" ]]; then args+=(--prepare-only); fi
	if [[ -n "${argc_cases+x}" ]]; then args+=("${argc_cases[@]}"); fi
	tsx engine-rust/benchmark-runner.ts "${args[@]}"
}

# @cmd Freeze Ultra input and an existing C++ image with its verified native symbols
# @option --scenario[ultra-64|ultra-64-conditions] Stress scenario (default ultra-64)
# @arg addon Path to a prebuilt native addon (default current C++ build)
cpp-profile-prepare() {
	local addon="${argc_addon:-.out/engine-cpp/native/serakki-engine.node}"
	argc cpp-debug-check "$addon.debug.json" || return $?
	tsc -p engine-rust/tsconfig.json --noEmit --noUnusedLocals --noUnusedParameters || return $?
	SERAKKI_BENCHMARK_CPP_ADDON="$addon" tsx engine-rust/benchmark-runner.ts --cpp-only --prepare-only "${argc_scenario:-ultra-64}"
}

# @cmd Run finite C++ Ultra timing, liveness witness, operation clocks or native CPU sampling
# @option --mode[timing|witness|aggregate|time|counters] Observation mode (default timing)
# @option --steps <NUMBER> Measured steps after 20 warmup steps (default 100)
# @arg run! <PATH> Directory produced by cpp-profile-prepare
cpp-profile() {
	local run_dir profile_mode="${argc_mode:-timing}" steps="${argc_steps:-100}"
	run_dir=$(cd "$argc_run" && pwd) || return $?
	local addon="$run_dir/native/serakki-engine.node" scenario
	local runner="$run_dir/build/benchmark-kernel.mjs" level=off observation=sampled
	case "$profile_mode" in
		timing|time|counters) ;;
		witness) observation=witness ;;
		aggregate) level=aggregate ;;
		*) echo 'Expected timing, witness, aggregate, time or counters.' >&2; return 2 ;;
	esac
	scenario=$(node --input-type=module - "$run_dir" <<'JS'
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import { resolve } from "node:path";
const run = process.argv[2], manifest = JSON.parse(await readFile(resolve(run, "prepared.json"), "utf8"));
const hashFn = async path => createHash("sha256").update(await readFile(resolve(run, path))).digest("hex");
assert.equal(manifest.cases.length, 1, "Expected one prepared Ultra scenario");
const scenario = manifest.cases[0].name;
assert.ok(["ultra-64", "ultra-64-conditions"].includes(scenario), "Unknown Ultra scenario");
assert.equal(await hashFn(`${scenario}.input.json`), manifest.cases[0].hash, "Frozen input drift");
assert.equal(await hashFn("build/benchmark-kernel.mjs"), manifest.bundleHash, "Frozen kernel drift");
assert.equal(await hashFn("build/benchmark-kernel.mjs.map"), manifest.sourceMapHash, "Frozen source map drift");
assert.equal(manifest.native?.path, "native/serakki-engine.node", "Expected C++ profiling preparation");
assert.equal(await hashFn(manifest.native.path), manifest.native.sha256, "Frozen native image drift");
assert.equal(await hashFn(`${manifest.native.path}.debug.json`), manifest.native.debugSha256, "Frozen native manifest drift");
process.stdout.write(scenario);
JS
	) || return $?
	local output="$PWD/.out/engine-cpp/profile/$(date -u +%Y-%m-%dT%H-%M-%SZ)-$scenario-$profile_mode"
	local input="$run_dir/$scenario.input.json"
	argc cpp-debug-check "$addon.debug.json" || return $?
	mkdir -p "$output" || return $?
	local -a artifacts=("$input" "$runner" "$runner.map" "$addon" "$addon.debug.json" "$run_dir/prepared.json" "$PWD/Argcfile.sh" "$(command -v node)")
	shasum -a 256 "${artifacts[@]}" >"$output/before.sha256" || return $?
	git rev-parse HEAD >"$output/head.txt" || return $?
	git status --short >"$output/dirty.txt" || return $?
	printf '%s\n' "$run_dir" >"$output/source-run.txt" || return $?
	node --version >"$output/node-version.txt" || return $?
	pmset -g batt >"$output/power-before.txt" || return $?
	printf 'C++ Ultra profile (%s): %s\n' "$profile_mode" "$output" >&2
	local -a command=("$(command -v node)" "$runner" profile "$input" "$output/result.json" "$addon" command "$steps" "$level" "$observation")
	printf '%q ' "${command[@]}" >"$output/command.txt" || return $?
	if [[ "$profile_mode" == time || "$profile_mode" == counters ]]; then
		local xctrace template='Time Profiler'
		if [[ "$profile_mode" == counters ]]; then template='CPU Counters'; fi
		xctrace=$(xcrun --find xctrace) || return $?
		NODE_ENV=production "$xctrace" record --template "$template" --output "$output/raw.trace" --time-limit 1200s \
			--target-stdout "$output/target.stdout.log" --launch -- "${command[@]}" >"$output/record.log" 2>&1 || return $?
		[[ -s "$output/result.json" ]] || { echo 'Profiler stopped before the finite run completed.' >&2; return 1; }
		"$xctrace" symbolicate --input "$output/raw.trace" --output "$output/symbolicated.trace" --dsym "$addon.dSYM" >"$output/symbolicate.log" 2>&1 || return $?
		"$xctrace" export --input "$output/symbolicated.trace" --output "$output/toc.xml" --toc >"$output/toc.log" 2>&1 || return $?
		if [[ "$profile_mode" == time ]]; then
			"$xctrace" export --input "$output/symbolicated.trace" --output "$output/time-profile.xml" --xpath '/trace-toc/run[@number="1"]/data/table[@schema="time-profile"]' >"$output/export.log" 2>&1 || return $?
		fi
	else
		NODE_ENV=production "${command[@]}" >"$output/target.stdout.log" 2>"$output/target.stderr.log" || return $?
	fi
	argc cpp-debug-check "$addon.debug.json" || return $?
	shasum -a 256 "${artifacts[@]}" >"$output/after.sha256" || return $?
	cmp "$output/before.sha256" "$output/after.sha256"
}

# @cmd Measure one frozen prebuilt LTO experiment variant on the common small-world case
# @arg variant[off|thin] Prebuilt C++ variant (default thin)
cpp-lto-benchmark() (
	local mode="${argc_variant:-thin}" root="$PWD" sdk llvm node_root resource linker expected actual artifact_hash
	case "$mode" in off|thin) ;; *) echo 'Expected off or thin.' >&2; return 2 ;; esac
	local staged="$root/.out/cpp-quest/lto/$mode" output="$root/.out/engine-cpp/native"
	[[ -f "$staged/serakki-engine.node" && -f "$root/.out/engine-rust/native/serakki-engine.node" ]] || {
		echo 'Build and freeze both native artifacts before the quiet measurement window.' >&2; return 2;
	}
	sdk=$(xcrun --sdk macosx --show-sdk-path) || return $?
	llvm=$(cd engine-cpp && mise where github:llvm/llvm-project) || return $?
	node_root=$(mise where node) || return $?
	resource=$(run_engine_cpp clang++ -print-resource-dir) || return $?
	linker=$(xcrun --find ld) || return $?
	expected=$(jq -er '.sha256' "$staged/build-inputs.after.json") || return $?
	actual=$(SERAKKI_CPP_LTO="$mode" cpp_build_fingerprint "$staged/benchmark-inputs.json" "$sdk" "$llvm" "$node_root" "$resource" "$linker") || return $?
	[[ "$expected" == "$actual" ]] || { echo 'Staged LTO experiment inputs are stale.' >&2; return 1; }
	expected=$(jq -er '.sha256' "$staged/artifact.json") || return $?
	artifact_hash=$(shasum -a 256 "$staged/serakki-engine.node") || return $?
	[[ "$expected" == "${artifact_hash%% *}" ]] || { echo 'Staged LTO artifact changed.' >&2; return 1; }
	cp -c "$staged/serakki-engine.node" "$output/serakki-engine.staged.node" || return $?
	mv "$output/serakki-engine.staged.node" "$output/serakki-engine.node" || return $?
	cp "$staged/build-inputs.before.json" "$output/build-inputs.before.json" || return $?
	cp "$staged/build-inputs.after.json" "$output/build-inputs.after.json" || return $?
	tsx engine-rust/benchmark-runner.ts --cpp small-world
)

# @cmd Format only authored C++ source and native tests
cpp-format() {
	local source
	while IFS= read -r source; do
		run_engine_cpp clang-format --style="file:$PWD/engine-cpp/.clang-format" -i "$PWD/$source" || return $?
	done < <(rg --files engine-cpp/src engine-cpp/native-addon test/engine-cpp -g '*.cpp' -g '*.hpp' | sort)
}

# @cmd Check authored C++ formatting, defects, portability and performance diagnostics
cpp-lint() {
	local source sdk node_root result=0 root="$PWD"
	sdk=$(xcrun --sdk macosx --show-sdk-path) || return $?
	node_root=$(mise where node) || return $?
	run_engine_cpp clang-tidy --config-file="$root/engine-cpp/.clang-tidy" --verify-config || return $?
	while IFS= read -r source; do
		run_engine_cpp clang-format --style="file:$root/engine-cpp/.clang-format" --dry-run --Werror "$root/$source" || result=1
		if [[ "$source" == *.cpp ]]; then
			run_engine_cpp clang-tidy --config-file="$root/engine-cpp/.clang-tidy" --quiet "$root/$source" -- \
				-std=c++23 -ffp-contract=off -isysroot "$sdk" -nostdinc++ -isystem "$sdk/usr/include/c++/v1" \
				-I "$root/engine-cpp/src" -isystem "$root/engine-cpp/vendor" -isystem "$node_root/include/node" || result=1
		fi
	done < <(rg --files engine-cpp/src engine-cpp/native-addon test/engine-cpp -g '*.cpp' -g '*.hpp' | sort)
	return "$result"
}

# Independent engine-next build ownership. Compiler, JSON vendor and debug-pair
# verification are shared tooling; no original engine source/object enters these targets.
next_boost_directory() {
	printf '%s/.out/engine-next/dependencies/boost-1.92.0\n' "$PWD"
}

# @cmd Prepare pinned compiler and the exact Boost Unordered header closure for macOS arm64
# @option --archive <PATH> Reuse this official Boost archive after checksum verification
next-setup() (
	[[ "$(uname -s)" == Darwin && "$(uname -m)" == arm64 ]] || {
		echo 'The independent engine-next dependencies target macOS arm64.' >&2; return 2;
	}
	cpp-setup || return $?
	local sdk llvm node_root
	sdk=$(xcrun --sdk macosx --show-sdk-path) || return $?
	llvm=$(cd engine-cpp && mise where github:llvm/llvm-project) || return $?
	node_root=$(mise where node) || return $?
	"$node_root/bin/node" --input-type=module - "$sdk" "$llvm" "${argc_archive:-}" <<'JS'
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { createReadStream } from "node:fs";
import { access, copyFile, lstat, mkdir, mkdtemp, readFile, rename, rm, writeFile } from "node:fs/promises";
import { dirname, isAbsolute, relative, resolve, sep } from "node:path";

const [sdk, llvm, localArchive] = process.argv.slice(2);
const root = process.cwd();
const pin = JSON.parse(await readFile("engine-next/dependencies.json", "utf8")).boost;
const dependencies = resolve(root, ".out/engine-next/dependencies");
const destination = resolve(dependencies, `boost-${pin.version}`);
const compiler = resolve(llvm, "bin/clang++");
for (const name of ["CPATH", "C_INCLUDE_PATH", "CPLUS_INCLUDE_PATH", "CCC_OVERRIDE_OPTIONS"])
  assert(!process.env[name], `Unset ${name}: engine-next does not admit ambient include/flag overrides`);
const hash = async path => {
  const digest = createHash("sha256");
  for await (const chunk of createReadStream(path)) digest.update(chunk);
  return digest.digest("hex");
};
await mkdir(dependencies, { recursive: true });
const lock = resolve(dependencies, ".setup-lock");
await mkdir(lock).catch(() => { throw new Error("Another engine-next dependency setup owns .setup-lock"); });
let stage;
try {
  stage = await mkdtemp(resolve(dependencies, ".boost-prepare-"));
  const archive = localArchive ? resolve(root, localArchive) : resolve(dependencies, `${pin.archiveRoot}.tar.bz2`);
  if (!localArchive) {
    let cached = true;
    try { await access(archive); } catch (cause) { if (cause.code !== "ENOENT") throw cause; cached = false; }
    if (!cached) {
      const download = resolve(stage, "archive.tar.bz2");
      execFileSync("curl", ["--fail", "--location", "--proto", "=https", "--proto-redir", "=https",
        "--tlsv1.2", "--retry", "2", "--output", download, pin.archiveUrl], { stdio: "inherit" });
      assert.equal(await hash(download), pin.archiveSha256, "Official Boost archive checksum mismatch");
      await rename(download, archive);
    }
  }
  assert.equal(await hash(archive), pin.archiveSha256, "Boost archive checksum mismatch; archive was not extracted");
  execFileSync("tar", ["-xjf", archive, "-C", stage, `${pin.archiveRoot}/boost`, `${pin.archiveRoot}/${pin.license}`],
    { stdio: "inherit" });
  assert.equal(await hash(archive), pin.archiveSha256, "Boost archive changed during extraction");
  const extracted = resolve(stage, pin.archiveRoot);
  const headers = new Set();
  const inputs = new Set([compiler, resolve(sdk, "SDKSettings.json")]);
  const common = ["-std=c++23", "-arch", "arm64", "-g", "-fPIC", "-fno-omit-frame-pointer", "-ffp-contract=off", "-isysroot", sdk,
    "-nostdinc++", "-isystem", resolve(sdk, "usr/include/c++/v1"), "-isystem", extracted];
  const profiles = [["-O3", "-DNDEBUG"], ["-O1", "-fsanitize=address,undefined", "-fno-sanitize-recover=all"]];
  const source = pin.headers.map(header => `#include <${header}>`).join("\n") + "\n";
  for (const profile of profiles) {
    const output = execFileSync(compiler, [...common, ...profile, "-M", "-MT", "boost", "-x", "c++", "-"],
      { input: source, encoding: "utf8", maxBuffer: 4 * 1024 * 1024 });
    const flat = output.replace(/\\\r?\n/g, "");
    const tokens = flat.slice(flat.indexOf(":") + 1).match(/(?:\\.|[^\s])+/g) ?? [];
    for (const token of tokens) {
      const path = token.replace(/\\(.)/gs, "$1").replace(/\$\$/g, "$");
      if (path === "-" || path === "<stdin>") continue;
      assert(isAbsolute(path), `Unexpected relative compiler dependency: ${path}`);
      if (path.startsWith(`${extracted}${sep}`)) headers.add(relative(extracted, path));
      else {
        assert(!path.includes(`${sep}boost${sep}`), `Unbound Boost dependency: ${path}`);
        inputs.add(path);
      }
    }
  }
  for (const header of pin.headers) assert(headers.has(header), `Compiler omitted declared Boost header: ${header}`);
  const prepared = resolve(stage, "prepared");
  const files = [];
  for (const path of [...headers].sort()) {
    assert(path.startsWith("boost/"), `Unexpected Boost header path: ${path}`);
    const sourcePath = resolve(extracted, path);
    assert((await lstat(sourcePath)).isFile(), `Boost header is not an ordinary file: ${path}`);
    const target = resolve(prepared, "include", path);
    await mkdir(dirname(target), { recursive: true });
    await copyFile(sourcePath, target);
    files.push({ path: `include/${path}`, sha256: await hash(target) });
  }
  await copyFile(resolve(extracted, pin.license), resolve(prepared, pin.license));
  files.push({ path: pin.license, sha256: await hash(resolve(prepared, pin.license)) });
  const externalInputs = [];
  for (const path of [...inputs].sort()) externalInputs.push({ path, sha256: await hash(path) });
  await writeFile(resolve(prepared, "prepared.json"), JSON.stringify({
    schema: 1, pin, platform: process.platform, architecture: process.arch, compiler, sdk,
    deploymentTarget: process.env.MACOSX_DEPLOYMENT_TARGET ?? "",
    profiles, files, externalInputs
  }, null, 2) + "\n");
  // Preparation is a deliberate separate operation, never an implicit build-time fetch.
  await rm(destination, { recursive: true, force: true });
  await rename(prepared, destination);
  process.stdout.write(`Prepared ${headers.size} Boost headers and ${pin.license}: ${destination}/include\n`);
} finally {
  if (stage) await rm(stage, { recursive: true, force: true });
  await rm(lock, { recursive: true, force: true });
}
JS
)

next_build_fingerprint() {
	local manifest="$1" sdk="$2" llvm="$3" node_root="$4" resource="$5" linker="$6" variant="$7"
	"$node_root/bin/node" --input-type=module - "$manifest" "$sdk" "$llvm" "$node_root" "$resource" "$linker" "$variant" <<'JS'
import { createHash } from "node:crypto";
import { createReadStream } from "node:fs";
import { readFile, readdir, writeFile } from "node:fs/promises";
import { relative, resolve } from "node:path";

const [manifest, sdk, llvm, nodeRoot, resource, linker, variant] = process.argv.slice(2);
const root = process.cwd();
const files = new Set();
const expected = new Map();
const collect = async (directory, accept = () => true) => {
  for (const entry of await readdir(directory, { withFileTypes: true })) {
    const path = resolve(directory, entry.name);
    if (entry.isDirectory()) await collect(path, accept);
    else if (entry.isFile() && accept(path)) files.add(path);
  }
};
for (const name of ["CPATH", "C_INCLUDE_PATH", "CPLUS_INCLUDE_PATH", "CCC_OVERRIDE_OPTIONS"])
  if (process.env[name]) throw new Error(`Unset ${name}: engine-next does not admit ambient include/flag overrides`);
const pinPath = resolve(root, "engine-next/dependencies.json");
const pin = JSON.parse(await readFile(pinPath, "utf8")).boost;
const boost = resolve(root, `.out/engine-next/dependencies/boost-${pin.version}`);
let prepared;
try { prepared = JSON.parse(await readFile(resolve(boost, "prepared.json"), "utf8")); }
catch (cause) { throw new Error("Run argc next-setup to prepare the pinned Boost headers", { cause }); }
if (prepared.schema !== 1 || JSON.stringify(prepared.pin) !== JSON.stringify(pin) || prepared.compiler !== resolve(llvm, "bin/clang++") ||
    prepared.sdk !== sdk || prepared.platform !== process.platform || prepared.architecture !== process.arch ||
    prepared.deploymentTarget !== (process.env.MACOSX_DEPLOYMENT_TARGET ?? ""))
  throw new Error("Boost preparation differs from this pin/toolchain/target; run argc next-setup");
const installed = new Set([resolve(boost, "prepared.json")]);
for (const input of prepared.files) {
  const path = resolve(boost, input.path);
  if (!path.startsWith(`${boost}/`)) throw new Error(`Invalid prepared Boost path: ${input.path}`);
  installed.add(path);
  expected.set(path, input.sha256);
}
const collectBoost = async directory => {
  for (const entry of await readdir(directory, { withFileTypes: true })) {
    const path = resolve(directory, entry.name);
    if (entry.isDirectory()) await collectBoost(path);
    else if (entry.isFile() && installed.delete(path)) files.add(path);
    else throw new Error(`Unbound Boost file or link: ${path}; run argc next-setup`);
  }
};
await collectBoost(boost);
if (installed.size) throw new Error("Prepared Boost headers are missing; run argc next-setup");
for (const input of prepared.externalInputs) {
  files.add(input.path);
  expected.set(input.path, input.sha256);
}
files.add(pinPath);
for (const directory of ["engine-next/src", "test/engine-next"])
  await collect(resolve(root, directory), path => /\.(?:cpp|hpp|json)$/.test(path));
try {
  await collect(resolve(root, "engine-next/native-addon"), path => /\.(?:cpp|hpp)$/.test(path));
} catch (cause) {
  if (cause?.code !== "ENOENT") throw cause;
}
await collect(resolve(root, "engine-cpp/vendor"));
await collect(resolve(sdk, "usr/include/c++/v1"));
await collect(resolve(nodeRoot, "include/node"));
await collect(resource);
for (const file of ["Argcfile.sh", "mise.toml", "engine-cpp/mise.toml", "engine-cpp/.clang-format", "engine-cpp/.clang-tidy"])
  files.add(resolve(root, file));
for (const path of [resolve(sdk, "SDKSettings.json"), resolve(llvm, "bin/clang++"), resolve(llvm, "bin/llvm-ar"),
  resolve(llvm, "bin/dsymutil"), resolve(llvm, "bin/llvm-dwarfdump"),
  resolve(llvm, "lib/libLTO.dylib"), "/usr/bin/ld", linker, process.execPath])
  files.add(path);
const configuration = {
  engine: "engine-next", variant,
  node: process.versions, platform: process.platform, architecture: process.arch,
  cppLto: process.env.SERAKKI_CPP_LTO || "thin",
  compilerEnvironment: Object.fromEntries(["CPATH", "C_INCLUDE_PATH", "CPLUS_INCLUDE_PATH", "SDKROOT", "DEVELOPER_DIR", "MACOSX_DEPLOYMENT_TARGET", "CCC_OVERRIDE_OPTIONS"]
    .map(key => [key, process.env[key] ?? ""]))
};
const combined = createHash("sha256");
combined.update(JSON.stringify(configuration));
const entries = [];
for (const path of [...files].sort()) {
  const hash = createHash("sha256");
  for await (const chunk of createReadStream(path)) hash.update(chunk);
  const sha256 = hash.digest("hex");
  if (expected.has(path) && sha256 !== expected.get(path))
    throw new Error(`Prepared Boost dependency changed: ${path}; run argc next-setup`);
  const name = path.startsWith(`${root}/`) ? relative(root, path) : path;
  entries.push({ path: name, sha256 });
  combined.update(name).update("\0").update(sha256).update("\0");
}
const sha256 = combined.digest("hex");
await writeFile(manifest, JSON.stringify({ sha256, configuration, files: entries }, null, 2) + "\n");
process.stdout.write(sha256 + "\n");
JS
}

next_check_boost_dependencies() {
	local node_root="$1"; shift
	"$node_root/bin/node" --input-type=module - "$@" <<'JS'
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { resolve } from "node:path";

const pin = JSON.parse(await readFile("engine-next/dependencies.json", "utf8")).boost;
const directory = resolve(`.out/engine-next/dependencies/boost-${pin.version}`);
const prepared = JSON.parse(await readFile(resolve(directory, "prepared.json"), "utf8"));
const admitted = new Set(prepared.files.map(file => resolve(directory, file.path)));
for (const dependencyFile of process.argv.slice(2)) {
  const flat = (await readFile(dependencyFile, "utf8")).replace(/\\\r?\n/g, "");
  const tokens = flat.slice(flat.indexOf(":") + 1).match(/(?:\\.|[^\s])+/g) ?? [];
  for (const token of tokens) {
    const path = resolve(token.replace(/\\(.)/gs, "$1").replace(/\$\$/g, "$"));
    assert(!path.includes("/engine-cpp/src/") && !path.includes("/engine-cpp/native-addon/"),
      `Independent engine compilation reached original engine implementation: ${path}`);
    if (path.includes("/boost/")) assert(admitted.has(path), `Compiler used unbound Boost header: ${path}`);
  }
}
JS
}

build_next_core() (
	local variant="$1" root="$PWD" output="$PWD/.out/engine-next/$1" source object relative sdk llvm node_root resource linker before after next_build_lock
	[[ "$(uname -s)" == Darwin && "$(uname -m)" == arm64 ]] || {
		echo 'The independent engine-next build targets macOS arm64.' >&2; return 2;
	}
	sdk=$(xcrun --sdk macosx --show-sdk-path) || return $?
	llvm=$(cd engine-cpp && mise where github:llvm/llvm-project) || return $?
	node_root=$(mise where node) || return $?
	resource=$(run_engine_cpp clang++ -print-resource-dir) || return $?
	linker=$(xcrun --find ld) || return $?
	local -a flags=(-std=c++23 -arch arm64 -g -fPIC -fno-omit-frame-pointer -ffp-contract=off -Wall -Wextra -Wpedantic -Werror
		-Wconversion -Wsign-conversion -Wshadow -Wnon-virtual-dtor -Wold-style-cast
		-Woverloaded-virtual -Wnull-dereference -isysroot "$sdk" -nostdinc++
		-isystem "$sdk/usr/include/c++/v1" -I "$root/engine-next/src"
		-isystem "$root/engine-cpp/vendor" -isystem "$(next_boost_directory)/include")
	case "${SERAKKI_CPP_LTO:-thin}" in
		off) ;;
		thin) flags+=(-flto=thin) ;;
		*) echo 'SERAKKI_CPP_LTO must be off or thin.' >&2; return 2 ;;
	esac
	case "$variant" in
		release) flags+=(-O3 -DNDEBUG) ;;
		sanitize) flags+=(-O1 -fsanitize=address,undefined -fno-sanitize-recover=all) ;;
		*) echo 'Expected C++ variant: release or sanitize.' >&2; return 2 ;;
	esac
	mkdir -p "$output/objects" || return $?
	next_build_lock="$output/.build-lock"
	mkdir "$next_build_lock" 2>/dev/null || {
		echo "An engine-next $variant build already owns this output directory." >&2; return 2;
	}
	trap 'next_build_exit=$?; rm -f "$output/libserakki-engine-next.tmp.a"; rm -rf "$output/.link"; rmdir "$next_build_lock"; exit "$next_build_exit"' EXIT
	rm -rf "$output/.link" || return $?
	mkdir -p "$output/.link" || return $?
	before=$(next_build_fingerprint "$output/.link/build-inputs.before.json" "$sdk" "$llvm" "$node_root" "$resource" "$linker" "$variant") || return $?
	local -a objects=() tests=() dependencies=()
	while IFS= read -r source; do
		relative="${source#engine-next/src/}"
		object="$output/objects/${relative//\//.}.o"
		run_engine_cpp clang++ "${flags[@]}" -MD -MF "$object.d" -c "$root/$source" -o "$object" || return $?
		objects+=("$object")
		dependencies+=("$object.d")
	done < <(rg --files engine-next/src -g '*.cpp' | sort)
	rm -f "$output/libserakki-engine-next.tmp.a" || return $?
	run_engine_cpp llvm-ar rcs "$output/libserakki-engine-next.tmp.a" "${objects[@]}" || return $?
	while IFS= read -r source; do
		relative="${source#test/engine-next/}"
		object="$output/objects/test.${relative//\//.}.o"
		run_engine_cpp clang++ "${flags[@]}" -MD -MF "$object.d" -c "$root/$source" -o "$object" || return $?
		tests+=("$object")
		dependencies+=("$object.d")
	done < <(rg --files test/engine-next -g '*.cpp' | sort)
	next_check_boost_dependencies "$node_root" "${dependencies[@]}" || return $?
	if [[ "${SERAKKI_CPP_LTO:-thin}" == thin ]]; then flags+=(-Wl,-object_path_lto,"$output/.link/lto"); fi
	# SDK headers and the macOS runtime form one ABI pair, including PMR exception unwinding.
	run_engine_cpp clang++ "${flags[@]}" "${tests[@]}" "$output/libserakki-engine-next.tmp.a" -o "$output/.link/engine-tests" || return $?
	cpp_debug_artifact "$output/.link/engine-tests" "$llvm" "$node_root" "$before" || return $?
	after=$(next_build_fingerprint "$output/.link/build-inputs.after.json" "$sdk" "$llvm" "$node_root" "$resource" "$linker" "$variant") || return $?
	[[ "$before" == "$after" ]] || {
		echo 'engine-next build inputs changed during compilation; candidate artifacts were not published.' >&2; return 1;
	}
	check_cpp_debug_artifact "$output/.link/engine-tests.debug.json" || return $?
	rm -rf "$output/lto" || return $?
	if [[ -d "$output/.link/lto" ]]; then mv "$output/.link/lto" "$output/lto" || return $?; fi
	mv "$output/libserakki-engine-next.tmp.a" "$output/libserakki-engine-next.a" || return $?
	rm -rf "$output/engine-tests.dSYM" || return $?
	mv "$output/.link/engine-tests.dSYM" "$output/engine-tests.dSYM" || return $?
	mv "$output/.link/engine-tests" "$output/engine-tests" || return $?
	mv "$output/.link/build-inputs.before.json" "$output/build-inputs.before.json" || return $?
	mv "$output/.link/build-inputs.after.json" "$output/build-inputs.after.json" || return $?
	mv "$output/.link/engine-tests.debug.json" "$output/engine-tests.debug.json"
)

# @cmd Build the independent engine-next core and its native ownership proofs
# @flag --sanitize Build with AddressSanitizer and UndefinedBehaviorSanitizer
next-build() {
	local variant=release
	if [[ "${argc_sanitize:-0}" == 1 ]]; then variant=sanitize; fi
	build_next_core "$variant"
}

# @cmd Build and run the independent engine-next native owning scenarios
# @flag --sanitize Execute the instrumented memory-safety build
next-check() {
	local variant=release
	if [[ "${argc_sanitize:-0}" == 1 ]]; then variant=sanitize; fi
	build_next_core "$variant" || return $?
	".out/engine-next/$variant/engine-tests"
}

# @cmd Build the independent engine-next Node-API addon from new core objects only
# @flag --adapter-only Compile the new host boundary without building or linking its core
next-native-build() (
	local root="$PWD" output="$PWD/.out/engine-next/native" sdk llvm node_root resource linker before after next_build_lock next_core_copy_lock=""
	[[ -f engine-next/native-addon/addon.cpp ]] || {
		echo 'The independent engine-next native-addon/addon.cpp source is not ready.' >&2; return 2;
	}
	[[ "$(uname -s)" == Darwin && "$(uname -m)" == arm64 ]] || {
		echo 'The independent engine-next addon build targets macOS arm64.' >&2; return 2;
	}
	sdk=$(xcrun --sdk macosx --show-sdk-path) || return $?
	llvm=$(cd engine-cpp && mise where github:llvm/llvm-project) || return $?
	node_root=$(mise where node) || return $?
	resource=$(run_engine_cpp clang++ -print-resource-dir) || return $?
	linker=$(xcrun --find ld) || return $?
	mkdir -p "$output" || return $?
	next_build_lock="$output/.build-lock"
	mkdir "$next_build_lock" 2>/dev/null || {
		echo 'An engine-next addon build already owns this output directory.' >&2; return 2;
	}
	trap 'next_build_exit=$?; rm -rf "$output/.link"; if [[ -n "$next_core_copy_lock" ]]; then rmdir "$next_core_copy_lock"; fi; rmdir "$next_build_lock"; exit "$next_build_exit"' EXIT
	rm -rf "$output/.link" || return $?
	mkdir -p "$output/.link" || return $?
	before=$(next_build_fingerprint "$output/.link/build-inputs.before.json" "$sdk" "$llvm" "$node_root" "$resource" "$linker" native) || return $?
	if [[ "${argc_adapter_only:-0}" != 1 ]]; then
		build_next_core release || return $?
		local release_output="$root/.out/engine-next/release"
		mkdir "$release_output/.build-lock" 2>/dev/null || {
			echo 'An engine-next release build started before addon archive staging.' >&2; return 2;
		}
		next_core_copy_lock="$release_output/.build-lock"
		"$node_root/bin/node" --input-type=module - "$output/.link/build-inputs.before.json" "$release_output/build-inputs.after.json" <<'JS' || return $?
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
const [nativePath, corePath] = process.argv.slice(2);
const native = JSON.parse(await readFile(nativePath, "utf8"));
const core = JSON.parse(await readFile(corePath, "utf8"));
assert.deepEqual(core.files, native.files, "Independent core/addon source and toolchain inputs differ");
assert.equal(core.configuration.variant, "release", "Addon requires the independent release core");
const { variant: coreVariant, ...coreConfiguration } = core.configuration;
const { variant: nativeVariant, ...nativeConfiguration } = native.configuration;
assert.deepEqual(coreConfiguration, nativeConfiguration, "Independent core/addon compiler settings differ");
JS
		cp "$release_output/libserakki-engine-next.a" "$output/.link/libserakki-engine-next.a" || return $?
		rmdir "$next_core_copy_lock" || return $?
		next_core_copy_lock=""
	fi
	local -a flags=(-std=c++23 -arch arm64 -O3 -DNDEBUG -g -fPIC -fno-omit-frame-pointer -ffp-contract=off
		-Wall -Wextra -Wpedantic -Werror -Wconversion -Wsign-conversion -Wshadow
		-Wnon-virtual-dtor -Wold-style-cast -Woverloaded-virtual -Wnull-dereference
		-isysroot "$sdk" -nostdinc++ -isystem "$sdk/usr/include/c++/v1"
		-I "$root/engine-next/src" -isystem "$root/engine-cpp/vendor"
		-isystem "$(next_boost_directory)/include"
		-isystem "$node_root/include/node")
	case "${SERAKKI_CPP_LTO:-thin}" in
		off) ;;
		thin) flags+=(-flto=thin) ;;
		*) echo 'SERAKKI_CPP_LTO must be off or thin.' >&2; return 2 ;;
	esac
	run_engine_cpp clang++ "${flags[@]}" -MD -MF "$output/.link/addon.d" -c "$root/engine-next/native-addon/addon.cpp" -o "$output/.link/addon.o" || return $?
	next_check_boost_dependencies "$node_root" "$output/.link/addon.d" || return $?
	if [[ "${argc_adapter_only:-0}" != 1 ]]; then
		if [[ "${SERAKKI_CPP_LTO:-thin}" == thin ]]; then flags+=(-Wl,-object_path_lto,"$output/.link/lto"); fi
		run_engine_cpp clang++ "${flags[@]}" -bundle -undefined dynamic_lookup "$output/.link/addon.o" \
			"$output/.link/libserakki-engine-next.a" -o "$output/.link/serakki-engine.node" || return $?
		cpp_debug_artifact "$output/.link/serakki-engine.node" "$llvm" "$node_root" "$before" || return $?
	fi
	after=$(next_build_fingerprint "$output/.link/build-inputs.after.json" "$sdk" "$llvm" "$node_root" "$resource" "$linker" native) || return $?
	[[ "$before" == "$after" ]] || {
		echo 'engine-next addon inputs changed during compilation; candidate artifacts were not published.' >&2; return 1;
	}
	if [[ "${argc_adapter_only:-0}" != 1 ]]; then
		check_cpp_debug_artifact "$output/.link/serakki-engine.node.debug.json" || return $?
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

# @cmd Format only independent engine-next source and native owning tests
next-format() {
	local source
	local -a directories=(engine-next/src test/engine-next)
	if [[ -d engine-next/native-addon ]]; then directories+=(engine-next/native-addon); fi
	while IFS= read -r source; do
		run_engine_cpp clang-format --style="file:$PWD/engine-cpp/.clang-format" -i "$PWD/$source" || return $?
	done < <(rg --files "${directories[@]}" -g '*.cpp' -g '*.hpp' | sort)
}

# @cmd Check independent engine-next formatting, defects and native portability
next-lint() {
	local source sdk node_root result=0 root="$PWD"
	local -a directories=(engine-next/src test/engine-next)
	if [[ -d engine-next/native-addon ]]; then directories+=(engine-next/native-addon); fi
	sdk=$(xcrun --sdk macosx --show-sdk-path) || return $?
	node_root=$(mise where node) || return $?
	run_engine_cpp clang-tidy --config-file="$root/engine-cpp/.clang-tidy" --verify-config || return $?
	while IFS= read -r source; do
		run_engine_cpp clang-format --style="file:$root/engine-cpp/.clang-format" --dry-run --Werror "$root/$source" || result=1
		if [[ "$source" == *.cpp ]]; then
			run_engine_cpp clang-tidy --config-file="$root/engine-cpp/.clang-tidy" --header-filter="$root/engine-next/src/.*" --quiet "$root/$source" -- \
				-std=c++23 -arch arm64 -ffp-contract=off -isysroot "$sdk" -nostdinc++ -isystem "$sdk/usr/include/c++/v1" \
				-I "$root/engine-next/src" -isystem "$root/engine-cpp/vendor" -isystem "$node_root/include/node" \
				-isystem "$(next_boost_directory)/include" || result=1
		fi
	done < <(rg --files "${directories[@]}" -g '*.cpp' -g '*.hpp' | sort)
	return "$result"
}

run_engine_rust() (
	cd engine-rust
	mise exec -- "$@"
)

# @cmd Prepare the pinned native Rust toolchain
# @flag --windows Prepare the x64 MSVC target for a cross build
rust-setup() {
	mise trust engine-rust/mise.toml || return $?
	run_engine_rust rustup component add rustfmt clippy rust-docs || return $?
	if [[ "${argc_windows:-0}" == 1 ]]; then
		run_engine_rust rustup target add x86_64-pc-windows-msvc || return $?
	fi
	run_engine_rust cargo fetch --locked
}

# @cmd Check the Rust engine and native addon formatting, lint and regressions
rust-check() {
	run_engine_rust cargo fmt --all --check
	run_engine_rust cargo clippy --workspace --locked --all-targets -- -D warnings
	run_engine_rust cargo test --locked
}

# @cmd Format only the Rust engine, native addon and comparison entrypoints
# @flag --native-only Format Rust source without touching TypeScript comparison entrypoints
rust-format() {
	run_engine_rust cargo fmt --all || return $?
	if [[ "${argc_native_only:-0}" == 1 ]]; then return 0; fi
	biome format --write engine-rust/*.ts engine-rust/tsconfig.json
}

# @cmd Run native Rust owning suites, optionally selected by Cargo test target name
# @arg suites~ Exact owning test target names, for example transactions bootstrap
rust-test() {
	local suite
	local -a arguments=(test --locked)
	if [[ -n "${argc_suites+x}" ]]; then
		for suite in "${argc_suites[@]}"; do arguments+=(--test "$suite"); done
	fi
	run_engine_rust cargo "${arguments[@]}"
}

# @cmd Refresh the Rust workspace lock offline, retaining locked dependency versions
rust-lock() {
	run_engine_rust cargo update --offline --workspace
}

build_rust_addon() (
	local target="$1" output="$2" host artifact directory=.out/engine-rust/target
	host=$(run_engine_rust rustc -vV | sed -n 's/^host: //p') || return $?
	[[ -n "$host" ]] || return 1
	if [[ "$target" == host ]]; then target="$host"; fi
	case "$target" in
		*-apple-darwin) artifact=libserakki_engine_native.dylib ;;
		x86_64-pc-windows-msvc)
			artifact=serakki_engine_native.dll
			export CARGO_TARGET_X86_64_PC_WINDOWS_MSVC_RUSTFLAGS="-C target-feature=+crt-static"
			;;
		*-unknown-linux-gnu) artifact=libserakki_engine_native.so ;;
		*) echo "Unsupported Rust addon target: $target" >&2; return 2 ;;
	esac
	local -a args=(build --locked --release --target "$target" -p serakki-engine-native)
	if [[ "$target" == x86_64-pc-windows-msvc && "$host" != "$target" ]]; then
		if [[ "$(uname -s)" == Darwin ]]; then
			local llvm lld
			llvm=$(brew --prefix llvm) || return $?
			lld=$(brew --prefix lld) || return $?
			export PATH="$llvm/bin:$lld/bin:$PATH"
		fi
		if ! command -v clang-cl >/dev/null || ! command -v lld-link >/dev/null; then
			echo 'Windows cross-compilation needs clang-cl and lld-link (brew install llvm lld on macOS).' >&2
			return 1
		fi
		(cd engine-rust && XWIN_ARCH=x86_64 mise exec github:rust-cross/cargo-xwin@0.23.1 -- cargo xwin "${args[@]}") || return $?
	else
		run_engine_rust cargo "${args[@]}" || return $?
	fi
	mkdir -p "$output" || return $?
	cp "$directory/$target/release/$artifact" "$output/serakki-engine.node"
)

stage_desktop_rust_addon() {
	local target directory sysroot
	case "$1" in
		macos) target=aarch64-apple-darwin; directory=.out/desktop/rust/darwin_arm64 ;;
		windows) target=x86_64-pc-windows-msvc; directory=.out/desktop/rust/win32_x64 ;;
		*) return 2 ;;
	esac
	build_rust_addon "$target" "$directory" || return $?
	run_engine_rust cargo metadata --locked --format-version 1 --filter-platform "$target" |
		node electron/builder/writeRustNotices.mjs > "$directory/THIRD-PARTY-NOTICES.txt" || return $?
	sysroot=$(run_engine_rust rustc --print sysroot) || return $?
	cp "$sysroot/share/doc/rust/COPYRIGHT-library.html" "$directory/RUST-STANDARD-LIBRARY.html"
}

# @cmd Build the host Node-API addon used by Rust verification and development
rust-build() {
	build_rust_addon host .out/engine-rust/native
}

# @cmd Compare current TypeScript and native Rust on the engine parity suite
rust-shadow() {
	rust-build
	tsc -p engine-rust/tsconfig.json --noEmit --noUnusedLocals --noUnusedParameters
	tsx engine-rust/shadow-runner.ts
}

# @cmd Compare current TypeScript and native Rust on the fixed engine benchmark matrix
# @flag --prepare-only Freeze current paired inputs and artifacts for profiling without running timings
# @arg cases~ Optional named scenarios; the full matrix replaces benchmark/engine.md
rust-benchmark() {
	rust-build
	tsc -p engine-rust/tsconfig.json --noEmit --noUnusedLocals --noUnusedParameters
	local -a args=()
	if [[ -n "${argc_prepare_only:-}" ]]; then args+=(--prepare-only); fi
	if [[ -n "${argc_cases+x}" ]]; then args+=("${argc_cases[@]}"); fi
	tsx engine-rust/benchmark-runner.ts "${args[@]}"
}

# @cmd Sample one backend in a frozen paired-benchmark scenario
# @arg run! <PATH> Prepared or completed paired-benchmark directory
# @arg scenario! Scenario from that run
# @arg backend[rust|cpp|ts|parity] Backend to profile (default rust)
rust-profile() {
	local run_dir
	run_dir=$(cd "$argc_run" && pwd) || return $?
	local backend="${argc_backend:-rust}"
	local profile_engine=rust
	if [[ "$backend" == cpp ]]; then profile_engine=cpp; fi
	local output=".out/engine-$profile_engine/profile/$(date -u +%Y-%m-%dT%H-%M-%SZ)-$argc_scenario-$backend"
	mkdir -p "$output" || return $?
	local input="$run_dir/$argc_scenario.input.json"
	local runner="$run_dir/build/benchmark-kernel.mjs"
	local addon="$run_dir/serakki-engine.node"
	if [[ "$backend" == cpp ]]; then addon="$run_dir/serakki-engine-cpp.node"; fi
	local -a artifacts=("$input" "$runner" "$addon")
	if [[ -f "$runner.map" ]]; then artifacts+=("$runner.map"); fi
	shasum -a 256 "${artifacts[@]}" >"$output/before.sha256" || return $?
	git rev-parse HEAD >"$output/head.txt" || return $?
	git status --short >"$output/dirty.txt" || return $?
	printf '%s\n' "$run_dir" >"$output/source-run.txt" || return $?
	printf 'Engine CPU profile (%s): %s\n' "$backend" "$output" >&2
	NODE_ENV=production node --cpu-prof --cpu-prof-interval=1000 --cpu-prof-dir="$output" --cpu-prof-name=profile.cpuprofile \
		"$runner" "$backend" "$input" "$output/result.json" "$addon" || return $?
	shasum -a 256 "${artifacts[@]}" >"$output/after.sha256" || return $?
	cmp "$output/before.sha256" "$output/after.sha256"
}

# @cmd Regenerate the portable game-project JSON Schema
# @option --project! <PATH> Portable project directory
game-schema() {
	tsx src/serakki-cli/serakki.ts game schema --output "$argc_project/schema.json"
}

# @cmd Regenerate the renderer route tree without building the application
routes() {
	run_repo_utils repository routes --repository .
}

# @cmd Prepare the release, build all installers and deliver Mini to Steam test
# @flag --live Activate Mini on Steam default instead of test
# @arg version! Release version without v, for example 0.5.3
release() {
	local version ref commit notes answer project steam_user steam_build steam_branch=test
	local -a release_files=(package.json package-lock.json)
	local -a admitted_paths=(.)
	version=$argc_version
	ref="v$version"
	if [[ ! "$version" =~ ^(0|[1-9][0-9]*)\.(0|[1-9][0-9]*)\.(0|[1-9][0-9]*)(-[0-9A-Za-z-]+(\.[0-9A-Za-z-]+)*)?$ ]]; then
		echo "Expected a release version without v, such as 0.5.3 or 0.5.3-dev.1." >&2
		return 1
	fi
	require_release_builder || return $?
	commit=$(git rev-parse HEAD)
	if [[ "$(git symbolic-ref --short HEAD)" != main || -n "$(git status --porcelain)" ]]; then
		echo "Start a release from a clean main checkout." >&2
		return 1
	fi
	notes="changelog/$ref.md"
	if [[ ! -e "$notes" ]]; then
		if [[ -z "${EDITOR:-}" ]]; then
			echo "Set EDITOR to write the missing release changelog: $notes" >&2
			return 1
		fi
		cp changelog/TEMPLATE.md "$notes"
		admitted_paths+=(":(exclude)$notes")
		bash -c "exec $EDITOR \"\$1\"" -- "$notes"
		printf 'Continue with release %s? [Y/n] ' "$ref" >&2
		if ! read -r answer; then
			echo "Release cancelled; changelog kept at $notes." >&2
			return 1
		fi
		case "$answer" in
			""|[Yy]|[Yy][Ee][Ss]) ;;
			*) echo "Release cancelled; changelog kept at $notes."; return 0 ;;
		esac
		if [[ "$(git symbolic-ref --short HEAD)" != main || "$(git rev-parse HEAD)" != "$commit" || -n "$(git status --porcelain -- . ":(exclude)$notes")" ]]; then
			echo "Checkout changed while editing; commit the changelog and retry from clean main." >&2
			return 1
		fi
	fi
	if [[ ! -f "$notes" ]]; then
		echo "Missing release changelog: $notes" >&2
		return 1
	fi
	if git show-ref --verify --quiet "refs/tags/$ref" && [[ "$(git rev-parse "$ref^{commit}")" != "$commit" ]]; then
		echo "Existing tag $ref points to another commit; release tags are immutable." >&2
		return 1
	fi
	if [[ ! -s .steam/sdk/tools/ContentBuilder/builder_osx/steamcmd.sh || ! -s .steam/serakki-mini/steampipe/app_build_5475010.vdf ]]; then
		echo 'Prepare the Steam uploader with argc steam-sdk and retain the Mini SteamPipe input.' >&2
		return 1
	fi
	if [[ "${argc_live:-0}" == 1 ]]; then
		steam_branch=default
		if ! jq -e 'type == "object" and (.key | type == "string" and test("^[A-Za-z0-9]+$")) and (.steamId | type == "string" and test("^[0-9]{17}$"))' .steam/publisher.local >/dev/null 2>&1; then
			echo 'Steam --live requires key and steamId in ignored .steam/publisher.local; see wiki/_internal/engineering/development.md.' >&2
			return 1
		fi
		mini_steam_public_build >/dev/null || return $?
	fi
	if [[ -f .steam/user.local ]]; then
		steam_user=$(cat .steam/user.local) || return $?
	else
		printf 'Steam builder account: ' >&2
		if ! IFS= read -r steam_user; then
			echo 'Release cancelled; no Steam account supplied.' >&2
			return 1
		fi
	fi
	if [[ ! "$steam_user" =~ ^[A-Za-z0-9_]+$ ]]; then
		echo 'Expected one Steam account name (letters, digits or underscore) in .steam/user.local.' >&2
		return 1
	fi
	# SteamCMD owns password/Guard prompts and cached tokens; admit login before any release mutation.
	run_steamcmd "$steam_user" 0 || return $?
	if [[ "$(git symbolic-ref --short HEAD)" != main || "$(git rev-parse HEAD)" != "$commit" || -n "$(git status --porcelain -- "${admitted_paths[@]}")" ]]; then
		echo 'Checkout changed during Steam login; keep local edits and retry from clean main.' >&2
		return 1
	fi
	if [[ ! -e .steam/user.local ]]; then
		printf '%s\n' "$steam_user" > .steam/user.local || return $?
	fi
	while IFS= read -r -d '' project; do
		release_files+=("$project")
	done < <(git ls-files -z -- ':(glob)game/*/project.json')
	_release_version "$version" "$commit" "${release_files[@]}" || return $?
	git add -- "${release_files[@]}" "$notes"
	if ! git diff --cached --quiet; then
		git commit --cleanup=verbatim --file="$notes"
	fi
	commit=$(git rev-parse HEAD)
	if git show-ref --verify --quiet "refs/tags/$ref" && [[ "$(git rev-parse "$ref^{commit}")" != "$commit" ]]; then
		echo "Existing tag $ref points to another commit; release tags are immutable." >&2
		return 1
	fi
	if ! git show-ref --verify --quiet "refs/tags/$ref"; then
		git tag "$ref" "$commit"
	fi
	build_release_artifacts || return $?
	if [[ "$(git rev-parse HEAD)" != "$commit" || -n "$(git status --porcelain)" ]]; then
		echo 'Checkout changed during release; discard the outputs and retry from the release commit.' >&2
		return 1
	fi
	steam_build=$(upload_mini_release "$version" "$commit" "$steam_user" "$steam_branch") || return $?
	if [[ "$(git rev-parse HEAD)" != "$commit" || -n "$(git status --porcelain)" ]]; then
		echo 'Mini was uploaded, but the checkout changed during delivery; inspect the Steam receipt before continuing.' >&2
		return 1
	fi
	if [[ "$steam_branch" == default ]]; then
		activate_mini_steam_default "$steam_build" || return $?
		if [[ "$(git rev-parse HEAD)" != "$commit" || -n "$(git status --porcelain)" ]]; then
			echo 'Mini is active on default, but the checkout changed during activation; inspect the Steam receipt.' >&2
			return 1
		fi
	fi
	printf 'Release %s ready in %s/.out/release/; Mini Build %s delivered to Steam %s.\n' "$ref" "$PWD" "$steam_build" "$steam_branch"
}

run_steamcmd() {
	local user="$1" no_password_prompt="$2"
	shift 2
	bash .steam/sdk/tools/ContentBuilder/builder_osx/steamcmd.sh \
		+@ShutdownOnFailedCommand 1 +@NoPromptForPassword "$no_password_prompt" \
		+login "$user" "$@" +quit
}

upload_mini_release() {
	local version="$1" commit="$2" user="$3" branch="$4" file build
	local input="$PWD/.steam/serakki-mini/steampipe/app_build_5475010.vdf"
	local output=.out/steam/steampipe/mini log=.out/steam/steampipe/mini/app_build_5475010.log
	local description="Serakki Mini $version - $commit"
	for file in 'windows/Serakki Mini.exe' 'macos/Serakki Mini.app/Contents/MacOS/Serakki Mini'; do
		if [[ ! -s ".out/steam/mini/$file" ]]; then
			printf 'Missing Mini Steam payload: %s\n' "$file" >&2
			return 1
		fi
	done
	mkdir -p "$output" || return $?
	if [[ "$branch" == default ]]; then
		# SteamCMD cannot activate default; the derived input must also leave test untouched.
		sed -E -e 's/"SetLive"[[:space:]]+"[^"]*"/"SetLive" ""/' \
			-e 's|"ContentRoot" "../../../.out/steam/mini"|"ContentRoot" "../../mini"|' \
			-e 's|"BuildOutput" "../../../.out/steam/steampipe/mini"|"BuildOutput" "."|' \
			"$input" > "$output/app_build_5475010.vdf" || return $?
		input="$PWD/$output/app_build_5475010.vdf"
	fi
	rm -f "$log" || return $?
	run_steamcmd "$user" 1 +run_app_build -preview -desc "$description" "$input" >&2 || return $?
	if ! grep -Fq 'Successfully finished AppID 5475010 build preview.' "$log"; then
		echo 'Mini SteamPipe Preview did not finish successfully.' >&2
		return 1
	fi
	# The actual upload must produce its own receipt, never reuse a preview or an older success.
	rm -f "$log" || return $?
	run_steamcmd "$user" 1 +run_app_build -desc "$description" "$input" >&2 || return $?
	build=$(sed -nE 's/^.*Successfully finished AppID 5475010 build \(BuildID ([0-9]+)\)\.$/\1/p' "$log") || return $?
	if [[ ! "$build" =~ ^[0-9]+$ ]]; then
		echo 'Mini Steam upload did not finish successfully; inspect .out/steam/steampipe/mini/.' >&2
		return 1
	fi
	printf '%s\n' "$build"
}

steam_publisher_request() {
	local method="$1" endpoint="$2" output="$3"
	shift 3
	# Keep the publisher key out of process arguments, URLs and saved receipts.
	jq -r '"header = \"x-webapi-key: " + .key + "\""' .steam/publisher.local |
		curl -q --silent --show-error --proto '=https' --connect-timeout 10 --max-time 10 \
			--config - --request "$method" --output "$output" --write-out '%{http_code}' \
			"https://partner.steam-api.com/ISteamApps/$endpoint/" "$@"
}

mini_steam_public_build() (
	local response status
	umask 077
	mkdir -p .out/steam/steampipe/mini || return $?
	response=$(mktemp .out/steam/steampipe/mini/betas.XXXXXX) || return $?
	trap 'rm -f "$response"' EXIT
	status=$(steam_publisher_request GET GetAppBetas/v1 "$response" --get --data-urlencode appid=5475010) || return $?
	if [[ "$status" != 200 ]]; then
		printf 'Cannot read Mini Steam branches (HTTP %s); check publisher permissions.\n' "$status" >&2
		return 1
	fi
	if ! jq -er 'select(.response.result == 1) | .response.betas.public.BuildID | tostring | select(test("^[0-9]+$"))' "$response"; then
		echo 'Mini Steam response has no valid default BuildID.' >&2
		return 1
	fi
)

activate_mini_steam_default() (
	local build="$1" response status current attempt
	local receipt=.out/steam/steampipe/mini/default-activation.json
	umask 077
	response=$(mktemp .out/steam/steampipe/mini/activation.XXXXXX) || return $?
	trap 'rm -f "$response"' EXIT
	rm -f "$receipt" || return $?
	if ! status=$(steam_publisher_request POST SetAppBuildLive/v2 "$response" \
		--data-urlencode appid=5475010 --data-urlencode "buildid=$build" \
		--data-urlencode betakey=public --data-urlencode "steamid=$(jq -er '.steamId' .steam/publisher.local)"); then
		printf 'Mini Build %s uploaded; default activation request failed.\n' "$build" >&2
		return 1
	fi
	if [[ "$status" != 200 && "$status" != 201 ]]; then
		printf 'Mini Build %s uploaded; default activation failed (HTTP %s).\n' "$build" "$status" >&2
		return 1
	fi
	jq -n --arg build "$build" --arg status "$status" '{appId:5475010, buildId:$build, branch:"default", httpStatus:$status, active:false}' > "$receipt" || return $?
	if [[ "$status" == 201 ]]; then
		printf 'Confirm Mini Build %s in Steam Mobile; waiting for default activation.\n' "$build" >&2
	fi
	# A successful request is not activation. Only the branch's observed BuildID closes release.
	for ((attempt=0; attempt<24; attempt++)); do
		if ! current=$(mini_steam_public_build); then
			printf 'Mini Build %s uploaded; default activation could not be verified.\n' "$build" >&2
			return 1
		fi
		if [[ "$current" == "$build" ]]; then
			jq '.active = true' "$receipt" > "$response" || return $?
			mv "$response" "$receipt" || return $?
			return 0
		fi
		if ((attempt < 23)); then sleep 5; fi
	done
	printf 'Mini Build %s uploaded; default activation is still pending. See https://partner.steamgames.com/apps/builds/5475010\n' "$build" >&2
	return 1
)

require_release_builder() {
	if [[ "$(uname -s)_$(uname -m)" != Darwin_arm64 ]]; then
		echo 'Local releases require an Apple Silicon Mac.' >&2
		return 1
	fi
	assert_steam_sdk .steam/sdk/redistributable_bin || return $?
	docker info >/dev/null || return $?
}

build_release_artifacts() (
	local -a argc_project=(game/serakki game/serakki-mini)
	require_release_builder || return $?
	rm -rf .out/release .out/desktop/game .out/steam/game .out/steam/mini || return $?
	prepare_native_website || return $?
	compile_desktop game || return $?
	stage_game_directories compiled || return $?
	package_desktop all release || return $?
	compile_desktop mini || return $?
	stage_built_game_directories game/serakki-mini || return $?
	package_desktop all release
)

# Release starts clean; Git owns rollback of the version/stamp preparation.
_release_version() (
	local version="$1" baseline="$2" file
	local -a stamp_arguments=(repository stamp-projects --repository .)
	shift 2
	for file in "$@"; do
		if [[ ! -f "$file" ]]; then
			echo "Missing release input: $file. Restore the complete release metadata checkout." >&2
			return 1
		fi
		case "$file" in
			package.json | package-lock.json) ;;
			*) stamp_arguments+=(--project "$file") ;;
		esac
	done
	if npm version --allow-same-version --no-git-tag-version "$version" && run_repo_utils "${stamp_arguments[@]}"; then
		if ! git show-ref --verify --quiet "refs/tags/v$version" || git diff --quiet -- "$@"; then
			return 0
		fi
		echo "Existing tag v$version cannot be updated with different release versions or writer stamps." >&2
	fi
	git reset --hard "$baseline" || return $?
	return 1
)

# @cmd Start the Electron application in development mode
# @flag --control Enable the loopback Chromium control endpoint
# @flag --dev Show development settings for this launch
# @flag --rust-shadow Build and start the native Rust shadow in a separate Electron process
# @option --mode <MODE> Application mode: game or mini (defaults to game)
# @option --project* <PATH> Portable projects: default first, then additional games (required)
dev() {
	local mode
	mode=$(application_mode) || return $?
	require_projects "$mode" || return $?
	if [[ "${argc_rust_shadow:-0}" == 1 ]]; then
		rust-build || return $?
		export SERAKKI_RUST_SHADOW_BINDING="$PWD/.out/engine-rust/native/serakki-engine.node"
	fi
	prepare_native_website || return $?
	build_start "$mode" || return $?
    build_steam_overlay_surface || return $?
	stage_game_directories source
	local electron_launch_arguments='[]'
	if [[ "${argc_dev:-0}" == 1 ]]; then electron_launch_arguments='["--dev"]'; fi
	SERAKKI_DEV_CONTROL="${argc_control:-0}" ELECTRON_CLI_ARGS="$electron_launch_arguments" tsx src/application-build/script/build.ts dev "$mode"
}

# @cmd Inspect the Studio MCP endpoint
mcp-inspect() {
	npm exec --yes --package=@modelcontextprotocol/inspector@2.8.0 -- mcp-inspector \
		--web \
		--server-url http://127.0.0.1:32310/api/mcp \
		--transport http
}

# @cmd Validate the authored game without building output
# @flag --silent Suppress warning diagnostics
# @option --project! <PATH> Portable project directory
game-validate() {
	local -a validate_arguments
	validate_arguments=(game validate --project "$argc_project")
	if [[ "${argc_silent:-0}" == 1 ]]; then
		validate_arguments+=(--silent)
	fi
	tsx src/serakki-cli/serakki.ts "${validate_arguments[@]}"
}

# @cmd Build a portable game directory from current source without preparing a desktop distribution
# @option --project! <PATH> Portable project directory; writes <PATH>/build
build-game() {
	tsx src/serakki-cli/serakki.ts game build --project "$argc_project"
}

# @cmd Build and verify unsigned local installers for one mode and selected projects
# @option --mode <MODE> Application mode: game or mini (defaults to game)
# @option --project* <PATH> Portable projects: default first, then additional games (required unless --skip-game)
# @option --platform <PLATFORM> Installer platform: all, macos (arm64) or windows (x64); defaults to all
# @flag --skip-game Compile only the application, without game content or installers
build-desktop() (
	local mode platform="${argc_platform:-all}"
	mode=$(application_mode) || return $?
	if [[ "${argc_skip_game:-0}" != 1 ]]; then require_projects "$mode" || return $?; fi
	case "$platform" in
		all | macos | windows) ;;
		*) echo 'Expected installer platform: all, macos or windows.' >&2; return 2 ;;
	esac
	if [[ "${argc_skip_game:-0}" != 1 ]]; then
		if [[ "$platform" == all || "$platform" == macos ]]; then
			if [[ "$(uname -s)_$(uname -m)" != Darwin_arm64 ]]; then
				echo 'macOS installers require an Apple Silicon Mac.' >&2
				return 1
			fi
		fi
		if [[ "$platform" != macos ]]; then docker info >/dev/null || return $?; fi
	fi
	prepare_desktop "$mode" "${argc_skip_game:-0}" || return $?
	if [[ "${argc_skip_game:-0}" != 1 ]]; then
		package_desktop "$platform"
	fi
)

prepare_desktop() {
	local mode="$1" skip_game="$2"
	rm -rf .out/desktop/game || return $?
	build_desktop "$mode" || return $?
	if [[ "$skip_game" == 1 ]]; then
		mkdir -p .out/desktop/game
	else
		stage_game_directories compiled
	fi
}

# A failed platform must not let the next edition replace another platform's inputs.
join_packaging_jobs() {
	local platform pid failure status=0
	while [[ "$#" -gt 0 ]]; do
		platform="$1" pid="$2"
		shift 2
		if wait "$pid"; then continue; else failure=$?; fi
		printf 'Packaging failed for %s (exit %s).\n' "$platform" "$failure" >&2
		if [[ "$status" == 0 ]]; then status="$failure"; fi
	done
	return "$status"
}

package_desktop() (
	local platform="$1" purpose="${2:-build}"
	local -a jobs=()
	case "$platform" in
		all | macos | windows) ;;
		*) echo 'Expected installer platform: all, macos or windows.' >&2; return 2 ;;
	esac
	if [[ "$purpose" == release ]]; then
		assert_steam_sdk .out/desktop/steam || return $?
		if [[ ! -f .out/desktop/steam/osx/libserakki_overlay.dylib || ! -s .out/desktop/steam/osx/libserakki_overlay.dylib ]]; then
			echo 'Missing or empty compiled macOS Steam overlay binding.' >&2
			return 1
		fi
	fi
	# Cancellation drains accepted packagers before the caller can replace their inputs.
	trap 'trap "" INT TERM; wait; exit 130' INT
	trap 'trap "" INT TERM; wait; exit 143' TERM
	prepare_package || return $?
	if [[ "$platform" == all || "$platform" == macos ]]; then
		stage_desktop_rust_addon macos || return $?
	fi
	if [[ "$platform" != macos ]]; then
		stage_desktop_rust_addon windows || return $?
	fi
	if [[ "$platform" == all || "$platform" == macos ]]; then
		package_macos_artifacts "$purpose" &
		jobs+=(macos "$!")
	fi
	if [[ "$platform" != macos ]]; then
		package_docker "$purpose" &
		jobs+=(docker "$!")
	fi
	join_packaging_jobs "${jobs[@]}"
)

assert_desktop() {
	local file actual_version
	for file in .out/desktop/build/main/index.js .out/desktop/build/main/cli/serakki.js \
		.out/desktop/build/main/build.js .out/desktop/build/main/rust-shadow.js \
		.out/desktop/build/preload/index.cjs .output/public/_shell.html \
		.output/public/licenses/THIRD-PARTY-NOTICES.txt \
		.out/desktop/legal/EULA.md .out/desktop/legal/PRIVACY.md .output/server/index.mjs; do
		if [[ ! -f "$file" ]]; then
			echo "Missing compiled desktop file: $file" >&2
			return 1
		fi
	done
	actual_version=$(node .out/desktop/build/main/cli/serakki.js --version) || return $?
	if [[ "$actual_version" != "serakki-cli v$(desktop_version)" ]]; then
		echo "Compiled CLI version $actual_version does not match repository version $(desktop_version)." >&2
		return 1
	fi
}

compiled_desktop_mode() {
	node --input-type=module <<'NODE'
import { SerakkiBuild } from "./.out/desktop/build/main/build.js";
const mode = SerakkiBuild?.mode;
if (mode !== "game" && mode !== "mini") throw new Error("Invalid compiled application mode.");
console.log(mode);
NODE
}

prepare_package() {
	local runtime
	assert_desktop || return $?
	runtime=$(compiled_desktop_mode) || return $?
	bundled_game_directory >/dev/null || return $?
	run_repo_utils game-directory verify .out/desktop/game --runtime "$runtime" || return $?
	rm -rf .out/desktop/release
}

# @cmd Build the macOS arm64 preview application without launching it
# @option --install <DIR?> Replace this mode's Preview.app in this directory (defaults to /Applications); close the installed app first
# @flag --skip-game Skip bundled game preparation and verification
# @option --mode <MODE> Application mode: game or mini (defaults to game)
# @option --project* <PATH> Portable projects: default first, then additional games (required unless --skip-game)
build-macos() (
	local mode runtime display_name preview_name output application install_directory output_directory
	mode=$(application_mode) || return $?
	if [[ "${argc_skip_game:-0}" != 1 ]]; then require_projects "$mode" || return $?; fi
	clean_desktop
	prepare_desktop "$mode" "${argc_skip_game:-0}"
	assert_desktop
	runtime=$(compiled_desktop_mode) || return $?
	if [[ "${argc_skip_game:-0}" != 1 ]]; then
		run_repo_utils game-directory verify .out/desktop/game --runtime "$runtime"
	fi
	display_name=$(desktop_display_name "$runtime") || return $?
	preview_name="$display_name Preview"
	output=".out/preview/macos/$runtime"
	application="$output/mac-arm64/$display_name.app"
	stage_desktop_rust_addon macos
	run_desktop_packager \
		--config.directories.output="$output" \
		--mac --arm64 --dir --publish never
	# electron-builder omits empty resources; keep the explicit no-game build verifiable as an empty tree.
	if [[ "${argc_skip_game:-0}" == 1 ]]; then mkdir -p "$application/Contents/Resources/game"; fi
	verify_macos_application "$application"
	# Only the outer bundle name changes; executable metadata and application identity stay canonical.
	rm -rf "$output/mac-arm64/$preview_name.app"
	mv "$application" "$output/mac-arm64/$preview_name.app"
	application="$output/mac-arm64/$preview_name.app"
	if [[ -n "${argc_install+x}" ]]; then
		install_directory=${argc_install:-/Applications}
		mkdir -p "$install_directory"
		install_directory=$(cd "$install_directory" && pwd -P)
		output_directory=$(cd .out && pwd -P)
		case "$install_directory/" in
		"$output_directory/"*)
			echo "Install preview outside .out so later builds cannot delete it." >&2
			return 1
			;;
		esac
		rm -rf "$install_directory/$preview_name.app"
		cp -a "$application" "$install_directory/$preview_name.app"
		application="$install_directory/$preview_name.app"
	fi
	printf 'Prepared application: %s\n' "$application"
)

# @cmd Open a prepared macOS preview application without building or installing
# @flag --steam Enable optional Steam identity for this process
# @flag --dev Show development settings for this launch
# @option --data <PATH> Isolate application data for this preview (requires --port)
# @option --app <PATH> Application bundle (defaults to .out/preview/macos/game/mac-arm64/Serakki Preview.app)
# @option --port Port for the local app server (defaults to 32310)
preview-macos() {
	local application="${argc_app:-.out/preview/macos/game/mac-arm64/Serakki Preview.app}"
	if [[ ! -d "$application" ]]; then
		echo "Missing prepared application: $application. Run argc build-macos first, or select a built application with --app." >&2
		return 1
	fi
	local launch_arguments=()
	local launch_options=(open)
	if [[ -n "${argc_data:-}" ]]; then
		[[ -n "${argc_port:-}" ]] || { echo '--data requires an explicit --port for a separate preview process.' >&2; return 2; }
		launch_arguments+=(--data "$argc_data")
	fi
	if [[ "${argc_steam:-0}" == 1 ]]; then launch_arguments+=(--steam); fi
	if [[ "${argc_dev:-0}" == 1 ]]; then launch_arguments+=(--dev); fi
	if [[ -n "${argc_port:-}" ]]; then
		launch_arguments+=(--port "$argc_port" --serakki-parallel-preview)
	fi
	if [[ ${#launch_arguments[@]} -gt 0 ]]; then
		"${launch_options[@]}" -n "$application" --args "${launch_arguments[@]}"
	else
		"${launch_options[@]}" "$application"
	fi
}

# @cmd Prepare Valve SDK 1.65 desktop libraries and the macOS Steam uploader
# @arg archive! Official steamworks_sdk_165.zip downloaded from Steamworks
steam-sdk() {
	local checksum
	checksum=$(shasum -a 256 "$argc_archive") || return $?
	[[ "${checksum%% *}" == 8c42792e09100988e31e3dc069de2eb1bc60702a0445bb37298ba0c54067c202 ]] || {
		echo 'Expected the unmodified official Steamworks SDK 1.65 archive.' >&2
		return 1
	}
	unzip -oq "$argc_archive" 'sdk/redistributable_bin/*' 'sdk/tools/ContentBuilder/builder_osx/*' -d .steam || return $?
	chmod u+x .steam/sdk/tools/ContentBuilder/builder_osx/steamcmd .steam/sdk/tools/ContentBuilder/builder_osx/steamcmd.sh
}

# @cmd Build only the standalone product CLI
build-cli() {
	vite build --config src/application-build/config/CliViteConfig.ts
	node --check .out/cli/serakki.mjs
}

# @cmd Run the prepared standalone CLI without building
# @arg arguments~ Arguments passed to serakki-cli
preview-cli() {
	local cli
	cli=.out/cli/serakki.mjs
	if [[ ! -f "$cli" ]]; then
		echo "Missing prepared CLI: $cli. Run argc build-cli first." >&2
		return 1
	fi
	if [[ "${1:-}" == -- ]]; then shift; fi
	node "$cli" "$@"
}

# @cmd Run a repository tool with the configured TypeScript runtime
# @arg entrypoint! Tool entrypoint
# @arg arguments~ Arguments passed to the tool
tool() {
	tsx "$@"
}

# @cmd Start Serakki Press, list scenes or play one
# @arg arguments~ start | list | play <scene> [--port <PORT>]
press() {
	if [[ "${1:-}" == -- ]]; then shift; fi
	if [[ "${1:-}" == start ]]; then
		if [[ $# != 1 ]]; then echo 'Usage: argc press start' >&2; return 2; fi
		argc dev --control --project game/serakki-press
		return $?
	fi
	tsx game/serakki-press/production/press.ts "$@"
}

package_docker() (
	local purpose="$1" image
	docker info >/dev/null || return $?
	mkdir -p .out/release .out/steam || return $?
	image=$(docker build --quiet --platform linux/amd64 --file electron/builder/Dockerfile .) || return $?
	docker run --rm --platform linux/amd64 \
		--mount "type=bind,source=$PWD/.out/release,target=/project/.out/release" \
		--mount "type=bind,source=$PWD/.out/steam,target=/project/.out/steam" \
		--volume serakki-electron-cache:/root/.cache/electron \
		--volume serakki-builder-cache:/root/.cache/electron-builder \
		"$image" bash -c 'source Argcfile.sh; package_docker_windows "$1"' -- "$purpose"
)

package_docker_windows() (
	local purpose="$1"
	case "$purpose" in
		build | release) ;;
		*) echo 'Expected packaging purpose: build or release.' >&2; return 2 ;;
	esac
	trap 'trap "" INT TERM; wait; exit 130' INT
	trap 'trap "" INT TERM; wait; exit 143' TERM
	prepare_package || return $?
	package_windows_artifacts "$purpose" &
	join_packaging_jobs windows "$!"
)

prepare_website() {
	tsx src/site-build/main.ts "${1:-game/serakki-web}"
}

# @cmd Format the repository, optionally filtered by paths
# @arg filters~ File or directory filters
format() {
	if [[ -n "${argc_filters+x}" ]]; then
		biome format --write --no-errors-on-unmatched "${argc_filters[@]}"
		local filter
		for filter in "${argc_filters[@]}"; do
			if [[ -d "$filter" ]]; then
				terraform fmt -recursive "$filter"
			elif [[ "$filter" == *.tf || "$filter" == *.tfvars || "$filter" == *.tftest.hcl ]]; then
				terraform fmt "$filter"
			fi
		done
		return
	fi
	biome format --write .
	terraform fmt -recursive infra
}

# @cmd Report custom Biome lint warnings, optionally filtered by paths
# @option --max-diagnostics Maximum diagnostics to display
# @arg filters~ File or directory filters
lint() {
	if [[ -n "${argc_filters+x}" ]]; then
		biome lint --max-diagnostics="${argc_max_diagnostics:-20}" "${argc_filters[@]}"
		return
	fi
	lint_check
}

# @cmd Typecheck source, tests, Electron and repository entrypoints
typecheck() {
	tsc -p tsconfig.json --noEmit --noUnusedLocals --noUnusedParameters
	tsc -p tsconfig.test.json --noEmit --noUnusedLocals --noUnusedParameters
	tsc -p tsconfig.electron.json --noEmit --noUnusedLocals --noUnusedParameters
	tsc -p tsconfig.tooling.json --noEmit --noUnusedLocals --noUnusedParameters
}

# @cmd Validate the complete active dependency graph
dc() {
	dependency_check
}

dead_code_report() {
	local scope="${1:-}" report=.out/dead-code/report.md result
	local -a arguments=(repository dead-code --repository .)
	if [[ -n "$scope" ]]; then
		arguments+=(--scope "$scope")
		report=.out/dead-code/scoped.md
	fi
	if run_repo_utils "${arguments[@]}"; then
		return 0
	else
		result=$?
	fi
	# A failed run must not leave yesterday's candidates looking current.
	if ! mkdir -p .out/dead-code || ! printf '# Dead code review\n\nAnalysis failed (exit %d). No current candidates are available.\n' "$result" >"$report"; then
		rm -f -- "$report" || true
	fi
	printf 'Dead code analysis failed (exit %d).\n' "$result" >&2
	return "$result"
}

# @cmd Report unused and test-only TypeScript application code for review
# @arg scope <PATH> Optional repository-relative file or directory
dead-code() {
	dead_code_report "${argc_scope:-}"
}

# @cmd Check duplicate code across source, Electron and shared build contracts
jscpd() {
	command jscpd --config jscpd.json
}

run_tests() {
	vitest run --no-color "$@"
}

# @cmd Run the permanent test suite, optionally filtered by paths
# @option --shard Vitest file shard in index/count form
# @option --project <NAME> Vitest project (for example platform)
# @arg filters~ Vitest file or directory filters
test() {
	local -a arguments=()
	if [[ -n "${argc_shard:-}" ]]; then arguments+=(--shard "$argc_shard"); fi
	if [[ -n "${argc_project:-}" ]]; then arguments+=(--project "$argc_project"); fi
	if [[ -n "${argc_filters+x}" ]]; then arguments+=("${argc_filters[@]}"); fi
	if [[ ${#arguments[@]} -gt 0 ]]; then
		run_tests "${arguments[@]}"
	else
		run_tests
	fi
}

# @cmd Run the complete repository gate
# @flag --skip-game Skip bundled game preparation and verification
# @flag --skip-tests Run source and build checks without the test suite
# @flag --silent Suppress bundled game warning diagnostics during game preparation
# @option --mode <MODE> Application mode: game or mini (defaults to game)
# @option --project* <PATH> Portable projects: default first, then additional games (required unless --skip-game)
check() {
	local mode
	mode=$(application_mode) || return $?
	if [[ "${argc_skip_game:-0}" != 1 ]]; then require_projects "$mode" || return $?; fi
	if ! dead_code_report; then
		echo 'Continuing repository checks without the dead code report.' >&2
	fi
	format_check
	lint_check
	build-web
	typecheck
	rm -rf .out/desktop/game
	build_desktop "$mode"
	if [[ "${argc_skip_game:-0}" == 1 ]]; then
		echo "Skipping bundled game preparation and verification (--skip-game)."
	elif [[ "${argc_silent:-0}" == 1 ]]; then
		stage_game_directories compiled 1
	else
		stage_game_directories compiled
	fi
	dependency_check
	jscpd
	if [[ "${argc_skip_tests:-0}" != 1 ]]; then
		run_tests
	fi
}

_web_local_environment() {
	export SERAKKI_BUILD_TARGET=site
	export SERAKKI_APP_ORIGIN=http://127.0.0.1:4173
}

# @cmd Build the static public site into the shared disposable web output
build-web() (
	_infra_no_arguments build-web "$@" || return $?
	_web_local_environment
	rm -rf .out/web-build
	prepare_website || return $?
	tsx src/application-build/script/build.ts start game
)

# @cmd Serve current public site source with HMR
# @option --project <PATH> Portable playground project with website image roles (defaults to game/serakki-web)
dev-web() (
	_infra_no_arguments dev-web "$@" || return $?
	_web_local_environment
	prepare_website "${argc_project:-game/serakki-web}" || return $?
	exec vite --host 127.0.0.1 --port 4173 --strictPort
)

# @cmd Serve the prepared static public website
preview-web() (
	_infra_no_arguments preview-web "$@" || return $?
	if [[ ! -f .out/web-build/client/index.html ]]; then
		echo 'Missing prepared public site. Run argc build-web first.' >&2
		return 1
	fi
	exec python3 -m http.server 4173 --bind 127.0.0.1 --directory .out/web-build/client
)

_infra_write_secrets() (
	local encrypted recipients
	recipients="$(age-keygen -y "$SOPS_AGE_KEY_FILE")" || return $?
	encrypted="$(mktemp infra/.secrets.enc.XXXXXX)"
	trap 'rm -f -- "$encrypted"' EXIT
	printf '%s' "$_infra_secrets" | sops --config /dev/null encrypt --age "$recipients" --filename-override "infra/secrets.$environment.enc.json" >"$encrypted" || return $?
	sops decrypt --input-type json --output-type json "$encrypted" >/dev/null || return $?
	mv "$encrypted" "infra/secrets.$environment.enc.json"
)

_infra_setup_identity() {
	local identity
	_infra_sops_identity || return $?
	if [[ -f "$SOPS_AGE_KEY_FILE" ]]; then
		return
	fi
	if [[ -e "infra/secrets.$environment.enc.json" ]]; then
		printf 'Restore the age private key for workspace %s (hidden input): ' "$environment" >&2
		IFS= read -rs identity || { printf '\nAn existing age private key is required.\n' >&2; return 1; }
		printf '\n' >&2
		if [[ -z "$identity" ]]; then echo 'An existing age private key is required.' >&2; return 1; fi
		# Admit this workspace's ciphertext before publishing its restored identity.
		SOPS_AGE_KEY="$identity" SOPS_AGE_KEY_FILE=/dev/null sops decrypt "infra/secrets.$environment.enc.json" >/dev/null || return $?
		mkdir -p "$(dirname "$SOPS_AGE_KEY_FILE")" || return $?
		printf '%s\n' "$identity" >"$SOPS_AGE_KEY_FILE" || return $?
		chmod 600 "$SOPS_AGE_KEY_FILE" || return $?
	else
		mkdir -p "$(dirname "$SOPS_AGE_KEY_FILE")" || return $?
		age-keygen -o "$SOPS_AGE_KEY_FILE" || return $?
	fi
}

_infra_admit_bunny_account() {
	local bound zone_id
	bound="$_infra_zone_id"
	if [[ -z "$bound" && ! -e infra/bootstrap/.terraform/terraform.tfstate && ! -e infra/app/.terraform/terraform.tfstate ]]; then return; fi
	if [[ -z "$bound" ]]; then
		echo 'Existing backend has no configured state-zone identity. Restore infra/backend.json before replacing the Bunny key.' >&2
		return 1
	fi
	zone_id="$(_infra_state_zone_id)" || return $?
	if [[ "$zone_id" != "$bound" ]]; then
		echo 'Bunny key does not admit the original state zone. Stored credentials are unchanged.' >&2
		return 1
	fi
}

_infra_setup_key() {
	local name="$1" label="$2" url="$3" header="$4" key status
	key="$(jq -er --arg name "$name" '.[$name] // "" | select(type == "string")' <<<"$_infra_secrets")" || return $?
	while :; do
		if [[ -z "$key" ]]; then
			printf '%s (hidden input): ' "$label" >&2
			IFS= read -rs key || { printf '\nMissing %s.\n' "$label" >&2; return 1; }
			printf '\n' >&2
			if [[ -z "$key" ]]; then continue; fi
		fi
		# curl receives credentials only on stdin; neither API bodies nor keys enter diagnostics.
		status="$(printf 'header = %s\n' "$(printf '%s%s' "$header" "$key" | jq -Rs .)" |
			curl -q --silent --show-error --proto '=https' --connect-timeout 10 --max-time 30 \
				--config - --url "$url" --output /dev/null --write-out '%{http_code}')" || return $?
		case "$status" in
			2??) break ;;
			401|403) printf '%s was rejected (HTTP %s). Paste a replacement with the required permissions.\n' "$label" "$status" >&2; key= ;;
			*) printf 'Cannot validate %s (HTTP %s); stored credentials are unchanged.\n' "$label" "$status" >&2; return 1 ;;
		esac
	done
	if [[ "$(jq -r --arg name "$name" '.[$name] // ""' <<<"$_infra_secrets")" != "$key" ]]; then
		# Account-key rotation must retain access to the original backend before persistence.
		if [[ "$name" == BUNNYNET_API_KEY ]]; then BUNNYNET_API_KEY="$key" _infra_admit_bunny_account || return $?; fi
		_infra_secrets="$(SERAKKI_SETUP_KEY="$key" jq --arg name "$name" '.[$name] = env.SERAKKI_SETUP_KEY' <<<"$_infra_secrets")" || return $?
		_infra_write_secrets || return $?
	fi
}

_infra_setup_credentials() {
	local selection name label url header
	_infra_setup_identity || return $?
	_infra_secrets='{}'
	if [[ -e "infra/secrets.$environment.enc.json" ]]; then
		_infra_secrets="$(sops decrypt "infra/secrets.$environment.enc.json" | jq -e 'select(type == "object")')" || return $?
	fi
	_infra_setup_key BUNNYNET_API_KEY 'Bunny account API key' 'https://api.bunny.net/storagezone' 'AccessKey: ' || return $?
	_infra_setup_key RESEND_API_KEY 'Resend full-access API key' 'https://api.resend.com/domains' 'Authorization: Bearer ' || return $?
	# Rotation is part of this same guided command, including still-valid keys.
	while :; do
		printf 'Update a saved key? [bunny/resend; Enter to continue]: ' >&2
		IFS= read -r selection || selection=
		case "$selection" in
			'') return ;;
			bunny) name=BUNNYNET_API_KEY; label='Bunny account API key'; url='https://api.bunny.net/storagezone'; header='AccessKey: ' ;;
			resend) name=RESEND_API_KEY; label='Resend full-access API key'; url='https://api.resend.com/domains'; header='Authorization: Bearer ' ;;
			*) echo 'Choose bunny, resend or press Enter.' >&2; continue ;;
		esac
		_infra_secrets="$(jq --arg name "$name" 'del(.[$name])' <<<"$_infra_secrets")" || return $?
		_infra_setup_key "$name" "$label" "$url" "$header" || return $?
	done
}

_infra_setup_state() {
	local zone_id bound credentials updated
	export BUNNYNET_API_KEY
	BUNNYNET_API_KEY="$(jq -er '.BUNNYNET_API_KEY' <<<"$_infra_secrets")" || return $?
	bound="$_infra_zone_id"
	zone_id="$(_infra_state_zone_id)" || return $?
	if [[ -z "$zone_id" ]]; then
		if [[ -n "$bound" || -e infra/bootstrap/.terraform/terraform.tfstate || -e infra/app/.terraform/terraform.tfstate ]]; then
			echo 'State zone missing for an existing backend. Restore its account/key/backend; no replacement bucket was created.' >&2
			return 1
		fi
		printf 'Creating private S3 state zone: %s (%s)\n' "$_infra_bucket" "$_infra_region"
		bunny storage zones create "$_infra_bucket" --region "$(printf '%s' "$_infra_region" | tr '[:lower:]' '[:upper:]')" \
			--tier hdd --s3 --no-pull-zone --no-link --force --output json >/dev/null || return $?
		zone_id="$(_infra_state_zone_id)" || return $?
	fi
	if [[ ! "$zone_id" =~ ^[1-9][0-9]*$ || ( -n "$bound" && "$bound" != "$zone_id" ) ]]; then
		echo 'State zone identity differs from the stored backend. Restore the original account/backend.' >&2
		return 1
	fi
	credentials="$(bunny storage zones credentials "$zone_id" --connection s3 --show-secret --no-save-env --output json |
		jq -e --arg bucket "$_infra_bucket" --arg region "$_infra_region" '
			select(.accessKeyId == $bucket and .region == $region and (.secretAccessKey | type == "string" and length > 0))')" || return $?
	updated="$(SERAKKI_STATE_CREDENTIALS="$credentials" jq '
		(env.SERAKKI_STATE_CREDENTIALS | fromjson) as $s3 |
		. + {AWS_ACCESS_KEY_ID: $s3.accessKeyId, AWS_SECRET_ACCESS_KEY: $s3.secretAccessKey, AWS_REGION: $s3.region}
	' <<<"$_infra_secrets")" || return $?
	if [[ "$(jq -cS . <<<"$updated")" != "$(jq -cS . <<<"$_infra_secrets")" ]]; then
		_infra_secrets="$updated"
		_infra_write_secrets || return $?
	fi
	if [[ -z "$bound" ]]; then
		_infra_bind_state_zone "$zone_id" || return $?
		_infra_zone_id="$zone_id"
	fi
	unset BUNNYNET_API_KEY
}

_infra_bind_state_zone() (
	local binding
	binding="$(mktemp infra/.backend.XXXXXX)" || return $?
	trap 'rm -f -- "$binding"' EXIT
	jq --argjson id "$1" '.zone_id = $id' infra/backend.json >"$binding" || return $?
	mv "$binding" infra/backend.json
)

_infra_app_exec() {
	local workspace="$1" command
	shift
	command="$(printf '%q ' terraform -chdir=infra/app "$@")"
	sops exec-env "infra/secrets.$environment.enc.json" "unset TF_WORKSPACE; ${workspace:+export TF_WORKSPACE=$workspace;} $command"
}

_infra_preflight() (
	local _infra_dir _infra_bucket _infra_region _infra_key _infra_zone_id
	set +x
	umask 077
	_infra_prepare app || return $?
	if [[ -z "$_infra_zone_id" && ( -e infra/bootstrap/.terraform/terraform.tfstate || -e infra/app/.terraform/terraform.tfstate ) ]]; then
		echo 'Existing backend has no configured state-zone identity. Restore infra/backend.json before setup.' >&2
		return 1
	fi
	if [[ -e "$_infra_dir/.terraform/terraform.tfstate" ]]; then _infra_require_backend || return $?; fi
	_infra_prepare bootstrap || return $?
	if [[ -e "$_infra_dir/.terraform/terraform.tfstate" ]]; then _infra_require_backend || return $?; fi
)

_infra_setup() {
	local _infra_secrets _infra_dir _infra_bucket _infra_region _infra_key _infra_zone_id
	set +x
	umask 077
	_infra_preflight || return $?
	_infra_prepare bootstrap || return $?
	if ! _infra_provider_config >/dev/null 2>&1 ||
		{ [[ -d infra/app/.terraform/providers ]] && ! _infra_provider_config "$PWD/infra/app/.terraform/providers" >/dev/null 2>&1; }; then
		infra-provider-install || return $?
	fi
	_infra_setup_credentials || return $?
	_infra_setup_state || return $?
	_infra_backend_config >"$_infra_dir/.backend.s3.tfbackend" || return $?
	sops exec-env "infra/secrets.$environment.enc.json" "unset RESEND_API_KEY; export TF_WORKSPACE=default TF_VAR_state_zone_id=$_infra_zone_id; terraform -chdir=infra/bootstrap init -reconfigure -backend-config=.backend.s3.tfbackend" || return $?
	_infra_require_backend || return $?
	sops exec-env "infra/secrets.$environment.enc.json" "unset RESEND_API_KEY; export TF_WORKSPACE=default TF_VAR_state_zone_id=$_infra_zone_id; terraform -chdir=infra/bootstrap apply" || return $?
	_infra_prepare app || return $?
	_infra_provider_config || return $?
	_infra_backend_config >"$_infra_dir/.backend.s3.tfbackend" || return $?
	_infra_app_exec default init -reconfigure -backend-config=.backend.s3.tfbackend || return $?
	_infra_require_backend || return $?
	_infra_provider_config "$_infra_dir/.terraform/providers" || return $?
	_infra_app_exec '' workspace select -or-create "$environment"
}

# @cmd Prepare credentials, shared state and one workspace without deploying the application
# @arg environment! Workspace configured in infra/workspace.json
infra-init() (
	local environment
	_infra_target infra-init "$@" || return $?
	_infra_setup
)

# @cmd Edit one workspace credential file with SOPS; guided init/deploy also support rotation
# @arg environment! Workspace configured in infra/workspace.json
infra-secrets-edit() (
	local environment
	_infra_target infra-secrets-edit "$@" || return $?
	_infra_environment
	set +x
	umask 077
	_infra_require_secrets || return $?
	sops edit "infra/secrets.$environment.enc.json"
)

# @cmd Preview storage/CDN, DNS, HTTPS and application services for one environment
# @arg environment! Workspace configured in infra/workspace.json
# @flag --destroy Preview destruction of the selected application workspace
# @flag --without-refresh Plan from the saved state without refreshing provider objects
# @option --target* <ADDRESS> Plan only the specified Terraform addresses and their dependencies
infra-plan() (
	local _infra_dir _infra_bucket _infra_region _infra_key _infra_zone_id environment
	local target
	local -a plan_arguments
	_infra_target infra-plan "${argc_environment:-}" || return $?
	plan_arguments=("-out=$PWD/.out/terraform/plan-$environment.tfplan")
	if [[ "${argc_destroy:-0}" == 1 ]]; then plan_arguments+=(-destroy); fi
	if [[ "${argc_without_refresh:-0}" == 1 ]]; then plan_arguments+=(-refresh=false); fi
	if [[ -n "${argc_target+x}" ]]; then
		for target in "${argc_target[@]}"; do plan_arguments+=("-target=$target"); done
	fi
	_infra_prepare app || return $?
	_infra_provider_config "$_infra_dir/.terraform/providers" || return $?
	_infra_require_secrets || return $?
	_infra_require_backend || return $?
	_infra_app_exec '' workspace select "$environment"
	_infra_app_exec "$environment" plan "${plan_arguments[@]}" || return $?
	_infra_app_exec "$environment" graph "-plan=$PWD/.out/terraform/plan-$environment.tfplan" >"$PWD/.out/terraform/plan-$environment.tfplan.dot"
)

# @cmd Apply native Terraform arguments within one configured application workspace
# @arg environment! Workspace configured in infra/workspace.json
# @arg arguments~ Literal Terraform apply arguments, supplied after --
infra-apply() (
	local _infra_dir _infra_bucket _infra_region _infra_key _infra_zone_id environment
	local -a arguments=("${argc_arguments[@]}")
	if [[ "${arguments[0]:-}" == -- ]]; then arguments=("${arguments[@]:1}"); fi
	_infra_target infra-apply "${argc_environment:-}" || return $?
	_infra_prepare app || return $?
	_infra_provider_config "$_infra_dir/.terraform/providers" || return $?
	_infra_require_secrets || return $?
	_infra_require_backend || return $?
	_infra_app_exec "$environment" apply "${arguments[@]}"
)

# @cmd Adopt one existing Bunny DNS record into a configured Terraform resource
# @arg environment! Workspace configured in infra/workspace.json
# @arg address! Exact bunnynet_dns_record resource address
# @arg record_id! Existing Bunny record ID
infra-dns-import() (
	local _infra_dir _infra_bucket _infra_region _infra_key _infra_zone_id environment address record_id zone arguments
	if [[ "$#" != 3 || "$2" != bunnynet_dns_record.* || ! "$3" =~ ^[1-9][0-9]*$ ]]; then
		echo 'Usage: argc infra-dns-import <workspace> <bunnynet_dns_record address> <record ID>' >&2
		return 2
	fi
	address="$2" record_id="$3"
	_infra_target infra-dns-import "$1" || return $?
	_infra_prepare app || return $?
	_infra_provider_config "$_infra_dir/.terraform/providers" || return $?
	_infra_require_secrets || return $?
	_infra_require_backend || return $?
	zone="$(jq -er --arg environment "$environment" '.[$environment].dns_zone_id' infra/workspace.json)" || return $?
	arguments="$(printf '%q %q' "$address" "$zone|$record_id")"
	sops exec-env "infra/secrets.$environment.enc.json" "terraform -chdir=infra/app workspace select $environment && TF_WORKSPACE=$environment terraform -chdir=infra/app import $arguments"
)

# @cmd Guide setup, build, plan and static site publication for one environment
# @arg environment! Workspace configured in infra/workspace.json
deploy() (
	local environment
	_infra_target deploy "${argc_environment:-}" || return $?
	_infra_setup || return $?
	# Create site DNS before requesting TLS. Resend also needs its domain to return DNS records.
	_infra_app_exec "$environment" apply -target=resend_domain.mail -target=bunnynet_dns_record.public || return $?
	_infra_app_exec "$environment" apply
)

# @cmd Release an exact stale state lock after verifying that its operation has stopped
# @arg environment! Workspace configured in infra/workspace.json
# @arg lock_id! UUID from Terraform's lock diagnostic
infra-unlock() (
	local _infra_dir _infra_bucket _infra_region _infra_key _infra_zone_id environment lock
	if [[ "$#" -ne 2 || ! "$2" =~ ^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$ ]]; then
		echo 'Usage: argc infra-unlock <workspace> <lock UUID>' >&2
		return 2
	fi
	lock="$2"
	_infra_target infra-unlock "$1" || return $?
	_infra_prepare app || return $?
	_infra_require_secrets || return $?
	_infra_require_backend || return $?
	sops exec-env "infra/secrets.$environment.enc.json" "TF_WORKSPACE=$environment terraform -chdir=infra/app force-unlock $lock"
)

# @cmd Download and verify the pinned host provider release binaries
infra-provider-install() (
	_infra_no_arguments infra-provider-install "$@"
	_infra_environment
	local config source version repository release platform expected binary asset download cache cache_stage archive_url archive_hash archive_binary
	platform="$(_infra_provider_platform)" || return $?
	trap 'if [[ -n "${download:-}" ]]; then rm -f -- "$download" "$download.zip"; fi; if [[ -n "${cache_stage:-}" ]]; then rm -rf -- "$cache_stage"; fi' EXIT
	for config in infra/provider/script.json infra/provider/resend.json infra/provider/s3sync.json; do
		source="$(jq -er '.source' "$config")" || return $?
		version="$(jq -er '.version' "$config")" || return $?
		repository="$(jq -er '.repository' "$config")" || return $?
		release="$(jq -er '.release' "$config")" || return $?
		expected="$(jq -er --arg platform "$platform" '.sha256[$platform]' "$config")" || return $?
		asset="terraform-provider-${source##*/}_v$version"
		binary="$PWD/.out/terraform/mirror/registry.terraform.io/$source/$version/$platform/$asset"
		mkdir -p "$(dirname "$binary")"
		download="$(mktemp "$(dirname "$binary")/.download.XXXXXX")"
		printf 'Downloading %s %s for %s...\n' "$source" "$version" "$platform"
		archive_url="$(jq -r --arg platform "$platform" '.archives[$platform].url // empty' "$config")" || return $?
		if [[ -n "$archive_url" ]]; then
			archive_hash="$(jq -er --arg platform "$platform" '.archives[$platform].archive_sha256' "$config")" || return $?
			archive_binary="$(jq -er --arg platform "$platform" '.archives[$platform].binary_filename' "$config")" || return $?
			curl --fail --location --silent --show-error --proto '=https' --proto-redir '=https' \
				--output "$download.zip" "$archive_url" || return $?
			if ! python3 - "$download.zip" "$download" "$archive_hash" "$archive_binary" "$source" "$platform" <<'PYARCHIVE'
import hashlib, pathlib, shutil, sys, zipfile
archive, destination, expected, binary, source, platform = sys.argv[1:]
with pathlib.Path(archive).open("rb") as stream:
    digest = hashlib.sha256()
    for chunk in iter(lambda: stream.read(1024 * 1024), b""):
        digest.update(chunk)
    actual = digest.hexdigest()
if actual != expected:
    raise SystemExit(f"{source} provider archive missing or changed for {platform}.")
with zipfile.ZipFile(archive) as package:
    with package.open(binary) as stream, pathlib.Path(destination).open("wb") as output:
        shutil.copyfileobj(stream, output)
PYARCHIVE
			then
				rm -f -- "$download" "$download.zip"
				return 1
			fi
			rm -f -- "$download.zip"
		else
			curl --fail --location --silent --show-error --proto '=https' --proto-redir '=https' \
				--output "$download" "$repository/releases/download/$release/${asset}_$platform" || return $?
		fi
		chmod 755 "$download"
		_infra_provider_verify "$download" "$expected" "$source" "$platform" || return $?
		# Publish verified bytes on the same filesystem; failed downloads preserve the installed artifact.
		mv -f -- "$download" "$binary"
	done
	_infra_provider_config || return $?
	# Existing Terraform cache links otherwise retain the former sibling build dependency.
	for config in infra/provider/script.json infra/provider/resend.json infra/provider/s3sync.json; do
		source="$(jq -er '.source' "$config")" || return $?
		version="$(jq -er '.version' "$config")" || return $?
		asset="terraform-provider-${source##*/}_v$version"
		cache="$PWD/infra/app/.terraform/providers/registry.terraform.io/$source/$version/$platform"
		if [[ -d "$cache" || -L "$cache" ]]; then
			cache_stage="$(mktemp -d "$(dirname "$cache")/.install.XXXXXX")"
			cp "$_infra_provider_mirror/registry.terraform.io/$source/$version/$platform/$asset" "$cache_stage/$asset"
			rm -rf -- "$cache"
			mv -- "$cache_stage" "$cache"
		fi
	done
)

# @cmd Refresh registry and pinned custom provider checksums without backend access
infra-lock() (
	_infra_no_arguments infra-lock "$@"
	local directory root platform source
	_infra_environment
	_infra_provider_config || return $?
	platform="$(_infra_provider_platform)" || return $?
	directory="$(mktemp -d "${TMPDIR:-/tmp}/serakki-infra-lock.XXXXXX")"
	trap "$(printf 'rm -rf -- %q' "$directory")" EXIT
	mkdir -p "$directory/infra/bootstrap" "$directory/infra/app"
	cp infra/backend.json infra/workspace.json "$directory/infra/"
	for root in bootstrap app; do
		cp "infra/$root/"*.tf "infra/$root/.terraform.lock.hcl" "$directory/infra/$root/"
	done
	# Native lock selection retains old versions too. Release only the copied
	# checksum entry for a changed custom pin; unchanged platform hashes stay valid.
	python3 - "$directory/infra/app/.terraform.lock.hcl" infra/provider/script.json infra/provider/resend.json infra/provider/s3sync.json <<'PYLOCK'
import json, pathlib, re, sys
path = pathlib.Path(sys.argv[1])
lock = path.read_text()
for filename in sys.argv[2:]:
    config = json.loads(pathlib.Path(filename).read_text())
    block = re.search(r'^provider "registry\.terraform\.io/' + re.escape(config["source"]) + r'" \{\n.*?^\}\n', lock, re.M | re.S)
    if block is None:
        continue
    version = re.search(r'^\s+version\s*=\s*"([^\"]+)"', block.group(), re.M)
    if version is not None and version.group(1) != config["version"]:
        lock = lock[:block.start()] + lock[block.end():]
path.write_text(lock)
PYLOCK
	for root in bootstrap app; do
		terraform -chdir="$directory/infra/$root" providers lock -platform=darwin_arm64 -platform=linux_amd64 -platform=linux_arm64 -platform=windows_amd64 BunnyWay/bunnynet
	done
	for source in marek-hanzal/script marek-hanzal/resend marek-hanzal/s3sync; do
		terraform -chdir="$directory/infra/app" providers lock -fs-mirror="$_infra_provider_mirror" \
			-platform="$platform" "$source"
	done
	python3 - "$directory/infra/app/.terraform.lock.hcl" infra/provider/script.json infra/provider/resend.json infra/provider/s3sync.json <<'PYPINLOCK'
import base64, hashlib, json, pathlib, re, sys
path = pathlib.Path(sys.argv[1])
lock = path.read_text()
for filename in sys.argv[2:]:
    config = json.loads(pathlib.Path(filename).read_text())
    block = re.search(r'^provider "registry\.terraform\.io/' + re.escape(config["source"]) + r'" \{\n.*?^\}\n', lock, re.M | re.S)
    if block is None:
        continue
    hashes = set(re.findall(r'"(h1:[^"]+)"', block.group()))
    asset = f'terraform-provider-{config["source"].split("/")[-1]}_v{config["version"]}'
    # Terraform Hash1 hashes a sorted file inventory. Our custom mirror owns
    # exactly one canonical executable; its pinned raw SHA supplies that inventory.
    # The native host lock above independently checks this against installed bytes.
    for platform in ("darwin_amd64", "darwin_arm64", "linux_amd64"):
        inventory = f'{config["sha256"][platform]}  {asset}\n'
        hashes.add("h1:" + base64.b64encode(hashlib.sha256(inventory.encode()).digest()).decode())
    replacement = "  hashes = [\n" + "".join(f'    "{digest}",\n' for digest in sorted(hashes)) + "  ]"
    updated = re.sub(r'  hashes = \[\n.*?  \]', replacement, block.group(), flags=re.S)
    lock = lock[:block.start()] + updated + lock[block.end():]
path.write_text(lock)
PYPINLOCK
	for root in bootstrap app; do
		cp "$directory/infra/$root/.terraform.lock.hcl" "infra/$root/"
	done
)

_infra_prepare() {
	set +x
	umask 077
	_infra_environment
	_infra_state_config || return $?
	_infra_dir="$PWD/infra/$1"
	_infra_key="$1/terraform.tfstate"
	if [[ "$1" == app ]]; then
		export TF_VAR_build_environment
		TF_VAR_build_environment="$(jq -cn --arg path "$PATH" --arg home "$HOME" --arg temporary "${TMPDIR:-/tmp}" '{PATH: $path, HOME: $home, TMPDIR: $temporary}')" || return $?
	fi
}

_infra_provider_platform() {
	case "$(uname -s)_$(uname -m)" in
		Darwin_arm64) printf darwin_arm64 ;;
		Darwin_x86_64) printf darwin_amd64 ;;
		Linux_x86_64) printf linux_amd64 ;;
		*) echo 'Provider releases support macOS arm64/amd64 and Linux amd64 only.' >&2; return 1 ;;
	esac
}

_infra_provider_verify() {
	python3 - "$@" <<'PYPROVIDER'
import hashlib, os, pathlib, sys
binary, expected, source, platform = sys.argv[1:5]
path = pathlib.Path(binary)
if sys.argv[5:] and not any(path.resolve().is_relative_to(pathlib.Path(root)) for root in sys.argv[5:]):
    raise SystemExit(f"{source} provider cache points outside the local mirror/cache; run argc infra-provider-install.")
if not path.is_file() or not os.access(path, os.X_OK):
    raise SystemExit(f"{source} provider binary missing or changed for {platform}; run argc infra-provider-install.")
with path.open("rb") as stream:
    digest = hashlib.sha256()
    for chunk in iter(lambda: stream.read(1024 * 1024), b""):
        digest.update(chunk)
    actual = digest.hexdigest()
if actual != expected:
    raise SystemExit(f"{source} provider binary missing or changed for {platform}; run argc infra-provider-install.")
PYPROVIDER
}

_infra_provider_config() {
	local config source version platform expected binary root
	platform="$(_infra_provider_platform)" || return $?
	_infra_provider_mirror="$PWD/.out/terraform/mirror"
	root="${1:-$_infra_provider_mirror}"
	for config in infra/provider/script.json infra/provider/resend.json infra/provider/s3sync.json; do
		source="$(jq -er '.source' "$config")" || return $?
		version="$(jq -er '.version' "$config")" || return $?
		expected="$(jq -er --arg platform "$platform" '.sha256[$platform]' "$config")" || return $?
		binary="$root/registry.terraform.io/$source/$version/$platform/terraform-provider-${source##*/}_v$version"
		_infra_provider_verify "$binary" "$expected" "$source" "$platform" "$_infra_provider_mirror" "$root" || return $?
	done
	mkdir -p .out/terraform
	export TF_CLI_CONFIG_FILE="$PWD/.out/terraform/provider.tfrc"
	cat >"$TF_CLI_CONFIG_FILE" <<EOF
provider_installation {
  filesystem_mirror {
    path = $(printf '%s' "$_infra_provider_mirror" | jq -Rs .)
    include = ["registry.terraform.io/marek-hanzal/script", "registry.terraform.io/marek-hanzal/resend", "registry.terraform.io/marek-hanzal/s3sync"]
  }
  direct {
    exclude = ["registry.terraform.io/marek-hanzal/script", "registry.terraform.io/marek-hanzal/resend", "registry.terraform.io/marek-hanzal/s3sync"]
  }
}
EOF
}

_infra_state_config() {
	local config
	config="$(jq -er '
		select(.bucket | type == "string" and test("^[a-z0-9-]+$")) |
		select(.region | type == "string" and test("^[a-z]+$")) |
		select(.zone_id == null or (.zone_id | type == "number" and . > 0 and floor == .)) |
		[.bucket, .region, (.zone_id // "")] | @tsv
	' infra/backend.json)" || return $?
	IFS=$'\t' read -r _infra_bucket _infra_region _infra_zone_id <<<"$config"
}

_infra_state_zone_id() {
	bunny storage zones list --output json |
		jq -r --arg name "$_infra_bucket" 'first(.[] | select(.Name == $name) | .Id) // ""'
}

_infra_target() {
	local task="$1"
	shift
	if [[ "$#" -ne 1 || ! "$1" =~ ^[a-z][a-z0-9-]*$ || "$1" == default ]]; then
		printf 'Usage: argc %s <workspace>\n' "$task" >&2
		return 2
	fi
	if ! jq -e --arg workspace "$1" '.[$workspace] | type == "object"' infra/workspace.json >/dev/null; then
		printf 'Workspace %s is not configured in infra/workspace.json.\n' "$1" >&2
		printf 'Available workspaces: %s\n' "$(jq -r 'to_entries | map(select(.key != "default" and (.key | test("^[a-z][a-z0-9-]*$")) and (.value | type == "object")) | .key) | sort | join(", ")' infra/workspace.json)" >&2
		return 2
	fi
	environment="$1"
}

_infra_require_secrets() {
	if [[ ! -f "infra/secrets.$environment.enc.json" ]]; then
		printf 'Missing credentials for workspace %s. Run argc infra-init %s or argc deploy %s.\n' "$environment" "$environment" "$environment" >&2
		return 1
	fi
	_infra_sops_identity || return $?
}

_infra_sops_identity() {
	export SOPS_AGE_KEY_FILE="${SOPS_AGE_KEY_FILE:-${XDG_CONFIG_HOME:-$HOME/.config}/sops/age/serakki.$environment.agekey}"
	if [[ "$SOPS_AGE_KEY_FILE" != /* || "$SOPS_AGE_KEY_FILE" == "$PWD/"* ]]; then
		echo 'The private Serakki age identity must use an absolute path outside the repository.' >&2
		return 1
	fi
}

_infra_environment() {
	local name
	# Credentials exported for other projects must not reach provider subprocesses.
	for name in ${!AWS_@} ${!TF_LOG@} ${!TF_CLI_ARGS@} ${!NEON_@} ${!STRIPE_@} ${!TF_VAR_stripe@} ${!SERAKKI_AUTH_@}; do
		unset "$name"
	done
	unset SOPS_AGE_KEY SOPS_AGE_KEY_CMD BUNNYNET_API_KEY RESEND_API_KEY
	unset TF_DATA_DIR TF_WORKSPACE TF_CLI_CONFIG_FILE TF_VAR_build_environment TF_VAR_state_zone_id RESEND_BASE_URL
	unset S3SYNC_ACCESS_KEY S3SYNC_SECRET_KEY SERAKKI_PREMIUM_KEY SERAKKI_USER_DATA_KEY
	export TF_INPUT=1
	export AWS_CONFIG_FILE=/dev/null AWS_SHARED_CREDENTIALS_FILE=/dev/null AWS_EC2_METADATA_DISABLED=true
	# Bunny uses SigV4 payload hashes; optional SDK trailer checksums break multipart state uploads.
	export AWS_REQUEST_CHECKSUM_CALCULATION=when_required
}

_infra_backend_config() {
	cat <<EOF
bucket = "$_infra_bucket"
key = "$_infra_key"
region = "$_infra_region"
endpoints = { s3 = "https://$_infra_region-s3.storage.bunnycdn.com" }
use_path_style = true
use_lockfile = true
skip_credentials_validation = true
skip_region_validation = true
skip_requesting_account_id = true
skip_metadata_api_check = true
skip_s3_checksum = true
EOF
	if [[ "$_infra_key" == app/terraform.tfstate ]]; then
		printf 'workspace_key_prefix = "workspaces"\n'
	fi
}

_infra_require_backend() {
	# Refuse another account endpoint, bucket, key or workspace layout before reading/writing state.
	if ! jq -e --arg bucket "$_infra_bucket" --arg key "$_infra_key" --arg region "$_infra_region" '
		.backend.type == "s3" and .backend.config.bucket == $bucket and .backend.config.key == $key and
		.backend.config.region == $region and .backend.config.endpoints.s3 == ("https://" + $region + "-s3.storage.bunnycdn.com") and
		($key != "app/terraform.tfstate" or .backend.config.workspace_key_prefix == "workspaces")
	' "$_infra_dir/.terraform/terraform.tfstate" >/dev/null 2>&1; then
		echo 'Backend missing or mismatched. Initialize this checkout against the configured Serakki S3 backend.' >&2
		return 1
	fi
}

_infra_no_arguments() {
	local task="$1"
	shift
	if [[ "$#" -ne 0 ]]; then
		printf 'Usage: argc %s (no arguments)\n' "$task" >&2
		return 2
	fi
}

if [[ "$#" -eq 2 && "$1" == infra-* && ( "$2" == "--help" || "$2" == "-h" ) ]]; then
	set -- help "$1"
fi

# Docker packaging sources these private operations without exposing extra CLI commands.
if [[ "${BASH_SOURCE[0]}" != "$0" ]]; then return 0; fi

# Parse exit with dispatch so edits during a long command cannot make Bash read a new tail.
eval "$(argc --argc-eval "$0" "$@")"; exit "$?"
