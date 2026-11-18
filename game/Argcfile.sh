#!/usr/bin/env bash
set -euo pipefail

# @describe Serakki desktop Game and Studio
game_dir=$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd -P)
repo_dir=$(dirname -- "$game_dir")
export PATH="$game_dir/node_modules/.bin:$PATH"

input_path() {
	case "$1" in
		/* | [A-Za-z]:[/\\]*) printf '%s\n' "$1" ;;
		*) printf '%s/%s\n' "${ARGC_PWD:-$PWD}" "$1" ;;
	esac
}

engine() { argc --argc-run "$repo_dir/engine/Argcfile.sh" "$@"; }
napi() { argc --argc-run "$repo_dir/napi/Argcfile.sh" "$@"; }
repo_tools() { argc --argc-run "$repo_dir/tools/Argcfile.sh" "$@"; }

# @cmd Install the pinned desktop and test dependencies
install() { npm ci; }

host_addon_path() (
	source "$repo_dir/engine/build-environment.sh"
	local host
	host=$(engine_node -p 'process.platform + "_" + process.arch') || return $?
	case "$host" in
		darwin_arm64) printf '%s\n' "$repo_dir/.out/engine/native/serakki-engine.node" ;;
		win32_x64) printf '%s\n' "$repo_dir/.out/engine/native-windows/serakki-engine.node" ;;
		*) echo "Unsupported native Game host: $host" >&2; return 2 ;;
	esac
)

prepare_host_addon() {
	local addon
	addon=$(host_addon_path) || return $?
	if [[ "${SERAKKI_ENGINE_ADDON:-}" == "$addon" && -s "$addon" ]]; then return; fi
	napi build >&2 || return $?
	export SERAKKI_ENGINE_ADDON="$addon"
}

application_mode() {
	case "${argc_mode:-game}" in
		game|mini) printf '%s\n' "${argc_mode:-game}" ;;
		*) echo 'Expected application mode game or mini.' >&2; return 2 ;;
	esac
}

require_projects() {
	local index
	if [[ -z "${argc_project+x}" ]]; then
		echo 'Select game content explicitly with --project <PATH> (repeat for additional games), or use --skip-game.' >&2
		return 2
	fi
	if [[ "$1" == mini && ${#argc_project[@]} != 1 ]]; then
		echo 'A Mini distribution accepts only its default game.' >&2
		return 2
	fi
	for index in "${!argc_project[@]}"; do
		argc_project[$index]=$(input_path "${argc_project[$index]}") || return $?
	done
}

run_game_directory() {
	prepare_host_addon || return $?
	tsx src/application-build/script/gameDirectory.ts "$@"
}

run_source_game_cli() {
	prepare_host_addon || return $?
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
	diff -rq -x EULA.md -x PRIVACY.md .out/desktop/start/public/licenses "$1/../licenses" || return $?
	diff -rq .out/desktop/game "$1"
}

desktop_version() {
	node -p "require('./package.json').version"
}

clean_desktop() {
	rm -rf .out/desktop
}



prepare_desktop_assets() {
	tsx src/application-build/script/prepareDesktopAssets.ts
}

build_start() (
	tsx src/application-build/script/build.ts start "$1" || return $?
	[[ -s .out/desktop/start/public/licenses/THIRD-PARTY-NOTICES.txt ]]
)

build_steam_overlay_surface() {
    if [[ "$(uname -s)" != Darwin ]]; then return 0; fi
    mkdir -p .out/desktop/steam/osx || return $?
    xcrun clang -dynamiclib -fobjc-arc -Wall -Wextra -Werror \
        -arch arm64 -mmacosx-version-min=12.0 \
        -framework Cocoa -framework MetalKit -framework Metal \
        main/SteamOverlayView.m -o .out/desktop/steam/osx/libserakki_overlay.dylib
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
	build_start "$1" || return $?
	tsx src/application-build/script/build.ts desktop "$1" || return $?
	node --check .out/desktop/build/main/index.js || return $?
	mkdir -p .out/desktop/legal
	cp "$repo_dir/EULA.md" "$repo_dir/PRIVACY.md" .out/desktop/legal/
	rm -rf .out/desktop/steam
	mkdir -p .out/desktop/steam
	if [[ -d ../.steam/sdk/redistributable_bin ]]; then
		cp -R ../.steam/sdk/redistributable_bin/. .out/desktop/steam/ || return $?
	fi
    build_steam_overlay_surface
)

build_desktop() {
	prepare_desktop_assets || return $?
	compile_desktop "$1"
}

stage_game_directories() (
	prepare_host_addon || return $?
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
	run_game_directory "${stage_arguments[@]:1}"
)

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
	if [[ "$platform" == darwin ]]; then
		local image="$staged/serakki-engine.node"
		if [[ "$image" != /* ]]; then image="$PWD/$image"; fi
		minimum=$(engine verify-image "$image") || return $?
	fi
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
	local platform="$1" architecture="$2" root="$repo_dir" source manifest receipt native_lock pending="" destination
	case "${platform}_${architecture}" in
		darwin_arm64)
			prepare_host_addon || return $?
			source="$root/.out/engine/native/serakki-engine.node"
			manifest="$root/.out/engine/native/build-inputs.after.json"
			receipt="$root/.out/engine/native/serakki-engine.node.debug.json"
			;;
		win32_x64)
			napi build --target windows || return $?
			source="$root/.out/engine/native-windows/serakki-engine.node"
			manifest="$root/.out/engine/native-windows/build-inputs.after.json"
			receipt="$root/.out/engine/native-windows/artifact.json"
			;;
		*) echo 'Unsupported desktop C++ target.' >&2; return 2 ;;
	esac
	native_lock="${source%/*}/.build-lock"
	mkdir "$native_lock" 2>/dev/null || { echo 'A native build or stage owns this output.' >&2; return 2; }
	trap 'rm -rf -- "$pending"; rmdir "$native_lock"' EXIT
	destination="$game_dir/.out/desktop/engine/${platform}_${architecture}"
	mkdir -p "$game_dir/.out/desktop/engine" || return $?
	pending=$(mktemp -d "$game_dir/.out/desktop/engine/.stage-XXXXXX") || return $?
	node --input-type=module - "$source" "$manifest" "$receipt" "$pending" "$platform" "$architecture" "$repo_dir" <<'JS' || return $?
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFile, writeFile } from "node:fs/promises";
import { join, resolve } from "node:path";
const [source, manifestPath, receiptPath, output, platform, architecture, repository] = process.argv.slice(2);
const manifestBytes = await readFile(manifestPath);
const receiptBytes = await readFile(receiptPath);
const manifest = JSON.parse(manifestBytes), receipt = JSON.parse(receiptBytes);
assert.equal(receipt.buildInputSha256, manifest.sha256, "Native image and source manifest differ");
const sharedSource = path => /^(?:engine\/src\/|napi\/src\/).+\.(?:cpp|hpp|json)$/.test(path) ||
  ["engine/dependencies.json", "engine/mise.toml", "napi/Argcfile.sh"].includes(path);
const inputs = manifest.files.filter(({ path }) =>
  sharedSource(path) || /^(?:engine|napi)\/[^/]+\.(?:sh|mjs|toml|json)$/.test(path));
assert(inputs.some(file => file.path === "napi/src/addon.cpp"), "C++ source manifest is incomplete");
const sourceHash = createHash("sha256");
for (const file of inputs.sort((a, b) => a.path.localeCompare(b.path))) {
  const hash = createHash("sha256").update(await readFile(resolve(repository, file.path))).digest("hex");
  assert.equal(hash, file.sha256, `C++ build input changed after compilation: ${file.path}`);
  if (sharedSource(file.path)) sourceHash.update(file.path).update("\0").update(hash).update("\n");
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
				--config.mac.entitlements=resources/entitlements.mac.plist
				--config.mac.entitlementsInherit=resources/entitlements.mac.inherit.plist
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

# @cmd Build the current addon and run the explicit native desktop integration project
test-native() {
	prepare_host_addon || return $?
	SERAKKI_ENGINE_DESKTOP_TEST=1 vitest run --no-color --project engine-desktop
}

# @cmd Regenerate the portable game-project JSON Schema
# @option --project! <PATH> Portable project directory
schema() {
	tsx src/serakki-cli/serakki.ts game schema --output "$(input_path "$argc_project")/schema.json"
}

# @cmd Prepare the release, build all installers and deliver Mini to Steam test
# @flag --live Activate Mini on Steam default instead of test
# @arg version! Release version without v, for example 0.5.3
release() {
	local version ref commit notes answer project steam_user steam_build steam_branch=test
	local -a release_files=(package.json package-lock.json)
	local -a admitted_paths=(. )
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
	notes="../changelog/$ref.md"
	if [[ ! -e "$notes" ]]; then
		if [[ -z "${EDITOR:-}" ]]; then
			echo "Set EDITOR to write the missing release changelog: $notes" >&2
			return 1
		fi
		cp ../changelog/TEMPLATE.md "$notes"
		admitted_paths+=(":(top,exclude)${notes#../}")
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
		if [[ "$(git symbolic-ref --short HEAD)" != main || "$(git rev-parse HEAD)" != "$commit" || -n "$(git -C "$repo_dir" status --porcelain -- . ":(top,exclude)${notes#../}")" ]]; then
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
	if [[ ! -s ../.steam/sdk/tools/ContentBuilder/builder_osx/steamcmd.sh || ! -s ../.steam/serakki-mini/steampipe/app_build_5475010.vdf ]]; then
		echo 'Prepare the Steam uploader with argc steam-sdk and retain the Mini SteamPipe input.' >&2
		return 1
	fi
	if [[ "${argc_live:-0}" == 1 ]]; then
		steam_branch=default
		if ! jq -e 'type == "object" and (.key | type == "string" and test("^[A-Za-z0-9]+$")) and (.steamId | type == "string" and test("^[0-9]{17}$"))' ../.steam/publisher.local >/dev/null 2>&1; then
			echo 'Steam --live requires key and steamId in ignored ../.steam/publisher.local; see wiki/_internal/engineering/development.md.' >&2
			return 1
		fi
		mini_steam_public_build >/dev/null || return $?
	fi
	if [[ -f ../.steam/user.local ]]; then
		steam_user=$(cat ../.steam/user.local) || return $?
	else
		printf 'Steam builder account: ' >&2
		if ! IFS= read -r steam_user; then
			echo 'Release cancelled; no Steam account supplied.' >&2
			return 1
		fi
	fi
	if [[ ! "$steam_user" =~ ^[A-Za-z0-9_]+$ ]]; then
		echo 'Expected one Steam account name (letters, digits or underscore) in ../.steam/user.local.' >&2
		return 1
	fi
	# SteamCMD owns password/Guard prompts and cached tokens; admit login before any release mutation.
	run_steamcmd "$steam_user" 0 || return $?
	if [[ "$(git symbolic-ref --short HEAD)" != main || "$(git rev-parse HEAD)" != "$commit" || -n "$(git -C "$repo_dir" status --porcelain -- "${admitted_paths[@]}")" ]]; then
		echo 'Checkout changed during Steam login; keep local edits and retry from clean main.' >&2
		return 1
	fi
	if [[ ! -e ../.steam/user.local ]]; then
		printf '%s\n' "$steam_user" > ../.steam/user.local || return $?
	fi
	while IFS= read -r -d '' project; do
		release_files+=("../$project")
	done < <(git -C "$repo_dir" ls-files -z -- ':(top,glob)project/*/project.json')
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
	bash ../.steam/sdk/tools/ContentBuilder/builder_osx/steamcmd.sh \
		+@ShutdownOnFailedCommand 1 +@NoPromptForPassword "$no_password_prompt" \
		+login "$user" "$@" +quit
}

upload_mini_release() {
	local version="$1" commit="$2" user="$3" branch="$4" file build
	local input="$PWD/../.steam/serakki-mini/steampipe/app_build_5475010.vdf"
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
			-e 's|"ContentRoot" "../../../game/.out/steam/mini"|"ContentRoot" "../../mini"|' \
			-e 's|"BuildOutput" "../../../game/.out/steam/steampipe/mini"|"BuildOutput" "."|' \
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
	jq -r '"header = \"x-webapi-key: " + .key + "\""' ../.steam/publisher.local |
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
		--data-urlencode betakey=public --data-urlencode "steamid=$(jq -er '.steamId' ../.steam/publisher.local)"); then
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
	assert_steam_sdk ../.steam/sdk/redistributable_bin || return $?
	docker info >/dev/null || return $?
}

build_release_artifacts() (
	local -a argc_project=(../project/serakki ../project/serakki-mini)
	require_release_builder || return $?
	rm -rf .out/release .out/desktop/game .out/steam/game .out/steam/mini || return $?
	prepare_desktop_assets || return $?
	compile_desktop game || return $?
	stage_game_directories compiled || return $?
	package_desktop all release || return $?
	compile_desktop mini || return $?
	stage_built_game_directories ../project/serakki-mini || return $?
	package_desktop all release
)

# Release starts clean; Git owns rollback of the version/stamp preparation.
_release_version() (
	local version="$1" baseline="$2" file
	local -a stamp_arguments=(repository stamp-projects --repository "$repo_dir")
	shift 2
	for file in "$@"; do
		if [[ ! -f "$file" ]]; then
			echo "Missing release input: $file. Restore the complete release metadata checkout." >&2
			return 1
		fi
		case "$file" in
			package.json | package-lock.json) ;;
			*) stamp_arguments+=(--project "$(realpath "$file")") ;;
		esac
	done
	if npm version --allow-same-version --no-git-tag-version "$version" && repo_tools utils "${stamp_arguments[@]}"; then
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
	prepare_desktop_assets || return $?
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
validate() {
	local -a validate_arguments
	validate_arguments=(game validate --project "$(input_path "$argc_project")")
	if [[ "${argc_silent:-0}" == 1 ]]; then
		validate_arguments+=(--silent)
	fi
	run_source_game_cli "${validate_arguments[@]}"
}

# @cmd Build a portable game directory from current source without preparing a desktop distribution
# @option --project! <PATH> Portable project directory; writes <PATH>/build
build-project() {
	run_source_game_cli game build --project "$(input_path "$argc_project")"
}

# @cmd Build and verify unsigned local installers for one mode and selected projects
# @option --mode <MODE> Application mode: game or mini (defaults to game)
# @option --project* <PATH> Portable projects: default first, then additional games (required unless --skip-game)
# @option --platform <PLATFORM> Installer platform: all, macos (arm64) or windows (x64); defaults to all
# @flag --skip-game Compile only the application, without game content or installers
build() (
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

# @cmd Compile the application and prepare selected game content for validation
# @flag --skip-game Compile without game content
# @flag --silent Suppress bundled game warning diagnostics
# @option --mode <MODE> Application mode: game or mini (defaults to game)
# @option --project* <PATH> Portable projects: default first, then additional games
check() (
	local mode
	mode=$(application_mode) || return $?
	if [[ "${argc_skip_game:-0}" != 1 ]]; then require_projects "$mode" || return $?; fi
	prepare_desktop "$mode" "${argc_skip_game:-0}" "${argc_silent:-0}"
)

prepare_desktop() {
	local mode="$1" skip_game="$2" silent="${3:-0}"
	rm -rf .out/desktop/game || return $?
	build_desktop "$mode" || return $?
	if [[ "$skip_game" == 1 ]]; then
		mkdir -p .out/desktop/game
	else
		stage_game_directories compiled "$silent"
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
		.out/desktop/build/preload/index.cjs .out/desktop/start/public/_shell.html \
		.out/desktop/start/public/licenses/THIRD-PARTY-NOTICES.txt \
		.out/desktop/legal/EULA.md .out/desktop/legal/PRIVACY.md .out/desktop/start/server/index.mjs; do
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
	prepare_host_addon || return $?
	local before after
	before=$(node builder/gameBundleReceipt.mjs "$runtime" snapshot) || return $?
	run_game_directory verify .out/desktop/game --runtime "$runtime" || return $?
	after=$(node builder/gameBundleReceipt.mjs "$runtime" snapshot) || return $?
	[[ "$before" == "$after" ]] || { echo 'The bundled game directory changed during admission.' >&2; return 1; }
	printf '%s\n' "$after" > .out/desktop/game-inputs.json || return $?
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
		run_game_directory verify .out/desktop/game --runtime "$runtime"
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
		install_directory=$(input_path "${argc_install:-/Applications}") || return $?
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
	local application="$game_dir/.out/preview/macos/game/mac-arm64/Serakki Preview.app"
	if [[ -n "${argc_app:-}" ]]; then application=$(input_path "$argc_app") || return $?; fi
	if [[ ! -d "$application" ]]; then
		echo "Missing prepared application: $application. Run argc build-macos first, or select a built application with --app." >&2
		return 1
	fi
	local launch_arguments=()
	local launch_options=(open)
	if [[ -n "${argc_data:-}" ]]; then
		[[ -n "${argc_port:-}" ]] || { echo '--data requires an explicit --port for a separate preview process.' >&2; return 2; }
		launch_arguments+=(--data "$(input_path "$argc_data")")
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
	local archive checksum
	archive=$(input_path "$argc_archive") || return $?
	checksum=$(shasum -a 256 "$archive") || return $?
	[[ "${checksum%% *}" == 8c42792e09100988e31e3dc069de2eb1bc60702a0445bb37298ba0c54067c202 ]] || {
		echo 'Expected the unmodified official Steamworks SDK 1.65 archive.' >&2
		return 1
	}
	unzip -oq "$archive" 'sdk/redistributable_bin/*' 'sdk/tools/ContentBuilder/builder_osx/*' -d ../.steam || return $?
	chmod u+x ../.steam/sdk/tools/ContentBuilder/builder_osx/steamcmd ../.steam/sdk/tools/ContentBuilder/builder_osx/steamcmd.sh
}

# @cmd Build only the standalone product CLI
build-cli() {
	prepare_host_addon || return $?
	vite build --config src/application-build/config/CliViteConfig.ts || return $?
	cp "$SERAKKI_ENGINE_ADDON" .out/cli/serakki-engine.node || return $?
	node --check .out/cli/serakki.mjs
}

# @cmd Run the prepared standalone CLI without building
# @arg arguments~ Arguments passed to serakki-cli
preview-cli() (
	local cli
	cli="$game_dir/.out/cli/serakki.mjs"
	if [[ ! -f "$cli" ]]; then
		echo "Missing prepared CLI: $cli. Run argc build-cli first." >&2
		return 1
	fi
	if [[ "${1:-}" == -- ]]; then shift; fi
	cd -- "${ARGC_PWD:-$game_dir}" || return $?
	node "$cli" "$@"
)

# @cmd Start Serakki Press, list scenes or play one
# @arg arguments~ start | list | play <scene> [--port <PORT>]
press() {
	repo_tools press "$@"
}

package_docker() (
	local purpose="$1" image
	docker info >/dev/null || return $?
	mkdir -p .out/release .out/steam || return $?
	image=$(docker build --quiet --platform linux/amd64 --file "$game_dir/builder/Dockerfile" "$repo_dir") || return $?
	docker run --rm --platform linux/amd64 \
		--mount "type=bind,source=$PWD/.out/release,target=/project/game/.out/release" \
		--mount "type=bind,source=$PWD/.out/steam,target=/project/game/.out/steam" \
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
	assert_desktop || return $?
	node builder/gameBundleReceipt.mjs "$(compiled_desktop_mode)" verify || return $?
	package_windows_artifacts "$purpose" &
	join_packaging_jobs windows "$!"
)

run_tests() {
	prepare_host_addon || return $?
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
	if [[ -n "${argc_filters+x}" ]]; then
		local filter path
		for filter in "${argc_filters[@]}"; do
			path=$(input_path "$filter") || return $?
			if [[ -e "$path" ]]; then filter="$path"; fi
			arguments+=("$filter")
		done
	fi
	if [[ ${#arguments[@]} -gt 0 ]]; then
		run_tests "${arguments[@]}"
	else
		run_tests
	fi
}

# @cmd Typecheck Game, Studio, Electron and product tests
typecheck() { tsc -p tsconfig.json --noEmit --noUnusedLocals --noUnusedParameters; }

# @cmd Format source owned by this module
# @flag --check Check formatting without writing
# @arg paths~ File or directory filters
format() {
	if [[ "$#" == 0 ]]; then set -- .; fi
	if [[ "${argc_check:-0}" == 1 ]]; then
		./node_modules/.bin/biome format "$@"
	else
		./node_modules/.bin/biome format --write --no-errors-on-unmatched "$@"
	fi
}

# @cmd Lint source owned by this module
# @option --max-diagnostics Maximum diagnostics to display
# @arg paths~ File or directory filters
lint() {
	if [[ "$#" == 0 ]]; then set -- .; fi
	./node_modules/.bin/biome lint --max-diagnostics="${argc_max_diagnostics:-20}" "$@"
}

# @cmd Validate this module's dependency graph
# @arg paths~ Optional source paths
dc() {
	if [[ "$#" == 0 ]]; then
		set -- src main preload utility contract builder test *.config.ts
		if [[ -d ../shared ]]; then set -- "$@" ../shared; fi
	fi
	./node_modules/.bin/depcruise --config .dependency-cruiser.cjs --output-type err-long "$@"
}

if [[ "${BASH_SOURCE[0]}" != "$0" ]]; then return 0; fi
eval "$(argc --argc-eval "$game_dir/Argcfile.sh" "$@")"; exit "$?"
