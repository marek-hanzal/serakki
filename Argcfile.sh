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
	case "${1:-}:${2:-}" in
		game-directory:verify|game-directory:stage) engine-wasm-build || return $? ;;
	esac
	tsx src/serakki-utils/serakki-utils.ts "$@"
}

run_source_game_cli() {
	engine-wasm-build || return $?
	tsx src/serakki-cli/serakki.ts "$@"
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
	if [[ "$runner" == source ]]; then build_command=(run_source_game_cli); fi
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
		engine/parity-runner.ts engine/benchmark-runner.ts engine/benchmark-kernel.ts \
		infra/*.mjs infra/app/*.mjs \
		electron.vite.config.ts vite.config.ts vitest.config.ts \
		--output-type err-long
}

# Native product images share the declared application floor; host defaults are not inputs.
verify_macos_engine_image() {
	node --input-type=module - "$1" <<'JS'
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
const image = await readFile(process.argv[2]);
assert(image.length >= 32 && image.readUInt32LE(0) === 0xfeedfacf && image.readUInt32LE(4) === 0x0100000c,
  "Expected one arm64 Mach-O engine image");
assert([2, 8].includes(image.readUInt32LE(12)), "Expected one engine executable or bundle");
const end = 32 + image.readUInt32LE(20);
assert(end <= image.length, "Invalid Mach-O load-command table");
let offset = 32, minimumCount = 0;
for (let index = 0; index < image.readUInt32LE(16); index += 1) {
  assert(offset + 8 <= end, "Truncated Mach-O load command");
  const command = image.readUInt32LE(offset), size = image.readUInt32LE(offset + 4);
  assert(size >= 8 && offset + size <= end, "Invalid Mach-O load-command size");
  if (command === 0x32) {
    assert(size >= 24 && image.readUInt32LE(offset + 8) === 1, "Expected macOS LC_BUILD_VERSION");
    const minimum = image.readUInt32LE(offset + 12);
    assert.equal(minimum, 0x000e0000, "Engine LC_BUILD_VERSION must declare macOS 14.0");
    minimumCount += 1;
  }
  offset += size;
}
assert.equal(offset, end, "Mach-O load-command count differs");
assert.equal(minimumCount, 1, "Expected one macOS LC_BUILD_VERSION");
console.log(JSON.stringify({ minimumMacosVersion: "14.0", sha256: createHash("sha256").update(image).digest("hex") }));
JS
}

verify_macos_application_minimum() {
	local minimum
	minimum=$(/usr/libexec/PlistBuddy -c 'Print :LSMinimumSystemVersion' "$1/Contents/Info.plist") || return $?
	[[ "$minimum" == 14.0 ]] || { echo "Application must declare macOS 14.0, found $minimum." >&2; return 1; }
}

verify_macos_application() {
	local application packaged_asar packaged_cli version
	application=$1
	verify_macos_application_minimum "$application" || return $?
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
	if [[ "$platform" == darwin ]]; then verify_macos_application_minimum "$resources/../.." || return $?; fi
	verify_desktop_engine ".out/desktop/engine/${platform}_${architecture}" "$platform" "$architecture" "$resources/engine" || return $?
	native="node_modules/koffi/build/koffi/${platform}_${architecture}/koffi.node"
	cmp ".out/desktop/koffi/${platform}_${architecture}/koffi.node" "$resources/app.asar.unpacked/$native" || return $?
	for file in .out/desktop/steam/*.dll .out/desktop/steam/*/*.dll \
		.out/desktop/steam/*/*.dylib .out/desktop/steam/*/*.so; do
		[[ -f "$file" ]] || continue
		cmp "$file" "$resources/steam/${file#.out/desktop/steam/}" || return $?
	done
}

# Both host admission and the immutable packaging snapshot verify the selected image.
verify_desktop_engine() {
	local staged="$1" platform="$2" architecture="$3" packaged="${4:-}" minimum="{}"
	if [[ "$platform" == darwin ]]; then minimum=$(verify_macos_engine_image "$staged/serakki-engine.node") || return $?; fi
	node --input-type=module - "$staged" "$platform" "$architecture" "$packaged" "$minimum" <<'JS'
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
const [directory, platform, architecture, packaged, minimumJson] = process.argv.slice(2);
assert(["darwin_arm64", "win32_x64"].includes(`${platform}_${architecture}`), "Unsupported C++ package target");
const metadataBytes = await readFile(join(directory, "artifact.json"));
const metadata = JSON.parse(metadataBytes);
assert.equal(metadata.schema, 1);
assert.equal(metadata.platform, platform);
assert.equal(metadata.architecture, architecture);
assert.equal(metadata.wireFormat, "serakki-binary-2");
for (const name of ["sha256", "buildInputSha256", "sourceSha256"])
  assert.match(metadata[name], /^[0-9a-f]{64}$/, `Invalid C++ ${name}`);
const image = await readFile(join(directory, "serakki-engine.node"));
assert.equal(createHash("sha256").update(image).digest("hex"), metadata.sha256, "Staged C++ image hash differs");
if (platform === "darwin") {
  const minimum = JSON.parse(minimumJson);
  assert.equal(minimum.minimumMacosVersion, "14.0");
  assert.equal(metadata.minimumMacosVersion, minimum.minimumMacosVersion);
  assert.equal(metadata.sha256, minimum.sha256, "Mach-O changed during minimum-version verification");
  assert(image.length >= 32 && image.readUInt32LE(0) === 0xfeedfacf && image.readUInt32LE(4) === 0x0100000c && image.readUInt32LE(12) === 8,
    "Expected one macOS arm64 Mach-O bundle");
} else {
  assert(image.length >= 64 && image.toString("ascii", 0, 2) === "MZ", "Expected Windows PE image");
  const pe = image.readUInt32LE(60);
  assert(pe + 26 <= image.length && image.readUInt32LE(pe) === 0x00004550 && image.readUInt16LE(pe + 4) === 0x8664 &&
    (image.readUInt16LE(pe + 22) & 0x2000) !== 0 && image.readUInt16LE(pe + 24) === 0x20b, "Expected one Windows x64 PE DLL");
}
const { devDependencies } = JSON.parse(await readFile("package.json", "utf8"));
assert.equal(metadata.electronVersion, devDependencies.electron, "C++ staging targets another Electron version");
if (packaged) {
  assert.deepEqual(await readFile(join(packaged, "serakki-engine.node")), image, "Packaged C++ image differs before signing");
  assert.deepEqual(await readFile(join(packaged, "artifact.json")), metadataBytes, "Packaged C++ receipt differs");
}
JS
}

stage_desktop_engine() (
	local platform="$1" architecture="$2" root="$PWD" source manifest receipt native_lock pending="" destination
	case "${platform}_${architecture}" in
		darwin_arm64)
			engine-native-build || return $?
			source="$root/.out/engine/native/serakki-engine.node"
			manifest="$root/.out/engine/native/build-inputs.after.json"
			receipt="$root/.out/engine/native/serakki-engine.node.debug.json"
			;;
		win32_x64)
			engine-windows-native-build || return $?
			source="$root/.out/engine/native-windows/serakki-engine.node"
			manifest="$root/.out/engine/native-windows/build-inputs.after.json"
			receipt="$root/.out/engine/native-windows/artifact.json"
			;;
		*) echo 'Unsupported desktop C++ target.' >&2; return 2 ;;
	esac
	native_lock="${source%/*}/.build-lock"
	mkdir "$native_lock" 2>/dev/null || { echo 'A native build or stage owns this output.' >&2; return 2; }
	trap 'rm -rf -- "$pending"; rmdir "$native_lock"' EXIT
	destination="$root/.out/desktop/engine/${platform}_${architecture}"
	mkdir -p "$root/.out/desktop/engine" || return $?
	pending=$(mktemp -d "$root/.out/desktop/engine/.stage-XXXXXX") || return $?
	node --input-type=module - "$source" "$manifest" "$receipt" "$pending" "$platform" "$architecture" <<'JS' || return $?
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
const [source, manifestPath, receiptPath, output, platform, architecture] = process.argv.slice(2);
const manifestBytes = await readFile(manifestPath);
const receiptBytes = await readFile(receiptPath);
const manifest = JSON.parse(manifestBytes), receipt = JSON.parse(receiptBytes);
assert.equal(receipt.buildInputSha256, manifest.sha256, "Native image and source manifest differ");
const sourceFiles = manifest.files.filter(file => /^(?:engine\/(?:src\/|native-addon\/|vendor\/|dependencies\.json$|mise\.toml$)|Argcfile\.sh$|mise\.toml$)/.test(file.path));
assert(sourceFiles.some(file => file.path === "engine/native-addon/addon.cpp"), "C++ source manifest is incomplete");
const sourceHash = createHash("sha256");
for (const file of sourceFiles.sort((a, b) => a.path.localeCompare(b.path))) {
  const hash = createHash("sha256").update(await readFile(file.path)).digest("hex");
  assert.equal(hash, file.sha256, `C++ source changed after its build: ${file.path}`);
  sourceHash.update(file.path).update("\0").update(hash).update("\n");
}
const image = await readFile(source);
const sha256 = createHash("sha256").update(image).digest("hex");
const { devDependencies } = JSON.parse(await readFile("package.json", "utf8"));
assert.equal(sha256, platform === "darwin" ? receipt.artifact.sha256 : receipt.sha256,
  "Native image differs from its original build receipt");
if (platform === "darwin") {
  assert.equal(receipt.minimumMacosVersion, "14.0");
  assert.equal(manifest.configuration.deploymentTarget, "14.0");
}
if (platform === "win32") {
  assert.equal(receipt.platform, platform);
  assert.equal(receipt.architecture, architecture);
  assert.equal(receipt.wireFormat, "serakki-binary-2");
  assert.equal(receipt.electronVersion, devDependencies.electron, "Windows image targets another Electron version");
}
await writeFile(join(output, "serakki-engine.node"), image);
await writeFile(join(output, "artifact.json"), JSON.stringify({ schema: 1, platform, architecture,
  wireFormat: "serakki-binary-2", electronVersion: devDependencies.electron,
  ...(platform === "darwin" ? { minimumMacosVersion: receipt.minimumMacosVersion } : {}),
  sha256, buildInputSha256: manifest.sha256, sourceSha256: sourceHash.digest("hex") }, null, 2) + "\n");
assert.deepEqual(await readFile(manifestPath), manifestBytes, "Native build manifest changed during staging");
assert.deepEqual(await readFile(receiptPath), receiptBytes, "Native build receipt changed during staging");
assert.deepEqual(await readFile(source), image, "Native image changed during staging");
JS
	verify_desktop_engine "$pending" "$platform" "$architecture" || return $?
	rm -rf "$destination" || return $?
	mv "$pending" "$destination"
)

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
	engine-wasm-build || return $?
	run_repo_utils repository engine-benchmark --repository .
}

run_engine() (
	cd engine
	mise exec -- "$@"
)

engine_boost_directory() {
	printf '%s/.out/engine/dependencies/boost-1.92.0\n' "$PWD"
}

# @cmd Prepare pinned compiler and the exact Boost Unordered header closure for macOS arm64
# @option --archive <PATH> Reuse this official Boost archive after checksum verification
engine-setup() (
	[[ "$(uname -s)" == Darwin && "$(uname -m)" == arm64 ]] || {
		echo 'The C++ dependencies target macOS arm64.' >&2; return 2;
	}
	mise trust engine/mise.toml || return $?
	# Installing native tools must not reinstall JavaScript through the root install hook.
	(cd engine && MISE_NO_HOOKS=1 mise install github:llvm/llvm-project) || return $?
	local sdk llvm node_root
	sdk=$(xcrun --sdk macosx --show-sdk-path) || return $?
	llvm=$(cd engine && mise where github:llvm/llvm-project) || return $?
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
const pin = JSON.parse(await readFile("engine/dependencies.json", "utf8")).boost;
const dependencies = resolve(root, ".out/engine/dependencies");
const destination = resolve(dependencies, `boost-${pin.version}`);
const compiler = resolve(llvm, "bin/clang++");
for (const name of ["CPATH", "C_INCLUDE_PATH", "CPLUS_INCLUDE_PATH", "CCC_OVERRIDE_OPTIONS"])
  assert(!process.env[name], `Unset ${name}: engine does not admit ambient include/flag overrides`);
const hash = async path => {
  const digest = createHash("sha256");
  for await (const chunk of createReadStream(path)) digest.update(chunk);
  return digest.digest("hex");
};
await mkdir(dependencies, { recursive: true });
const lock = resolve(dependencies, ".setup-lock");
await mkdir(lock).catch(() => { throw new Error("Another engine dependency setup owns .setup-lock"); });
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
  const common = ["-std=c++23", "-arch", "arm64", "-mmacosx-version-min=14.0", "-g", "-fPIC", "-fno-omit-frame-pointer", "-ffp-contract=off", "-isysroot", sdk,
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
    deploymentTarget: "14.0",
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

engine_wasm() (
	node --input-type=module - "$1" <<'JS'
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { createReadStream } from "node:fs";
import { access, copyFile, lstat, mkdir, mkdtemp, readFile, readdir, readlink, realpath, rename, rm, writeFile } from "node:fs/promises";
import { dirname, isAbsolute, relative, resolve, sep } from "node:path";

const mode = process.argv[2], root = process.cwd();
const host = `${process.platform}_${process.arch}`;
const platforms = {
  darwin_arm64: {asset:"wasi-sdk-34.0-arm64-macos.tar.gz",sha256:"9c59398106b417f8f14913380fdf0097a8cc0ff4af9eb3ce0065a859e88d49e9"},
  linux_x64: {asset:"wasi-sdk-34.0-x86_64-linux.tar.gz",sha256:"b761e3a0721dbae9c09a0059e5fdb2bf917d1b4a8a7b430fb3b5aafb0984b2c4"}
};
assert(Object.hasOwn(platforms,host) || (host === "win32_x64" && mode === "build"),
  `Unsupported pinned WASM build host: ${host}`);
const pin = {version:"34.0",target:"wasm32-wasip1",host,...platforms[host]};
pin.url = `https://github.com/WebAssembly/wasi-sdk/releases/download/wasi-sdk-34/${pin.asset}`;
const dependencies = resolve(".out/engine/dependencies");
const preparedRoot = resolve(dependencies, `wasm-sdk34-${host}`);
const output = resolve(".out/engine/wasm");
const boost = JSON.parse(await readFile("engine/dependencies.json", "utf8")).boost;
for (const name of ["CPATH", "C_INCLUDE_PATH", "CPLUS_INCLUDE_PATH", "CCC_OVERRIDE_OPTIONS"])
  assert(!process.env[name], `Unset ${name}: WASM admits no ambient include/flag overrides`);
const hash = async path => {
  const value = createHash("sha256");
  for await (const bytes of createReadStream(path)) value.update(bytes);
  return value.digest("hex");
};
const collect = async (directory, base = directory) => {
  const files = [];
  const portable = path => relative(base,path).split(sep).join("/");
  for (const entry of (await readdir(directory, {withFileTypes:true})).sort((a,b) => a.name.localeCompare(b.name))) {
    const path = resolve(directory, entry.name);
    if (entry.isDirectory()) files.push(...await collect(path, base));
    else if (entry.isSymbolicLink()) {
      const link = await readlink(path);
      const target = relative(base,await realpath(path));
      assert(!isAbsolute(link) && !isAbsolute(target) && target !== ".." && !target.startsWith(`..${sep}`),
        `Dependency link leaves its tree: ${path}`);
      files.push({path:portable(path),link});
    } else {
      assert(entry.isFile(), `Unsupported dependency entry: ${path}`);
      files.push({path:portable(path),sha256:await hash(path)});
    }
  }
  return files;
};
const flags = ["--target="+pin.target, "-std=c++23", "-O3", "-DNDEBUG", "-ffp-contract=off",
  "-fwasm-exceptions", "-mllvm", "-wasm-use-legacy-eh=false",
  "-Wall", "-Wextra", "-Wpedantic", "-Werror", "-Wconversion", "-Wsign-conversion", "-Wshadow",
  "-Wnon-virtual-dtor", "-Wold-style-cast", "-Woverloaded-virtual", "-Wnull-dereference"];
const exports = ["serakki_abi_version", "serakki_input_reserve", "serakki_create", "serakki_request",
  "serakki_output_pointer", "serakki_output_length", "serakki_close"];
const linkFlags = ["-mexec-model=reactor", "-lunwind", "-Wl,--export-memory", "-Wl,--stack-first",
  "-Wl,-z,stack-size=8388608", "-Wl,--initial-memory=33554432", "-Wl,--max-memory=2147483648",
  ...exports.map(name => "-Wl,--export="+name)];
const admitModule = async bytes => {
  const module=await WebAssembly.compile(bytes);
  const imports=WebAssembly.Module.imports(module), actualExports=WebAssembly.Module.exports(module);
  assert.deepEqual(imports.map(value=>`${value.module}.${value.name}:${value.kind}`).sort(),
    ["environ_get","environ_sizes_get","clock_time_get","fd_close","fd_seek","fd_write","proc_exit"]
      .map(name=>`wasi_snapshot_preview1.${name}:function`).sort(), "Unexpected WASM host capability");
  assert.deepEqual(actualExports.map(value=>`${value.name}:${value.kind}`).sort(),
    ["memory:memory","_initialize:function",...exports.map(name=>`${name}:function`)].sort(), "Unexpected WASM ABI export");
  return {imports,exports:actualExports};
};
// Windows runs the native platform suite against an imported, source-bound image.
// Its original compiler/SDK receipt remains the origin; this host never claims a build.
if (host === "win32_x64") {
  const lock=resolve(output,".build-lock");
  await mkdir(lock).catch(() => { throw new Error("Missing imported WASM output or another build owns it"); });
  try {
    const names=["serakki-engine.wasm","artifact.json","build-inputs.before.json","build-inputs.after.json"];
    const inputs=new Map(await Promise.all(names.map(async name=>[name,await readFile(resolve(output,name))])));
    const receipt=JSON.parse(inputs.get("artifact.json").toString("utf8"));
    const before=JSON.parse(inputs.get("build-inputs.before.json").toString("utf8"));
    const after=JSON.parse(inputs.get("build-inputs.after.json").toString("utf8"));
    assert.deepEqual(after,before,"Imported WASM build inputs changed during the original build");
    assert.deepEqual(Object.keys(before).sort(),["configuration","files","sha256"]);
    const configuration=before.configuration;
    assert.deepEqual(Object.keys(configuration).sort(),["abi","compiler","flags","linkFlags","node","target"]);
    assert.equal(configuration.target,pin.target); assert.equal(configuration.abi,1);
    assert.deepEqual(configuration.flags,flags); assert.deepEqual(configuration.linkFlags,linkFlags);
    assert.equal(typeof configuration.compiler,"string"); assert.equal(typeof configuration.node,"string");
    assert(Array.isArray(before.files) && before.files.length>0,"Missing original WASM input closure");
    const paths=new Set();
    for(const row of before.files) {
      assert(typeof row.path==="string" && !row.path.includes("\\") && !row.path.includes("\0") &&
        !isAbsolute(row.path) && !/^[A-Za-z]:/.test(row.path) && !row.path.split("/").includes(".."),
        "Nonportable original WASM input path");
      assert(!paths.has(row.path),"Duplicate original WASM input path"); paths.add(row.path);
    }
    const digest=createHash("sha256").update(JSON.stringify({configuration,files:before.files})).digest("hex");
    assert.equal(before.sha256,digest,"Original WASM input digest mismatch");
    assert.equal(receipt.buildInputSha256,digest,"Imported WASM receipt has different inputs");
    assert.equal(receipt.schema,1); assert.equal(receipt.platform,"wasm32");
    assert.equal(receipt.abi,1); assert.equal(receipt.wireFormat,"serakki-binary-2");
    const sourceMember=path=>/^(?:engine\/src|engine\/vendor|engine\/wasm)\//.test(path) ||
      path==="Argcfile.sh" || path==="engine/dependencies.json";
    const verifySource=async()=>{
      const current=[];
      for(const directory of ["engine/src","engine/vendor","engine/wasm"])
        current.push(...await collect(resolve(directory),root));
      for(const path of ["Argcfile.sh","engine/dependencies.json"])
        current.push({path,sha256:await hash(path)});
      const order=(a,b)=>a.path<b.path?-1:a.path>b.path?1:0;
      current.sort(order);
      assert.deepEqual(before.files.filter(row=>sourceMember(row.path)).sort(order),current,
        "Imported WASM source differs from this checkout; build it on a pinned WASI host");
    };
    await verifySource();
    const bytes=inputs.get("serakki-engine.wasm");
    assert.equal(createHash("sha256").update(bytes).digest("hex"),receipt.sha256,"Imported WASM image mismatch");
    assert.deepEqual(await admitModule(bytes),{imports:receipt.imports,exports:receipt.exports},
      "Imported WASM receipt differs from actual module");
    await verifySource();
    for(const [name,bytes] of inputs)
      assert(bytes.equals(await readFile(resolve(output,name))),`Imported WASM input changed: ${name}`);
    console.log(`Verified imported source-bound WASM ${receipt.sha256}; original compiler ${configuration.compiler}; Node ${configuration.node}`);
  } finally { await rm(lock,{recursive:true,force:true}); }
  process.exit(0);
}
await mkdir(dependencies, {recursive:true});
if (mode === "setup") {
  const lock = resolve(dependencies, ".wasm-setup-lock");
  await mkdir(lock).catch(() => { throw new Error("WASM dependency setup is already running"); });
  let stage;
  try {
    stage = await mkdtemp(resolve(dependencies, ".wasm-prepare-"));
    const cache = resolve(dependencies, "wasm"); await mkdir(cache, {recursive:true});
    const archive = resolve(cache, pin.asset);
    try { await access(archive); } catch (cause) {
      if (cause.code !== "ENOENT") throw cause;
      const download = resolve(stage, "sdk.tar.gz");
      execFileSync("curl", ["--fail", "--location", "--proto", "=https", "--proto-redir", "=https", "--tlsv1.2", "--retry", "2", "--output", download, pin.url], {stdio:"inherit"});
      assert.equal(await hash(download), pin.sha256, "Official WASI SDK checksum mismatch");
      await rename(download, archive);
    }
    assert.equal(await hash(archive), pin.sha256, "WASI SDK checksum mismatch; not extracted");
    const sdk = resolve(stage,"sdk"); await mkdir(sdk);
    execFileSync("tar", ["-xzf",archive,"--strip-components=1","-C",sdk], {stdio:"inherit"});
    assert.equal(await hash(archive), pin.sha256, "WASI SDK changed during extraction");
    const boostArchive = resolve(dependencies, `${boost.archiveRoot}.tar.bz2`);
    try { await access(boostArchive); } catch (cause) {
      if (cause.code !== "ENOENT") throw cause;
      execFileSync("curl", ["--fail", "--location", "--proto", "=https", "--proto-redir", "=https", "--tlsv1.2", "--retry", "2", "--output", boostArchive, boost.archiveUrl], {stdio:"inherit"});
    }
    assert.equal(await hash(boostArchive), boost.archiveSha256, "Official Boost checksum mismatch");
    execFileSync("tar", ["-xjf",boostArchive,"-C",stage,`${boost.archiveRoot}/boost`,`${boost.archiveRoot}/${boost.license}`], {stdio:"inherit"});
    const compiler = resolve(sdk,"bin/clang++"), extracted = resolve(stage,boost.archiveRoot);
    execFileSync(compiler, [...flags,"-fsyntax-only","-x","c++","-"], {
      input:"#include <expected>\n#include <memory_resource>\n#include <bit>\nstatic_assert(__cplusplus >= 202302L);\nstd::expected<int,int> value(1);\nstd::pmr::unsynchronized_pool_resource pool;\n", stdio:["pipe","inherit","inherit"]});
    const source = boost.headers.map(path => `#include <${path}>`).join("\n")+"\n";
    const flat = execFileSync(compiler, [...flags,"-isystem",extracted,"-M","-MT","boost","-x","c++","-"], {input:source,encoding:"utf8",maxBuffer:8*1024*1024}).replace(/\\\r?\n/g,"");
    const closure = new Set((flat.slice(flat.indexOf(":")+1).match(/(?:\\.|[^\s])+/g)??[])
      .map(path=>path.replace(/\\(.)/gs,"$1").replace(/\$\$/g,"$"))
      .filter(path=>path.startsWith(`${extracted}/boost/`)));
    for (const header of boost.headers) assert(closure.has(resolve(extracted,header)), `Missing WASM Boost header: ${header}`);
    for (const path of closure) {
      const target = resolve(stage,"boost/include",relative(extracted,path));
      await mkdir(dirname(target),{recursive:true}); await copyFile(path,target);
    }
    await copyFile(resolve(extracted,boost.license),resolve(stage,"boost",boost.license));
    await rm(extracted,{recursive:true,force:true});
    await writeFile(resolve(stage,"prepared.json"),JSON.stringify({schema:1,pin,boost,flags,linkFlags,files:await collect(stage)},null,2)+"\n");
    await rm(preparedRoot,{recursive:true,force:true}); await rename(stage,preparedRoot); stage=undefined;
    console.log(`Prepared WASI SDK ${pin.version} and ${closure.size} target Boost headers: ${preparedRoot}`);
  } finally {
    if(stage) await rm(stage,{recursive:true,force:true});
    await rm(lock,{recursive:true,force:true});
  }
} else {
  assert.equal(mode,"build");
  const setupLock = resolve(dependencies,".wasm-setup-lock");
  await mkdir(setupLock).catch(() => { throw new Error("WASM dependency setup/build is already running"); });
  await mkdir(output,{recursive:true});
  const lock=resolve(output,".build-lock"), stage=resolve(output,".link");
  let ownsOutput=false;
  try {
    await mkdir(lock).catch(() => { throw new Error("A WASM build already owns this output"); }); ownsOutput=true;
    await rm(stage,{recursive:true,force:true}); await mkdir(stage);
    const prepared = JSON.parse(await readFile(resolve(preparedRoot,"prepared.json"),"utf8"));
    assert.deepEqual({schema:prepared.schema,pin:prepared.pin,boost:prepared.boost,flags:prepared.flags,linkFlags:prepared.linkFlags}, {schema:1,pin,boost,flags,linkFlags}, "WASM preparation changed; run argc engine-wasm-setup");
    const compiler=resolve(preparedRoot,"sdk/bin/clang++");
    const include=["-I",resolve("engine/src"),"-isystem",resolve("engine/vendor"),"-isystem",resolve(preparedRoot,"boost/include")];
    const fingerprint = async path => {
      const current=await collect(preparedRoot);
      assert.deepEqual(current.filter(file=>file.path!=="prepared.json"),prepared.files,"Prepared WASM dependency bytes changed; run argc engine-wasm-setup");
      const files=[];
      for(const directory of ["engine/src","engine/vendor","engine/wasm"])
        for(const file of await collect(resolve(directory),root)) files.push(file);
      for(const path of ["Argcfile.sh","engine/dependencies.json"])
        files.push({path,sha256:await hash(path)});
      files.push(...current.map(file=>({...file,path:relative(root,resolve(preparedRoot,file.path))})));
      files.sort((a,b)=>a.path.localeCompare(b.path));
      const configuration={target:pin.target,abi:1,flags,linkFlags,compiler,node:process.versions.node};
      const sha256=createHash("sha256").update(JSON.stringify({configuration,files})).digest("hex");
      const result={sha256,configuration,files}; await writeFile(path,JSON.stringify(result,null,2)+"\n"); return result;
    };
    const before=await fingerprint(resolve(stage,"build-inputs.before.json"));
    let previous, previousBytes;
    try {
      previous=JSON.parse(await readFile(resolve(output,"artifact.json"),"utf8"));
      previousBytes=await readFile(resolve(output,"serakki-engine.wasm"));
    } catch(cause) { if(cause.code!=="ENOENT" && !(cause instanceof SyntaxError)) throw cause; }
    if(previous?.schema===1 && previous.platform==="wasm32" && previous.abi===1 &&
       previous.wireFormat==="serakki-binary-2" && previous.buildInputSha256===before.sha256 &&
       previousBytes && createHash("sha256").update(previousBytes).digest("hex")===previous.sha256) {
      const admitted=await admitModule(previousBytes);
      assert.deepEqual(admitted,{imports:previous.imports,exports:previous.exports},"WASM receipt differs from actual module");
      const after=await fingerprint(resolve(stage,"build-inputs.after.json"));
      assert.equal(after.sha256,before.sha256,"WASM inputs changed during verified artifact reuse");
      for(const name of ["build-inputs.before.json","build-inputs.after.json"])
        await rename(resolve(stage,name),resolve(output,name));
      console.log(`Verified unchanged source-bound WASM ${previous.sha256}`);
    } else {
    const sources=before.files.filter(file=>/^(?:engine\/src|engine\/wasm)\/.*\.cpp$/.test(file.path)).map(file=>file.path);
    const objects=[], dependencyFiles=[];
    for(const source of sources) {
      const object=resolve(stage,source.replaceAll("/",".")+".o"), dependency=object+".d";
      console.log(`[wasm] ${source}`);
      execFileSync(compiler,[...flags,...include,"-MD","-MF",dependency,"-c",resolve(source),"-o",object],{stdio:"inherit"});
      objects.push(object); dependencyFiles.push(dependency);
    }
    const admitted=new Set(before.files.map(file=>resolve(root,file.path)));
    for(const path of dependencyFiles) {
      const flat=(await readFile(path,"utf8")).replace(/\\\r?\n/g,"");
      for(const token of flat.slice(flat.indexOf(":")+1).match(/(?:\\.|[^\s])+/g)??[]) {
        const dependency=resolve(token.replace(/\\(.)/gs,"$1").replace(/\$\$/g,"$"));
        assert(admitted.has(dependency),`Unbound WASM compiler dependency: ${dependency}`);
      }
    }
    const image=resolve(stage,"serakki-engine.wasm");
    // The standard-EH backend selector applies when generating object code;
    // linking already-generated objects admits only the shared driver flags.
    const linkDriverFlags=flags.filter(flag=>flag!=="-mllvm" && flag!=="-wasm-use-legacy-eh=false");
    execFileSync(compiler,[...linkDriverFlags,...linkFlags,...objects,"-o",image],{stdio:"inherit"});
    const bytes=await readFile(image), admittedModule=await admitModule(bytes);
    const after=await fingerprint(resolve(stage,"build-inputs.after.json"));
    assert.equal(after.sha256,before.sha256,"WASM inputs changed during build; candidate was not published");
    const receipt={schema:1,platform:"wasm32",abi:1,wireFormat:"serakki-binary-2",sha256:createHash("sha256").update(bytes).digest("hex"),buildInputSha256:after.sha256,...admittedModule};
    await writeFile(resolve(stage,"artifact.json"),JSON.stringify(receipt,null,2)+"\n");
    for(const name of ["serakki-engine.wasm","artifact.json","build-inputs.before.json","build-inputs.after.json"])
      await rename(resolve(stage,name),resolve(output,name));
    console.log(JSON.stringify(receipt));
    }
  } finally {
    if(ownsOutput) { await rm(stage,{recursive:true,force:true}); await rm(lock,{recursive:true,force:true}); }
    await rm(setupLock,{recursive:true,force:true});
  }
}
JS
)

# @cmd Prepare the pinned WASI SDK and the exact wasm32 Boost closure
engine-wasm-setup() { engine_wasm setup; }

# @cmd Build the same C++ core and SKB2 C ABI as a standalone WebAssembly reactor
engine-wasm-build() { engine_wasm build; }

engine_windows_pin_json() {
	cat <<'JSON'
{"schema":1,"target":"x86_64-pc-windows-msvc","xwinVersion":"0.6.5","xwinSha256":"21acd1e35d23b72efc8c47cbeda5028989f98089174b8c87074f892b65adbc01","sdkVersion":"10.0.22621","crtVersion":"14.44.17.14","manifestUrl":"https://download.visualstudio.microsoft.com/download/pr/95995f57-8355-4ff5-8d90-a7e1669fb3b3/da49c304df0fff4e75c20849171840a06840e845ce814104d709dfb5cd461668/VisualStudio.vsman","manifestSha256":"d1d8109899558618035724949673f69f8c1b5704f542a2e76f31d87e425d5710","electronVersion":"45.2.3","headersSha256":"5300f8e7965734f7cc1aec0c89ce8c0b68644129b858fb0a530ebbd9cd4a4284","importLibSha256":"c4ba898a42b8e5e37eeecae6e89c9831d59e0e2d9a279b4189fc2b349ac63156"}
JSON
}

# @cmd Prepare the pinned Windows x64 MSVC SDK/CRT, Electron headers and target Boost closure
# @option --archive <PATH> Reuse the official Boost archive after checksum verification
engine-windows-setup() (
	[[ "$(uname -s)_$(uname -m)" == Darwin_arm64 ]] || { echo 'Windows C++ preparation requires the Apple Silicon build host.' >&2; return 2; }
	local llvm windows_pin
	mise trust engine/mise.toml || return $?
	(cd engine && MISE_NO_HOOKS=1 mise install github:llvm/llvm-project) || return $?
	llvm=$(cd engine && mise where github:llvm/llvm-project) || return $?
	windows_pin=$(engine_windows_pin_json) || return $?
	node --input-type=module - "$llvm" "$windows_pin" "${argc_archive:-}" <<'JS'
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { createReadStream } from "node:fs";
import { access, copyFile, lstat, mkdir, mkdtemp, readFile, readdir, readlink, realpath, rename, rm, writeFile } from "node:fs/promises";
import { dirname, isAbsolute, relative, resolve } from "node:path";
const [llvm, pinJson, localBoost] = process.argv.slice(2), pin = JSON.parse(pinJson), root = process.cwd();
const dependencies = resolve(".out/engine/dependencies"), output = resolve(dependencies, "windows-x64"), cache = resolve(dependencies, "windows-downloads");
const boost = JSON.parse(await readFile("engine/dependencies.json", "utf8")).boost;
const {devDependencies} = JSON.parse(await readFile("package.json", "utf8"));
assert.equal(devDependencies.electron, pin.electronVersion, "Update the pinned Windows Electron headers/import library with this dependency upgrade");
const hash = async path => { const value = createHash("sha256"); for await (const bytes of createReadStream(path)) value.update(bytes); return value.digest("hex"); };
const verified = async (url, path, expected) => {
  let exists = true; try { await access(path); } catch (cause) { if (cause.code !== "ENOENT") throw cause; exists = false; }
  if (!exists) { await mkdir(dirname(path), {recursive:true}); execFileSync("curl", ["--fail", "--location", "--proto", "=https", "--proto-redir", "=https", "--tlsv1.2", "--retry", "2", "--output", path, url], {stdio:"inherit"}); }
  assert.equal(await hash(path), expected, `Dependency checksum mismatch: ${path}`);
  return path;
};
await mkdir(dependencies, {recursive:true}); await mkdir(cache, {recursive:true});
const lock = resolve(dependencies, ".windows-setup-lock"); await mkdir(lock).catch(() => { throw new Error("Windows dependency setup is already running"); });
let stage;
try {
  stage = await mkdtemp(resolve(dependencies, ".windows-prepare-"));
  const toolArchive = await verified(`https://github.com/Jake-Shadle/xwin/releases/download/${pin.xwinVersion}/xwin-${pin.xwinVersion}-aarch64-apple-darwin.tar.gz`, resolve(cache, "xwin.tar.gz"), pin.xwinSha256);
  execFileSync("tar", ["-xzf", toolArchive, "-C", stage], {stdio:"inherit"});
  const xwin = resolve(stage, `xwin-${pin.xwinVersion}-aarch64-apple-darwin/xwin`);
  const manifest = await verified(pin.manifestUrl, resolve(cache, "VisualStudio.vsman"), pin.manifestSha256);
  // xwin documents that Microsoft's advertised manifest checksum is wrong. Bind
  // the actual immutable payload independently before admitting it to xwin's cache.
  const downloadCache = resolve(cache, "xwin"); await mkdir(resolve(downloadCache, "dl"), {recursive:true});
  await copyFile(manifest, resolve(downloadCache, "dl", `pkg_manifest_${pin.manifestSha256}.vsman`));
  const channel = resolve(stage, "channel.json");
  await writeFile(channel, JSON.stringify({channelItems:[{id:"Microsoft.VisualStudio.Manifests.VisualStudio", version:"17.14.37906.3", type:"Manifest", payloads:[{fileName:"VisualStudio.vsman", sha256:pin.manifestSha256, size:(await lstat(manifest)).size, url:pin.manifestUrl}]}]}));
  execFileSync(xwin, ["--accept-license", "--manifest", channel, "--cache-dir", downloadCache, "--arch", "x86_64", "--variant", "desktop", "--sdk-version", pin.sdkVersion, "--crt-version", pin.crtVersion, "splat", "--output", resolve(stage, "sysroot")], {stdio:"inherit"});
  assert.equal(await hash(resolve(downloadCache, "dl", `pkg_manifest_${pin.manifestSha256}.vsman`)), pin.manifestSha256);
  const headersArchive = await verified(`https://artifacts.electronjs.org/headers/dist/v${pin.electronVersion}/node-v${pin.electronVersion}-headers.tar.gz`, resolve(cache, "electron-headers.tar.gz"), pin.headersSha256);
  const headers = resolve(stage, "electron"); await mkdir(headers);
  execFileSync("tar", ["-xzf", headersArchive, "--strip-components=1", "-C", headers], {stdio:"inherit"});
  await access(resolve(headers, "include/node/node_api.h"));
  await copyFile(await verified(`https://artifacts.electronjs.org/headers/dist/v${pin.electronVersion}/win-x64/node.lib`, resolve(cache, "node.lib"), pin.importLibSha256), resolve(headers, "node.lib"));
  const boostArchive = localBoost ? resolve(root, localBoost) : resolve(dependencies, `${boost.archiveRoot}.tar.bz2`);
  await verified(boost.archiveUrl, boostArchive, boost.archiveSha256);
  execFileSync("tar", ["-xjf", boostArchive, "-C", stage, `${boost.archiveRoot}/boost`, `${boost.archiveRoot}/${boost.license}`], {stdio:"inherit"});
  const compiler = resolve(llvm, "bin/clang++"), resource = execFileSync(compiler, ["-print-resource-dir"], {encoding:"utf8"}).trim();
  const include = [resolve(stage,"sysroot/crt/include"), ...["ucrt","shared","um","winrt","cppwinrt"].map(path => resolve(stage,"sysroot/sdk/include",path)), resolve(resource,"include")];
  const flags = [`--target=${pin.target}`, "-std=c++23", "-fms-compatibility-version=19.44", "-fms-runtime-lib=static", "-nostdinc++", "-nostdlibinc", ...include.flatMap(path => ["-isystem",path])];
  execFileSync(compiler, [...flags, "-fsyntax-only", "-x", "c++", "-"], {input:"#include <expected>\n#include <memory_resource>\n#include <bit>\nstatic_assert(__cplusplus >= 202302L);\nstd::expected<int,int> value(1);\nstd::pmr::unsynchronized_pool_resource pool;\n", stdio:["pipe","inherit","inherit"]});
  const extracted = resolve(stage, boost.archiveRoot), source = boost.headers.map(path => `#include <${path}>`).join("\n") + "\n";
  const flat = execFileSync(compiler, [...flags, "-O3", "-DNDEBUG", "-isystem", extracted, "-M", "-MT", "boost", "-x", "c++", "-"], {input:source, encoding:"utf8", maxBuffer:8*1024*1024}).replace(/\\\r?\n/g, "");
  const closure = new Set((flat.slice(flat.indexOf(":")+1).match(/(?:\\.|[^\s])+/g)??[]).map(path => path.replace(/\\(.)/gs,"$1").replace(/\$\$/g,"$")).filter(path => path.startsWith(`${extracted}/boost/`)));
  for (const header of boost.headers) assert(closure.has(resolve(extracted,header)), `Missing target Boost header: ${header}`);
  for (const file of closure) { const target = resolve(stage,"boost/include",relative(extracted,file)); await mkdir(dirname(target),{recursive:true}); await copyFile(file,target); }
  await copyFile(resolve(extracted,boost.license),resolve(stage,"boost",boost.license));
  await rm(extracted,{recursive:true,force:true}); await rm(resolve(stage,`xwin-${pin.xwinVersion}-aarch64-apple-darwin`),{recursive:true,force:true});
  const files = [];
  const collect = async directory => { for (const entry of await readdir(directory,{withFileTypes:true})) { const path=resolve(directory,entry.name); if(entry.isDirectory()) await collect(path); else if(entry.isSymbolicLink()) { const link=await readlink(path); assert(!isAbsolute(link) && (await realpath(path)).startsWith(`${stage}/`),`SDK link leaves the prepared tree: ${path}`); files.push({path:relative(stage,path),link}); } else if(entry.isFile()) files.push({path:relative(stage,path),sha256:await hash(path)}); else throw new Error(`Unsupported dependency entry: ${path}`); } };
  await collect(stage);
  const externalInputs=[];
  for(const path of [compiler, resolve(llvm,"bin/clang-cl"), resolve(llvm,"bin/lld-link"), resolve(llvm,"bin/llvm-readobj"), resolve("node_modules/node-gyp/src/win_delay_load_hook.cc"), resolve("node_modules/node-gyp/LICENSE"), resolve("node_modules/node-gyp/package.json")]) externalInputs.push({path,sha256:await hash(path)});
  const collectResource = async directory => { for(const entry of await readdir(directory,{withFileTypes:true})){ const path=resolve(directory,entry.name); if(entry.isDirectory()) await collectResource(path); else if(entry.isFile()) externalInputs.push({path,sha256:await hash(path)}); } };
  await collectResource(resolve(resource,"include"));
  files.sort((a,b)=>a.path.localeCompare(b.path)); externalInputs.sort((a,b)=>a.path.localeCompare(b.path));
  await writeFile(resolve(stage,"prepared.json"),JSON.stringify({schema:1,pin,boost,compiler:resolve(llvm,"bin/clang-cl"),resource,files,externalInputs},null,2)+"\n");
  await rm(output,{recursive:true,force:true}); await rename(stage,output); stage=undefined;
  console.log(`Prepared Windows x64 SDK ${pin.sdkVersion}, CRT ${pin.crtVersion}, Electron ${pin.electronVersion} and ${closure.size} target Boost headers`);
} finally { if(stage) await rm(stage,{recursive:true,force:true}); await rm(lock,{recursive:true,force:true}); }
JS
)

# @cmd Cross-build the C++23 Windows x64 release addon for the pinned Electron runtime
engine-windows-native-build() (
	[[ "$(uname -s)_$(uname -m)" == Darwin_arm64 ]] || { echo 'Windows C++ cross-build requires the Apple Silicon build host.' >&2; return 2; }
	local llvm windows_pin
	llvm=$(cd engine && mise where github:llvm/llvm-project) || return $?
	windows_pin=$(engine_windows_pin_json) || return $?
	node --input-type=module - "$llvm" "$windows_pin" <<'JS'
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { createReadStream } from "node:fs";
import { mkdir, readFile, readdir, readlink, realpath, rename, rm, writeFile } from "node:fs/promises";
import { dirname, relative, resolve } from "node:path";
const [llvm,pinJson]=process.argv.slice(2),pin=JSON.parse(pinJson),root=process.cwd();
for(const name of ["CPATH","C_INCLUDE_PATH","CPLUS_INCLUDE_PATH","CCC_OVERRIDE_OPTIONS","INCLUDE","LIB","LIBPATH","CL","_CL_","LINK"])
  assert(!process.env[name],`Unset ${name}: Windows C++ does not admit ambient toolchain overrides`);
const dependencies=resolve(".out/engine/dependencies/windows-x64"),output=resolve(".out/engine/native-windows"),work=resolve(output,".link"),lock=resolve(output,".build-lock");
const prepared=JSON.parse(await readFile(resolve(dependencies,"prepared.json"),"utf8").catch(cause=>{throw new Error("Run argc engine-windows-setup before building Windows C++",{cause});}));
assert.equal(prepared.schema,1);assert.deepEqual(prepared.pin,pin);
assert.deepEqual(prepared.boost,JSON.parse(await readFile("engine/dependencies.json","utf8")).boost);
assert.equal(prepared.compiler,resolve(llvm,"bin/clang-cl"));
assert.equal(JSON.parse(await readFile("package.json","utf8")).devDependencies.electron,pin.electronVersion);
const compiler=prepared.compiler,linker=resolve(llvm,"bin/lld-link"),readobj=resolve(llvm,"bin/llvm-readobj");
const include=[resolve(dependencies,"sysroot/crt/include"),...["ucrt","shared","um","winrt","cppwinrt"].map(path=>resolve(dependencies,"sysroot/sdk/include",path)),resolve(prepared.resource,"include"),resolve(dependencies,"boost/include"),resolve(dependencies,"electron/include/node"),resolve("engine/vendor")];
const common=[`--target=${pin.target}`,"/nologo","/c","/EHsc","/MT","/O2","/Ob3","/DNDEBUG","/D_ITERATOR_DEBUG_LEVEL=0","/D_WIN32_WINNT=0x0a00","/DWINVER=0x0a00","/Z7","/Zc:__cplusplus","/X","/clang:-std=c++23","/clang:-fms-compatibility-version=19.44","/clang:-O3","/clang:-ffp-contract=off","/clang:-fno-omit-frame-pointer",`/I${resolve("engine/src")}`,...include.map(path=>`/imsvc${path}`)];
const lto=process.env.SERAKKI_ENGINE_LTO||"thin";assert(["thin","off"].includes(lto),"SERAKKI_ENGINE_LTO must be thin or off");if(lto==="thin")common.push("/clang:-flto=thin");
const warnings=["/W4","/WX","/clang:-Wconversion","/clang:-Wsign-conversion","/clang:-Wshadow","/clang:-Wold-style-cast","/clang:-Wnon-virtual-dtor","/clang:-Woverloaded-virtual","/clang:-Wnull-dereference"];
const hash=async path=>{const value=createHash("sha256");for await(const bytes of createReadStream(path))value.update(bytes);return value.digest("hex");};
const sourceFiles=[];const collect=async directory=>{for(const entry of await readdir(directory,{withFileTypes:true})){const path=resolve(directory,entry.name);if(entry.isDirectory())await collect(path);else if(entry.isFile())sourceFiles.push(path);else throw new Error(`Unsupported source input: ${path}`);}};
for(const directory of ["engine/src","engine/native-addon","engine/vendor"])await collect(resolve(directory));
for(const path of ["Argcfile.sh","mise.toml","engine/mise.toml","engine/dependencies.json","package.json","package-lock.json"])sourceFiles.push(resolve(path));
const expected=new Map(prepared.files.filter(file=>file.sha256).map(file=>[resolve(dependencies,file.path),file.sha256]));
for(const input of prepared.externalInputs)expected.set(input.path,input.sha256);
const fingerprint=async path=>{
  for(const file of prepared.files.filter(file=>file.link))assert.equal(await readlink(resolve(dependencies,file.path)),file.link,"Prepared SDK link changed");
  const entries=[];for(const file of [...new Set([...sourceFiles,...expected.keys(),resolve(dependencies,"prepared.json"),process.execPath])].sort()){
    const sha256=await hash(file);if(expected.has(file))assert.equal(sha256,expected.get(file),`Windows dependency changed: ${file}`);
    entries.push({path:file.startsWith(`${root}/`)?relative(root,file):file,sha256});
  }
  const configuration={engine:"engine",variant:"native-windows",platform:"win32",architecture:"x64",pin,flags:common,warnings,lto};
  const sha256=createHash("sha256").update(JSON.stringify(configuration)).update(JSON.stringify(entries)).digest("hex");
  const manifest={sha256,configuration,files:entries};await writeFile(path,JSON.stringify(manifest,null,2)+"\n");return manifest;
};
await mkdir(output,{recursive:true});await mkdir(lock).catch(()=>{throw new Error("A Windows native build owns this output");});
try{
  await rm(work,{recursive:true,force:true});await mkdir(work);
  const before=await fingerprint(resolve(work,"build-inputs.before.json")),objects=[],dependencyFiles=[];
  for(const source of sourceFiles.filter(path=>path.endsWith(".cpp"))){
    const object=resolve(work,relative(root,source)+".obj");await mkdir(dirname(object),{recursive:true});
    const dependency=object+".d";execFileSync(compiler,[...common,...warnings,`/clang:-MD`,`/clang:-MF${dependency}`,`/Fo${object}`,"--",source],{stdio:"inherit"});objects.push(object);dependencyFiles.push(dependency);
  }
  const hook=resolve(work,"win_delay_load_hook.obj");
  execFileSync(compiler,[...common,"/w",`/clang:-MD`,`/clang:-MF${hook}.d`,'/DHOST_BINARY="node.exe"',`/Fo${hook}`,"--",resolve("node_modules/node-gyp/src/win_delay_load_hook.cc")],{stdio:"inherit"});objects.push(hook);dependencyFiles.push(hook+".d");
  const admitted=new Set(await Promise.all(before.files.map(file=>realpath(resolve(root,file.path)))));
  for(const file of dependencyFiles){const flat=(await readFile(file,"utf8")).replace(/\\\r?\n/g,"");for(const token of flat.slice(flat.indexOf(":")+1).match(/(?:\\.|[^\s])+/g)??[]){const path=resolve(token.replace(/\\(.)/gs,"$1").replace(/\$\$/g,"$"));assert(admitted.has(await realpath(path)),`Compiler used an unbound Windows dependency: ${path}`);}}
  const image=resolve(work,"serakki-engine.node"),pdb=resolve(work,"serakki-engine.pdb");
  execFileSync(linker,["/dll","/machine:x64","/nologo","/Brepro","/incremental:no","/opt:ref","/opt:icf","/debug:full",`/pdb:${pdb}`,`/out:${image}`,"/nxcompat","/dynamicbase","/highentropyva",`/libpath:${resolve(dependencies,"sysroot/crt/lib/x86_64")}`,`/libpath:${resolve(dependencies,"sysroot/sdk/lib/um/x86_64")}`,`/libpath:${resolve(dependencies,"sysroot/sdk/lib/ucrt/x86_64")}`,resolve(dependencies,"electron/node.lib"),"/DELAYLOAD:node.exe","delayimp.lib","libcpmt.lib","libcmt.lib","libvcruntime.lib","libucrt.lib","oldnames.lib","kernel32.lib",...objects],{stdio:"inherit"});
  const inspection=execFileSync(readobj,["--file-headers","--coff-imports","--coff-exports",image],{encoding:"utf8"});
  assert(inspection.includes("IMAGE_FILE_MACHINE_AMD64")&&inspection.includes("IMAGE_FILE_DLL"),"Expected one Windows x64 DLL");
  assert(inspection.includes("napi_register_module_v1"),"Windows image has no Node-API entrypoint");
  assert(/DelayImport\s*\{\s*Name:\s*node\.exe(?:\s|$)/i.test(inspection),"Windows image lost its delay-load executable import");
  assert(!/^Import\s*\{\s*Name:\s*node\.exe(?:\s|$)/im.test(inspection),"Windows image eagerly imports node.exe");
  assert(!/(?:Name:|DLLName:)\s*(?:VCRUNTIME\d|MSVCP\d|libc\+\+|libstdc\+\+)/i.test(inspection),"Windows image requires an unstaged C++ runtime DLL");
  await writeFile(resolve(work,"image-inspection.txt"),inspection);
  const after=await fingerprint(resolve(work,"build-inputs.after.json"));assert.equal(after.sha256,before.sha256,"Windows build inputs changed during compilation; nothing was published");
  await writeFile(resolve(work,"artifact.json"),JSON.stringify({schema:1,platform:"win32",architecture:"x64",wireFormat:"serakki-binary-2",electronVersion:pin.electronVersion,sha256:await hash(image),buildInputSha256:after.sha256,pdbSha256:await hash(pdb)},null,2)+"\n");
  for(const name of ["serakki-engine.node","serakki-engine.pdb","build-inputs.before.json","build-inputs.after.json","image-inspection.txt","artifact.json"])await rename(resolve(work,name),resolve(output,name));
  console.log(`Built Windows x64 C++ addon for Electron ${pin.electronVersion}; this is cross-build evidence, not Windows execution`);
}finally{await rm(work,{recursive:true,force:true});await rm(lock,{recursive:true,force:true});}
JS
)

engine_build_fingerprint() {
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
  if (process.env[name]) throw new Error(`Unset ${name}: engine does not admit ambient include/flag overrides`);
const pinPath = resolve(root, "engine/dependencies.json");
const pin = JSON.parse(await readFile(pinPath, "utf8")).boost;
const boost = resolve(root, `.out/engine/dependencies/boost-${pin.version}`);
let prepared;
try { prepared = JSON.parse(await readFile(resolve(boost, "prepared.json"), "utf8")); }
catch (cause) { throw new Error("Run argc engine-setup to prepare the pinned Boost headers", { cause }); }
if (prepared.schema !== 1 || JSON.stringify(prepared.pin) !== JSON.stringify(pin) || prepared.compiler !== resolve(llvm, "bin/clang++") ||
    prepared.sdk !== sdk || prepared.platform !== process.platform || prepared.architecture !== process.arch ||
    prepared.deploymentTarget !== "14.0")
  throw new Error("Boost preparation differs from this pin/toolchain/target; run argc engine-setup");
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
    else throw new Error(`Unbound Boost file or link: ${path}; run argc engine-setup`);
  }
};
await collectBoost(boost);
if (installed.size) throw new Error("Prepared Boost headers are missing; run argc engine-setup");
for (const input of prepared.externalInputs) {
  files.add(input.path);
  expected.set(input.path, input.sha256);
}
files.add(pinPath);
for (const directory of ["engine/src", "test/engine"])
  await collect(resolve(root, directory), path => /\.(?:cpp|hpp|json)$/.test(path));
try {
  await collect(resolve(root, "engine/native-addon"), path => /\.(?:cpp|hpp)$/.test(path));
} catch (cause) {
  if (cause?.code !== "ENOENT") throw cause;
}
await collect(resolve(root, "engine/vendor"));
await collect(resolve(sdk, "usr/include/c++/v1"));
await collect(resolve(nodeRoot, "include/node"));
await collect(resource);
for (const file of ["Argcfile.sh", "mise.toml", "engine/mise.toml", "engine/.clang-format", "engine/.clang-tidy"])
  files.add(resolve(root, file));
for (const path of [resolve(sdk, "SDKSettings.json"), resolve(llvm, "bin/clang++"), resolve(llvm, "bin/llvm-ar"),
  resolve(llvm, "bin/dsymutil"), resolve(llvm, "bin/llvm-dwarfdump"),
  resolve(llvm, "lib/libLTO.dylib"), "/usr/bin/ld", linker, process.execPath])
  files.add(path);
const configuration = {
  engine: "engine", variant, deploymentTarget: "14.0",
  node: process.versions, platform: process.platform, architecture: process.arch,
  lto: process.env.SERAKKI_ENGINE_LTO || "thin",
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
    throw new Error(`Prepared Boost dependency changed: ${path}; run argc engine-setup`);
  const name = path.startsWith(`${root}/`) ? relative(root, path) : path;
  entries.push({ path: name, sha256 });
  combined.update(name).update("\0").update(sha256).update("\0");
}
const sha256 = combined.digest("hex");
await writeFile(manifest, JSON.stringify({ sha256, configuration, files: entries }, null, 2) + "\n");
process.stdout.write(sha256 + "\n");
JS
}

engine_debug_artifact() {
	local binary="$1" llvm="$2" node_root="$3" input_hash="$4" minimum
	minimum=$(verify_macos_engine_image "$binary") || return $?
	# Link DWARF while every object still exists, before publishing or cleaning the candidate.
	"$llvm/bin/dsymutil" --num-threads 1 "$binary" -o "$binary.dSYM" >"$binary.dsymutil.log" 2>&1 || {
		cat "$binary.dsymutil.log" >&2; return 1;
	}
	if rg -n 'warning:|error:' "$binary.dsymutil.log" >&2; then
		echo 'C++ source debug information was incomplete; candidate artifacts were not published.' >&2; return 1
	fi
	"$llvm/bin/llvm-dwarfdump" --uuid "$binary" "$binary.dSYM" >"$binary.debug-uuid.txt" || return $?
	"$llvm/bin/llvm-dwarfdump" --show-section-sizes "$binary.dSYM" >"$binary.debug-sections.txt" || return $?
	"$node_root/bin/node" --input-type=module - "$binary" "$input_hash" "$minimum" <<'JS'
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { createReadStream } from "node:fs";
import { readdir, readFile, writeFile } from "node:fs/promises";
import { basename, dirname, join } from "node:path";

const [binary, buildInputSha256, minimumJson] = process.argv.slice(2);
const minimum = JSON.parse(minimumJson);
assert.equal(minimum.minimumMacosVersion, "14.0");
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
assert.equal(await hash(binary), minimum.sha256, "Engine image changed during minimum-version verification");
const lto = process.env.SERAKKI_ENGINE_LTO || "thin";
const ltoObjects = lto === "thin" ? await collect(join(dirname(binary), "lto"), "lto") : [];
assert.ok(lto !== "thin" || ltoObjects.length > 0, "ThinLTO backend objects were not retained");
await writeFile(`${binary}.debug.json`, JSON.stringify({
  buildInputSha256, lto: lto, minimumMacosVersion: minimum.minimumMacosVersion,
  artifact: { path: name, sha256: await hash(binary), uuid: uuids[0][1] },
  dsym: { path: `${name}.dSYM`, uuid: uuids[1][1], debugInfoBytes: sectionBytes("__debug_info"),
    debugLineBytes: sectionBytes("__debug_line"), files: await collect(`${binary}.dSYM`) },
  ltoObjects,
}, null, 2) + "\n");
JS
}

check_engine_debug_artifact() {
	local manifest="$1" llvm node_root
	llvm=$(cd engine && mise where github:llvm/llvm-project) || return $?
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
const minimum = JSON.parse(execFileSync("bash", ["-c", 'source "$1"; verify_macos_engine_image "$2"',
  "serakki-debug-minimum", resolve("Argcfile.sh"), artifact], { encoding: "utf8" }));
assert.equal(expected.minimumMacosVersion, "14.0");
assert.equal(expected.artifact.sha256, minimum.sha256, "Verified Mach-O differs from debug receipt");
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

engine_check_dependencies() {
	local node_root="$1" manifest="$2" sdk="$3"; shift 3
	"$node_root/bin/node" --input-type=module - "$manifest" "$sdk" "$@" <<'JS'
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { resolve } from "node:path";

const [manifestPath, sdk, ...dependencyFiles] = process.argv.slice(2);
const root = process.cwd();
const manifest = JSON.parse(await readFile(manifestPath, "utf8"));
assert.equal(manifest.configuration.engine, "engine", "Expected canonical C++ build inputs");
const admitted = new Set(manifest.files.map(file => resolve(root, file.path)));
assert(admitted.has(resolve(sdk, "SDKSettings.json")), "Selected SDK is missing from guarded inputs");
const pin = JSON.parse(await readFile("engine/dependencies.json", "utf8")).boost;
const boost = resolve(root, `.out/engine/dependencies/boost-${pin.version}`);
const project = ["engine/src", "engine/native-addon", "engine/vendor", "test/engine"]
  .map(directory => resolve(root, directory));
const within = (path, directory) => path.startsWith(`${directory}/`);
for (const dependencyFile of dependencyFiles) {
  const flat = (await readFile(dependencyFile, "utf8")).replace(/\\\r?\n/g, "");
  const tokens = flat.slice(flat.indexOf(":") + 1).match(/(?:\\.|[^\s])+/g) ?? [];
  for (const token of tokens) {
    const path = resolve(token.replace(/\\(.)/gs, "$1").replace(/\$\$/g, "$"));
    if (within(path, boost) || path.includes("/boost/")) {
      assert(within(path, boost) && admitted.has(path), `Compiler used unbound Boost header: ${path}`);
    } else if (within(path, root)) {
      assert(project.some(directory => within(path, directory)) && admitted.has(path),
        `Compiler used unbound project input: ${path}`);
    } else {
      // SDK settings/libc++ and the explicit Node/resource closure retain their toolchain owners.
      // The selected SDK also owns C system headers; do not hash its entire unrelated contents.
      assert(within(path, sdk) || admitted.has(path), `Compiler used unbound toolchain input: ${path}`);
    }
  }
}
JS
}

build_engine_core() (
	local variant="$1" root="$PWD" output="$PWD/.out/engine/$1" source object relative sdk llvm node_root resource linker before after engine_build_lock
	[[ "$(uname -s)" == Darwin && "$(uname -m)" == arm64 ]] || {
		echo 'The C++ build targets macOS arm64.' >&2; return 2;
	}
	sdk=$(xcrun --sdk macosx --show-sdk-path) || return $?
	llvm=$(cd engine && mise where github:llvm/llvm-project) || return $?
	node_root=$(mise where node) || return $?
	resource=$(run_engine clang++ -print-resource-dir) || return $?
	linker=$(xcrun --find ld) || return $?
	local -a flags=(-std=c++23 -arch arm64 -mmacosx-version-min=14.0 -g -fPIC -fno-omit-frame-pointer -ffp-contract=off -Wall -Wextra -Wpedantic -Werror
		-Wconversion -Wsign-conversion -Wshadow -Wnon-virtual-dtor -Wold-style-cast
		-Woverloaded-virtual -Wnull-dereference -isysroot "$sdk" -nostdinc++
		-isystem "$sdk/usr/include/c++/v1" -I "$root/engine/src"
		-isystem "$root/engine/vendor" -isystem "$(engine_boost_directory)/include")
	case "${SERAKKI_ENGINE_LTO:-thin}" in
		off) ;;
		thin) flags+=(-flto=thin) ;;
		*) echo 'SERAKKI_ENGINE_LTO must be off or thin.' >&2; return 2 ;;
	esac
	case "$variant" in
		release) flags+=(-O3 -DNDEBUG) ;;
		sanitize) flags+=(-O1 -fsanitize=address,undefined -fno-sanitize-recover=all) ;;
		*) echo 'Expected C++ variant: release or sanitize.' >&2; return 2 ;;
	esac
	mkdir -p "$output/objects" || return $?
	engine_build_lock="$output/.build-lock"
	mkdir "$engine_build_lock" 2>/dev/null || {
		echo "A C++ $variant build already owns this output directory." >&2; return 2;
	}
	trap 'engine_build_exit=$?; rm -f "$output/libserakki-engine.tmp.a"; rm -rf "$output/.link"; rmdir "$engine_build_lock"; exit "$engine_build_exit"' EXIT
	rm -rf "$output/.link" || return $?
	mkdir -p "$output/.link" || return $?
	before=$(engine_build_fingerprint "$output/.link/build-inputs.before.json" "$sdk" "$llvm" "$node_root" "$resource" "$linker" "$variant") || return $?
	local -a objects=() tests=() dependencies=()
	while IFS= read -r source; do
		relative="${source#engine/src/}"
		object="$output/objects/${relative//\//.}.o"
		run_engine clang++ "${flags[@]}" -MD -MF "$object.d" -c "$root/$source" -o "$object" || return $?
		objects+=("$object")
		dependencies+=("$object.d")
	done < <(rg --files engine/src -g '*.cpp' | sort)
	rm -f "$output/libserakki-engine.tmp.a" || return $?
	run_engine llvm-ar rcs "$output/libserakki-engine.tmp.a" "${objects[@]}" || return $?
	while IFS= read -r source; do
		relative="${source#test/engine/}"
		object="$output/objects/test.${relative//\//.}.o"
		run_engine clang++ "${flags[@]}" -MD -MF "$object.d" -c "$root/$source" -o "$object" || return $?
		tests+=("$object")
		dependencies+=("$object.d")
	done < <(rg --files test/engine -g '*.cpp' | sort)
	engine_check_dependencies "$node_root" "$output/.link/build-inputs.before.json" "$sdk" "${dependencies[@]}" || return $?
	if [[ "${SERAKKI_ENGINE_LTO:-thin}" == thin ]]; then flags+=(-Wl,-object_path_lto,"$output/.link/lto"); fi
	# SDK headers and the macOS runtime form one ABI pair, including PMR exception unwinding.
	run_engine clang++ "${flags[@]}" "${tests[@]}" "$output/libserakki-engine.tmp.a" -o "$output/.link/engine-tests" || return $?
	engine_debug_artifact "$output/.link/engine-tests" "$llvm" "$node_root" "$before" || return $?
	after=$(engine_build_fingerprint "$output/.link/build-inputs.after.json" "$sdk" "$llvm" "$node_root" "$resource" "$linker" "$variant") || return $?
	[[ "$before" == "$after" ]] || {
		echo 'C++ build inputs changed during compilation; candidate artifacts were not published.' >&2; return 1;
	}
	check_engine_debug_artifact "$output/.link/engine-tests.debug.json" || return $?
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

# @cmd Build the C++ core and its native ownership proofs
# @flag --sanitize Build with AddressSanitizer and UndefinedBehaviorSanitizer
engine-build() {
	local variant=release
	if [[ "${argc_sanitize:-0}" == 1 ]]; then variant=sanitize; fi
	build_engine_core "$variant"
}

# @cmd Build and run the C++ native owning scenarios
# @flag --sanitize Execute the instrumented memory-safety build
engine-check() {
	local variant=release
	if [[ "${argc_sanitize:-0}" == 1 ]]; then variant=sanitize; fi
	build_engine_core "$variant" || return $?
	".out/engine/$variant/engine-tests"
}

# @cmd Build the C++ Node-API 8 addon from the canonical release core
# @flag --adapter-only Compile the host boundary without building or linking its core
engine-native-build() (
	local root="$PWD" output="$PWD/.out/engine/native" sdk llvm node_root resource linker before after engine_build_lock engine_core_copy_lock=""
	[[ -f engine/native-addon/addon.cpp ]] || {
		echo 'The C++ native-addon/addon.cpp source is not ready.' >&2; return 2;
	}
	[[ "$(uname -s)" == Darwin && "$(uname -m)" == arm64 ]] || {
		echo 'The C++ addon build targets macOS arm64.' >&2; return 2;
	}
	sdk=$(xcrun --sdk macosx --show-sdk-path) || return $?
	llvm=$(cd engine && mise where github:llvm/llvm-project) || return $?
	node_root=$(mise where node) || return $?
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
	before=$(engine_build_fingerprint "$output/.link/build-inputs.before.json" "$sdk" "$llvm" "$node_root" "$resource" "$linker" native) || return $?
	if [[ "${argc_adapter_only:-0}" != 1 ]]; then
		build_engine_core release || return $?
		local release_output="$root/.out/engine/release"
		mkdir "$release_output/.build-lock" 2>/dev/null || {
			echo 'A C++ release build started before addon archive staging.' >&2; return 2;
		}
		engine_core_copy_lock="$release_output/.build-lock"
		"$node_root/bin/node" --input-type=module - "$output/.link/build-inputs.before.json" "$release_output/build-inputs.after.json" <<'JS' || return $?
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
const [nativePath, corePath] = process.argv.slice(2);
const native = JSON.parse(await readFile(nativePath, "utf8"));
const core = JSON.parse(await readFile(corePath, "utf8"));
assert.deepEqual(core.files, native.files, "C++ core/addon source and toolchain inputs differ");
assert.equal(core.configuration.variant, "release", "Addon requires the release core");
const { variant: coreVariant, ...coreConfiguration } = core.configuration;
const { variant: nativeVariant, ...nativeConfiguration } = native.configuration;
assert.deepEqual(coreConfiguration, nativeConfiguration, "C++ core/addon compiler settings differ");
JS
		cp "$release_output/libserakki-engine.a" "$output/.link/libserakki-engine.a" || return $?
		rmdir "$engine_core_copy_lock" || return $?
		engine_core_copy_lock=""
	fi
	local -a flags=(-std=c++23 -arch arm64 -mmacosx-version-min=14.0 -O3 -DNDEBUG -g -fPIC -fno-omit-frame-pointer -ffp-contract=off
		-Wall -Wextra -Wpedantic -Werror -Wconversion -Wsign-conversion -Wshadow
		-Wnon-virtual-dtor -Wold-style-cast -Woverloaded-virtual -Wnull-dereference
		-isysroot "$sdk" -nostdinc++ -isystem "$sdk/usr/include/c++/v1"
		-I "$root/engine/src" -isystem "$root/engine/vendor"
		-isystem "$(engine_boost_directory)/include"
		-isystem "$node_root/include/node")
	case "${SERAKKI_ENGINE_LTO:-thin}" in
		off) ;;
		thin) flags+=(-flto=thin) ;;
		*) echo 'SERAKKI_ENGINE_LTO must be off or thin.' >&2; return 2 ;;
	esac
	run_engine clang++ "${flags[@]}" -MD -MF "$output/.link/addon.d" -c "$root/engine/native-addon/addon.cpp" -o "$output/.link/addon.o" || return $?
	engine_check_dependencies "$node_root" "$output/.link/build-inputs.before.json" "$sdk" "$output/.link/addon.d" || return $?
	if [[ "${argc_adapter_only:-0}" != 1 ]]; then
		if [[ "${SERAKKI_ENGINE_LTO:-thin}" == thin ]]; then flags+=(-Wl,-object_path_lto,"$output/.link/lto"); fi
		run_engine clang++ "${flags[@]}" -bundle -undefined dynamic_lookup "$output/.link/addon.o" \
			"$output/.link/libserakki-engine.a" -o "$output/.link/serakki-engine.node" || return $?
		engine_debug_artifact "$output/.link/serakki-engine.node" "$llvm" "$node_root" "$before" || return $?
	fi
	after=$(engine_build_fingerprint "$output/.link/build-inputs.after.json" "$sdk" "$llvm" "$node_root" "$resource" "$linker" native) || return $?
	[[ "$before" == "$after" ]] || {
		echo 'C++ addon inputs changed during compilation; candidate artifacts were not published.' >&2; return 1;
	}
	if [[ "${argc_adapter_only:-0}" != 1 ]]; then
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

# @cmd Build the current addon and run the explicit native desktop integration project
engine-desktop-check() {
	engine-native-build || return $?
	engine-wasm-build || return $?
	SERAKKI_ENGINE_DESKTOP_TEST=1 vitest run --no-color --project engine-desktop
}

# @cmd Verify a frozen native image, matching dSYM and retained LTO objects
# @arg manifest Path to a generated debug manifest
engine-debug-check() {
	local manifest="${argc_manifest:-.out/engine/native/serakki-engine.node.debug.json}"
	local output
	output=$(dirname "$manifest") || return $?
	[[ ! -d "$output/.build-lock" ]] || { echo 'A build still owns this debug artifact.' >&2; return 2; }
	check_engine_debug_artifact "$manifest" || return $?
	[[ ! -d "$output/.build-lock" ]] || { echo 'A build started during debug validation.' >&2; return 2; }
}

# @cmd Resolve native-addon module-relative addresses using a verified frozen dSYM
# @arg manifest! Generated C++ native-addon debug manifest path
# @arg addresses+ Module-relative hexadecimal addresses, for example 0x95ce3
engine-symbolize() {
	local manifest="${argc_manifest:?}" llvm node_root
	llvm=$(cd engine && mise where github:llvm/llvm-project) || return $?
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
execFileSync("mise", ["exec", "--", "argc", "engine-debug-check", manifest], { stdio: ["ignore", 2, 2] });
assert.ok(!existsSync(lock), "A build started during debug validation");
assert.equal(manifestHashFn(await readFile(manifest)), original, "Debug manifest changed before lookup");
const debug = JSON.parse(raw.toString("utf8"));
assert.equal(debug.artifact.path, "serakki-engine.node",
  "engine-symbolize only supports generated native-addon manifests; core executable manifests are unsupported");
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
engine-lto-probe() (
	local root="$PWD" output="$PWD/.out/engine/lto-probe" sdk llvm
	sdk=$(xcrun --sdk macosx --show-sdk-path) || return $?
	llvm=$(cd engine && mise where github:llvm/llvm-project) || return $?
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

# @cmd Compare native C++ and WASM on the same authored engine parity traces
engine-parity() {
	engine-native-build || return $?
	engine-wasm-build || return $?
	tsc -p engine/tsconfig.json --noEmit --noUnusedLocals --noUnusedParameters || return $?
	tsx engine/parity-runner.ts
}

# @cmd Compare native C++ and WASM on the same frozen benchmark matrix
# @flag --prepare-only Freeze common inputs and both artifacts without running timings
# @arg cases~ Optional named scenarios; the full matrix replaces benchmark/engine.md
engine-benchmark() {
	engine-native-build || return $?
	engine-wasm-build || return $?
	tsc -p engine/tsconfig.json --noEmit --noUnusedLocals --noUnusedParameters || return $?
	local -a args=()
	if [[ -n "${argc_prepare_only:-}" ]]; then args+=(--prepare-only); fi
	if [[ -n "${argc_cases+x}" ]]; then args+=("${argc_cases[@]}"); fi
	if [[ ${#args[@]} -gt 0 ]]; then
		tsx engine/benchmark-runner.ts "${args[@]}"
	else
		tsx engine/benchmark-runner.ts
	fi
}

# @cmd Freeze Ultra input and an existing C++ image with its verified native symbols
# @option --scenario[ultra-64|ultra-64-conditions] Stress scenario (default ultra-64)
# @arg addon Path to a prebuilt native addon (default current C++ build)
engine-profile-prepare() {
	engine-wasm-build || return $?
	local addon="${argc_addon:-.out/engine/native/serakki-engine.node}"
	argc engine-debug-check "$addon.debug.json" || return $?
	tsc -p engine/tsconfig.json --noEmit --noUnusedLocals --noUnusedParameters || return $?
	SERAKKI_BENCHMARK_ENGINE_ADDON="$addon" tsx engine/benchmark-runner.ts --native-only --prepare-only "${argc_scenario:-ultra-64}"
}

# @cmd Run finite C++ Ultra timing, liveness witness, operation clocks or native CPU sampling
# @option --mode[timing|witness|aggregate|time|counters] Observation mode (default timing)
# @option --steps <NUMBER> Measured steps after 20 warmup steps (default 100)
# @arg run! <PATH> Directory produced by engine-profile-prepare
engine-profile() {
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
	local output="$PWD/.out/engine/profile/$(date -u +%Y-%m-%dT%H-%M-%SZ)-$scenario-$profile_mode"
	local input="$run_dir/$scenario.input.json"
	argc engine-debug-check "$addon.debug.json" || return $?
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
	argc engine-debug-check "$addon.debug.json" || return $?
	shasum -a 256 "${artifacts[@]}" >"$output/after.sha256" || return $?
	cmp "$output/before.sha256" "$output/after.sha256"
}

# @cmd Format only authored C++ source and native owning tests
engine-format() {
	local source
	local -a directories=(engine/src test/engine)
	if [[ -d engine/native-addon ]]; then directories+=(engine/native-addon); fi
	if [[ -d engine/wasm ]]; then directories+=(engine/wasm); fi
	while IFS= read -r source; do
		run_engine clang-format --style="file:$PWD/engine/.clang-format" -i "$PWD/$source" || return $?
	done < <(rg --files "${directories[@]}" -g '*.cpp' -g '*.hpp' | sort)
}

# @cmd Check C++ formatting, defects and native portability
engine-lint() {
	local source sdk node_root result=0 root="$PWD"
	local -a directories=(engine/src test/engine)
	if [[ -d engine/native-addon ]]; then directories+=(engine/native-addon); fi
	sdk=$(xcrun --sdk macosx --show-sdk-path) || return $?
	node_root=$(mise where node) || return $?
	run_engine clang-tidy --config-file="$root/engine/.clang-tidy" --verify-config || return $?
	while IFS= read -r source; do
		run_engine clang-format --style="file:$root/engine/.clang-format" --dry-run --Werror "$root/$source" || result=1
		if [[ "$source" == *.cpp ]]; then
			run_engine clang-tidy --config-file="$root/engine/.clang-tidy" --header-filter="$root/engine/src/.*" --quiet "$root/$source" -- \
				-std=c++23 -arch arm64 -mmacosx-version-min=14.0 -ffp-contract=off -isysroot "$sdk" -nostdinc++ -isystem "$sdk/usr/include/c++/v1" \
				-I "$root/engine/src" -isystem "$root/engine/vendor" -isystem "$node_root/include/node" \
				-isystem "$(engine_boost_directory)/include" || result=1
		fi
	done < <(rg --files "${directories[@]}" -g '*.cpp' -g '*.hpp' | sort)
	return "$result"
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
# @option --mode <MODE> Application mode: game or mini (defaults to game)
# @option --project* <PATH> Portable projects: default first, then additional games (required)
dev() {
	local mode
	mode=$(application_mode) || return $?
	require_projects "$mode" || return $?
	prepare_native_website || return $?
	build_start "$mode" || return $?
	stage_desktop_engine darwin arm64 || return $?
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
	run_source_game_cli "${validate_arguments[@]}"
}

# @cmd Build a portable game directory from current source without preparing a desktop distribution
# @option --project! <PATH> Portable project directory; writes <PATH>/build
build-game() {
	run_source_game_cli game build --project "$argc_project"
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
	if [[ "$platform" == all || "$platform" == macos ]]; then stage_desktop_engine darwin arm64 || return $?; fi
	if [[ "$platform" != macos ]]; then stage_desktop_engine win32 x64 || return $?; fi
	if [[ "$platform" == all ]]; then
		node --input-type=module <<'JS' || return $?
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
const read = async target => JSON.parse(await readFile(`.out/desktop/engine/${target}/artifact.json`, "utf8"));
assert.equal((await read("darwin_arm64")).sourceSha256, (await read("win32_x64")).sourceSha256,
  "C++ sources changed between desktop platform builds");
JS
	fi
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
	for file in .out/desktop/build/main/index.js .out/desktop/build/main/game-engine.js \
		.out/desktop/build/main/cli/serakki.js \
		.out/desktop/build/main/build.js \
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
	stage_desktop_engine darwin arm64 || return $?
	output=".out/preview/macos/$runtime"
	application="$output/mac-arm64/$display_name.app"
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
	engine-wasm-build || return $?
	vite build --config src/application-build/config/CliViteConfig.ts || return $?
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
	engine-wasm-build || return $?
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
	engine-wasm-build || return $?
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
