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
	_infra_environment
	unset DATABASE_URL
	export SERAKKI_HOST=local SERAKKI_WEB_ENVIRONMENT=local
	unset SERAKKI_ASSET_ORIGIN SERAKKI_APP_ORIGIN SERAKKI_PUBLIC_ORIGIN SERAKKI_PREMIUM_ORIGIN SERAKKI_COMMUNITY_ORIGIN VITE_SERAKKI_CATALOG_URLS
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
	for file in osx/libsteam_api.dylib win64/steam_api64.dll linux64/libsteam_api.so; do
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
		build_arguments=(game build "$project")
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

verify_packaged_steam() {
	local resources="$1" platform="$2" architecture="$3" file native
	native="node_modules/koffi/build/koffi/${platform}_${architecture}/koffi.node"
	cmp "$native" "$resources/app.asar.unpacked/$native" || return $?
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
		macos | windows | linux) ;;
		*) echo 'Expected Steam payload platform: macos, windows or linux.' >&2; return 2 ;;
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
	local runtime identity display_name argument package_platform linux_executable=serakki
	for argument in "$@"; do
		case "$argument" in
			--mac) package_platform=darwin ;;
			--win) package_platform=win32 ;;
			--linux) package_platform=linux ;;
		esac
	done
	[[ -n "${package_platform:-}" ]] || { echo 'Select one packaging platform.' >&2; return 2; }
	runtime=$(compiled_desktop_mode) || return $?
	identity="dev.serakki.$runtime"
	display_name=$(desktop_display_name "$runtime") || return $?
	if [[ "$runtime" == mini ]]; then linux_executable=serakki-mini; fi
	SERAKKI_PACKAGE_PLATFORM="$package_platform" electron-builder \
		--config electron-builder.yml \
		--config.appId="$identity" \
		--config.productName="$display_name" \
		--config.extraMetadata.desktopName="$identity.desktop" \
		--config.linux.executableName="$linux_executable" \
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
	local architecture="${1:-x64}" unpacked=win-unpacked output=.out/desktop/release/windows
	local purpose="${2:-build}"
	if [[ "$architecture" == arm64 ]]; then unpacked=win-arm64-unpacked; fi
	bundled_game_directory >/dev/null
	ELECTRON_BUILDER_COMPRESSION_LEVEL=1 run_desktop_packager \
		--config.directories.output="$output" \
		--win \
		"--$architecture" \
		--publish never || return $?
	verify_packaged_games "$output/$unpacked/resources/game" || return $?
	if [[ "$purpose" == release ]]; then export_steam_payload windows "$output/$unpacked" || return $?; fi
	export_release_artifacts "$architecture" "$output" exe
}

package_linux_artifacts() {
	local architecture unpacked output=.out/desktop/release/linux
	local purpose="${2:-build}"
	bundled_game_directory >/dev/null
	architecture=$1
	unpacked=linux-unpacked
	if [[ "$architecture" == "arm64" ]]; then
		unpacked=linux-arm64-unpacked
	fi
	run_desktop_packager \
		--config.directories.output="$output" \
		--linux AppImage \
		"--$architecture" \
		--publish never || return $?
	verify_packaged_games "$output/$unpacked/resources/game" || return $?
	if [[ "$purpose" == release ]]; then export_steam_payload linux "$output/$unpacked" || return $?; fi
	export_release_artifacts "$architecture" "$output" AppImage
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

# @cmd Regenerate the portable game-project JSON Schema
# @option --project! <PATH> Portable project directory
game-schema() {
	tsx src/serakki-cli/serakki.ts game schema --output "$argc_project/schema.json"
}

# @cmd Synchronize application translations and remove dead static keys
translations-sync() {
	run_repo_utils translations sync --repository . --source src/translation
}

# @cmd Regenerate the renderer route tree without building the application
routes() {
	run_repo_utils repository routes --repository .
}

translations_check() {
	run_repo_utils translations check --repository . --source src/translation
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
			echo 'Steam --live requires key and steamId in ignored .steam/publisher.local; see DEVELOPMENT.md.' >&2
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
	for file in 'windows/Serakki Mini.exe' 'macos/Serakki Mini.app/Contents/MacOS/Serakki Mini' linux/serakki-mini; do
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
	package_desktop all x64 release || return $?
	compile_desktop mini || return $?
	stage_built_game_directories game/serakki-mini || return $?
	package_desktop all x64 release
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
# @option --mode <MODE> Application mode: game or mini (defaults to game)
# @option --project* <PATH> Portable projects: default first, then additional games (required)
dev() {
	local mode
	mode=$(application_mode) || return $?
	require_projects "$mode" || return $?
	prepare_native_website || return $?
	build_start "$mode" || return $?
    build_steam_overlay_surface || return $?
	stage_game_directories source
	SERAKKI_DEV_CONTROL="${argc_control:-0}" tsx src/application-build/script/build.ts dev "$mode"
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
	validate_arguments=(game validate "$argc_project")
	if [[ "${argc_silent:-0}" == 1 ]]; then
		validate_arguments+=(--silent)
	fi
	tsx src/serakki-cli/serakki.ts "${validate_arguments[@]}"
}

# @cmd Build a portable game directory from current source without preparing a desktop distribution
# @option --project! <PATH> Portable project directory; writes <PATH>/build
build-game() {
	tsx src/serakki-cli/serakki.ts game build "$argc_project"
}

# @cmd Build and verify unsigned local installers for one mode and selected projects
# @option --mode <MODE> Application mode: game or mini (defaults to game)
# @option --project* <PATH> Portable projects: default first, then additional games (required unless --skip-game)
# @option --platform <PLATFORM> Installer platform: all, macos, windows or linux (defaults to all)
# @option --arch <ARCH> Windows/Linux architecture: x64 or arm64 (defaults to x64); macOS stays arm64
# @flag --skip-game Compile only the application, without game content or installers
build-desktop() (
	local mode platform="${argc_platform:-all}" architecture="${argc_arch:-x64}"
	mode=$(application_mode) || return $?
	if [[ "${argc_skip_game:-0}" != 1 ]]; then require_projects "$mode" || return $?; fi
	case "$platform" in
		all | macos | windows | linux) ;;
		*) echo 'Expected installer platform: all, macos, windows or linux.' >&2; return 2 ;;
	esac
	case "$architecture" in
		x64 | arm64) ;;
		*) echo 'Expected Windows/Linux architecture: x64 or arm64.' >&2; return 2 ;;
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
		package_desktop "$platform" "$architecture"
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
	local platform="$1" architecture="$2" purpose="${3:-build}"
	local -a jobs=()
	case "$platform" in
		all | macos | windows | linux) ;;
		*) echo 'Expected installer platform: all, macos, windows or linux.' >&2; return 2 ;;
	esac
	case "$architecture" in
		x64 | arm64) ;;
		*) echo 'Expected Windows/Linux architecture: x64 or arm64.' >&2; return 2 ;;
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
		package_macos_artifacts "$purpose" &
		jobs+=(macos "$!")
	fi
	if [[ "$platform" == all ]]; then
		package_docker "$architecture" "$purpose" windows linux &
		jobs+=(docker "$!")
	elif [[ "$platform" != macos ]]; then
		package_docker "$architecture" "$purpose" "$platform" &
		jobs+=(docker "$!")
	fi
	join_packaging_jobs "${jobs[@]}"
)

assert_desktop() {
	local file actual_version
	for file in .out/desktop/build/main/index.js .out/desktop/build/main/cli/serakki.js \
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
# @option --data-root <PATH> Isolate application data for this preview (requires --port)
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
	if [[ -n "${argc_data_root:-}" ]]; then
		[[ -n "${argc_port:-}" ]] || { echo '--data-root requires an explicit --port for a separate preview process.' >&2; return 2; }
		launch_options+=(--env "SERAKKI_DATA_ROOT=$argc_data_root")
	fi
	if [[ "${argc_steam:-0}" == 1 ]]; then launch_arguments+=(--steam); fi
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

# @cmd Prepare current Mini content and open the local Steam shot recorder server
# @flag --build-only Verify the recorder bundle without starting its server
steam-capture() {
	build-cli
	node .out/cli/serakki.mjs game build game/serakki-mini --silent
	if [[ "${argc_build_only:-0}" == 1 ]]; then
		vite build --config .steam/serakki-mini/capture/vite.config.ts
	else
		vite --config .steam/serakki-mini/capture/vite.config.ts
	fi
}

# @cmd Open the prepared Mini gallery Preview with isolated local saves and Studio data
steam-preview() {
	local application='.out/preview/macos/game/mac-arm64/Serakki Preview.app/Contents/MacOS/Serakki'
	if [[ ! -x "$application" ]]; then
		echo 'Build the current Mac Preview with Mini first.' >&2
		return 1
	fi
	SERAKKI_DATA_ROOT="$PWD/.out/steam-mini/native-data" "$application" --port 32310 --serakki-parallel-preview
}

# @cmd Prepare native Mini gallery saves from the currently open MCP Board
steam-gallery() {
	tsx .steam/serakki-mini/capture/gallery.ts
}

# @cmd Frame the selected native Game screenshots at 16:9 for the Steam gallery
steam-gallery-export() {
	local shot index=0 filename expected actual donor_y filter
	local framing='crop=trunc(iw/16)*16:trunc(iw/16)*9,scale=2560:1440:flags=lanczos'
	local -a shots=(03-colour-galleries 09-haunted-castle 10-royal-nursery 06-shrine-garden 04-observatory 05-mirror-archive 08-clock-archive 01-clearing)
	for shot in "${shots[@]}"; do
		[[ -f ".out/steam-mini/gallery/raw/$shot.jpg" ]] || { echo "Missing native capture: $shot" >&2; return 1; }
		# The two cursor repairs belong to these exact captures, never a future scene.
		expected=''
		case "$shot" in
			03-colour-galleries) expected=f5921d6e9411b1895df14045f7867337c68080504426ab4d31fab1acff64395c ;;
			05-mirror-archive) expected=d79be5b2b11fab43851db5c8e5a3f4369219387f564573db26a24a77b6bbd91f ;;
		esac
		if [[ -n "$expected" ]]; then
			actual=$(shasum -a 256 ".out/steam-mini/gallery/raw/$shot.jpg") || return $?
			[[ "${actual%% *}" == "$expected" ]] || { echo "Reinspect cursor repair for changed capture: $shot" >&2; return 1; }
		fi
	done
	mkdir -p .steam/serakki-mini/assets/screenshots || return $?
	for shot in "${shots[@]}"; do
		index=$((index + 1))
		printf -v filename '%02d-%s.jpg' "$index" "${shot#*-}"
		donor_y=''
		case "$shot" in
			03-colour-galleries) donor_y=246 ;;
			05-mirror-archive) donor_y=370 ;;
		esac
		filter="[0:v]${framing}[gallery]"
		if [[ -n "$donor_y" ]]; then
			# Copy a clean, identical-colour tile interior over cursor and halo only.
			filter="[0:v]split[board][donor];[donor]crop=256:256:1600:${donor_y}[patch];[board][patch]overlay=1600:956:format=auto,${framing}[gallery]"
		fi
		ffmpeg -hide_banner -loglevel error -y -i ".out/steam-mini/gallery/raw/$shot.jpg" \
			-filter_complex "$filter" -map '[gallery]' \
			-frames:v 1 -q:v 2 ".steam/serakki-mini/assets/screenshots/$filename" || return $?
	done
}

# @cmd Typecheck the non-shipping Steam capture tool and its exact imports
steam-capture-check() {
	tsc --project .steam/serakki-mini/capture/tsconfig.json --noUnusedLocals --noUnusedParameters
}

# @cmd Export one verified chapter of the Mini magpie sequence
# @arg recording! Raw WebM chapter produced by steam-capture
steam-export() {
	local output=.steam/serakki-mini/assets details part background prefix duration fade clip_start cut_start cut_end dissolve_start
	details=$(node --input-type=module - "$argc_recording" <<'NODE'
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
const path = process.argv[2];
if (!path.endsWith('.webm')) throw new Error('Select the raw WebM recording.');
const proof = JSON.parse(readFileSync(path.replace(/\.webm$/, '.json'), 'utf8'));
const hash = createHash('sha256').update(readFileSync(path)).digest('hex');
if (proof.stock !== undefined || proof.verified !== true || proof.masterHash !== hash || proof.cursor !== true || ![1, 2, 3].includes(proof.part) || !/^#[0-9a-f]{6}$/.test(proof.background ?? '')) throw new Error('Recording has no matching verified About chapter and cursor proof.');
let start = 0, cutStart = 0, cutEnd = 0, dissolveStart = 0;
if (proof.aboutVersion === 2 && proof.part === 3) {
  const marker = (type) => proof.events.find((event) => event.type === type)?.atMs / 1000;
  start = marker('about-story-start');
  cutStart = marker('about-wait-cut-start');
  cutEnd = marker('about-wait-cut-end');
  if (![start,cutStart,cutEnd].every(Number.isFinite) || start < 0 || cutStart < start + 1 || cutEnd <= cutStart) throw new Error('Missing About v02 editorial markers.');
  dissolveStart = cutStart - start - 0.25;
}
console.log([proof.part,proof.background.slice(1),start,cutStart,cutEnd,dissolveStart].join(':'));
NODE
	) || return $?
	IFS=: read -r part background clip_start cut_start cut_end dissolve_start <<< "$details"
	case "$part" in
		1) prefix=magpie-01-stick; duration=6; fade=5.65 ;;
		2) prefix=magpie-02-fire; duration=6; fade=5.65 ;;
		3) prefix=magpie-03-apple; duration=12; fade=11.65 ;;
	esac
	mkdir -p "$output"
	if [[ "$cut_end" != 0 ]]; then
		ffmpeg -y -i "$argc_recording" -f lavfi -i anullsrc=channel_layout=stereo:sample_rate=48000 \
			-filter_complex "[0:v]fps=30,settb=AVTB,format=yuv420p,split[head][tail];[head]trim=start=$clip_start:end=$cut_start,setpts=PTS-STARTPTS[a];[tail]trim=start=$cut_end,setpts=PTS-STARTPTS[b];[a][b]xfade=transition=fade:duration=0.25:offset=$dissolve_start,format=yuv420p[edited]" \
			-map '[edited]' -map 1:a -c:v libx264 -crf 18 -preset medium -c:a aac -b:a 192k -shortest -movflags +faststart "$output/$prefix.en.mp4" || return $?
	else
		ffmpeg -y -i "$argc_recording" -f lavfi -i anullsrc=channel_layout=stereo:sample_rate=48000 \
			-vf 'scale=1920:1080:flags=lanczos,fps=30,format=yuv420p' -c:v libx264 -crf 18 -preset medium \
			-c:a aac -b:a 192k -shortest -movflags +faststart "$output/$prefix.en.mp4" || return $?
	fi
	ffmpeg -y -i "$output/$prefix.en.mp4" -t "$duration" \
		-vf "scale=1170:658:flags=lanczos,fps=30,format=yuv420p,tpad=stop_mode=clone:stop_duration=3,fade=t=in:st=0:d=0.2:color=0x$background,fade=t=out:st=$fade:d=0.35:color=0x$background,format=yuv420p" \
		-c:v libx264 -crf 19 -preset medium -an -movflags +faststart "$output/$prefix.mp4" || return $?
	ffmpeg -y -i "$output/$prefix.mp4" \
		-vf 'fps=15,scale=780:-1:flags=lanczos,split[a][b];[a]palettegen=stats_mode=diff[p];[b][p]paletteuse=dither=sierra2_4a' \
		-loop 0 "$output/$prefix.gif" || return $?
	ffmpeg -y -ss 4 -i "$output/$prefix.en.mp4" -frames:v 1 "$output/$prefix.png"
}

# @cmd Export one verified trailer stock shot without changing About-page assets
# @arg recording! Raw WebM shot produced by steam-capture
steam-stock-export() {
	local prefix output=.steam/serakki-mini/assets/trailer
	prefix=$(node --input-type=module - "$argc_recording" <<'NODE'
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
const path = process.argv[2];
if (!path.endsWith('.webm')) throw new Error('Select a raw WebM recording.');
const proof = JSON.parse(readFileSync(path.replace(/\.webm$/, '.json'), 'utf8'));
const hash = createHash('sha256').update(readFileSync(path)).digest('hex');
if (proof.verified !== true || proof.masterHash !== hash || proof.cursor !== true || !/^\d{2}-[a-z-]+$/.test(proof.stock ?? '') || !proof.checkpoints?.length) throw new Error('Stock shot has no matching verified checkpoints and master hash.');
console.log(proof.stock);
NODE
	) || return $?
	mkdir -p "$output" || return $?
	ffmpeg -hide_banner -loglevel error -y -i "$argc_recording" \
		-vf 'fps=30,format=yuv420p' -c:v libx264 -crf 17 -preset medium -an \
		-movflags +faststart "$output/$prefix.mp4" || return $?
	ffmpeg -hide_banner -loglevel error -y -sseof -1 -i "$output/$prefix.mp4" \
		-frames:v 1 "$output/$prefix.jpg"
}

# @cmd Export the latest verified take per trailer shot and rebuild its local review gallery
steam-stock-review() {
	node --input-type=module <<'NODE'
import { readFileSync, readdirSync, writeFileSync, mkdirSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
const directory = '.out/steam-mini/recordings';
const output = '.steam/serakki-mini/assets/trailer';
const selected = new Map();
for (const name of readdirSync(directory).filter(name => /^take-\d+\.json$/.test(name)).sort()) {
  const proof = JSON.parse(readFileSync(`${directory}/${name}`, 'utf8'));
  if (proof.stock && proof.verified) selected.set(proof.stock, { proof, recording: `${directory}/${name.replace(/\.json$/, '.webm')}` });
}
if (selected.size === 0) throw new Error('No verified stock takes.');
mkdirSync(output, { recursive: true });
const selectedShots = [...selected.values()].sort((a, b) => a.proof.stock.localeCompare(b.proof.stock));
for (const shot of selectedShots) {
  execFileSync('argc', ['steam-stock-export', shot.recording], { stdio: 'inherit' });
  const video = `${output}/${shot.proof.stock}.mp4`;
  shot.duration = Number(execFileSync('ffprobe', ['-v', 'error', '-show_entries', 'format=duration', '-of', 'default=nw=1:nk=1', video], { encoding: 'utf8' }).trim());
  shot.exportHash = createHash('sha256').update(readFileSync(video)).digest('hex');
}
mkdirSync('.out/steam-mini/stock', { recursive: true });
writeFileSync('.out/steam-mini/stock/selected.json', JSON.stringify(selectedShots, null, 2) + '\n');
const escape = text => String(text).replace(/[&<>"']/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char]);
const cards = selectedShots.map(({ proof, duration }) => `<article><h2>${escape(proof.stock)} · ${duration.toFixed(1)} s</h2><p>${escape(proof.title)}</p><video controls loop preload="none" poster="${proof.stock}.jpg" src="${proof.stock}.mp4"></video><p>${proof.checkpoints.length} verified gameplay checkpoints · <a href="${proof.stock}.mp4">1080p master</a></p></article>`).join('\n');
writeFileSync(`${output}/index.html`, `<!doctype html><html lang="en"><meta charset="utf-8"><title>Serakki Mini — trailer shot bank</title><style>body{margin:0;padding:40px;background:#1c1223;color:#f7f0e4;font:17px/1.5 system-ui}h1{font-size:42px;margin:0}h2{font-size:20px;margin:0}a{color:#f05bb8}main{display:grid;grid-template-columns:1fr 1fr;gap:32px;margin-top:32px}article{padding:20px;background:#271c2f;border-radius:14px}video{display:block;width:100%;aspect-ratio:16/9;background:#1c1428}p{color:#c9b9c9;margin:8px 0 14px}</style><h1>What if…?</h1><p>Serakki Mini · ${selectedShots.length} real gameplay source shots · silent, staged, repeatable · not a finished trailer</p><p>Close-ups and camera reveals over the actual Mini renderer. Each shot starts independently. The existing apple/magpie About sequence is excluded.</p><main>${cards}</main></html>`);
console.log(`Prepared ${selectedShots.length} shots: ${output}/index.html`);
NODE
}

# @cmd Render the current local Mini trailer cut from its reusable editorial timeline
# @arg timeline Editorial JSON (defaults to .steam/serakki-mini/capture/intro-v05.json)
steam-trailer() {
	tsx .steam/serakki-mini/capture/montage.ts "${argc_timeline:-.steam/serakki-mini/capture/intro-v05.json}"
}

# @cmd Mix selected Serakki music and synchronized SFX over the unchanged Mini trailer picture
# @arg mix Audio JSON (defaults to .steam/serakki-mini/capture/intro-v05-audio.json)
steam-trailer-audio() {
	tsx .steam/serakki-mini/capture/audio.ts "${argc_mix:-.steam/serakki-mini/capture/intro-v05-audio.json}"
}

# @cmd Export the selected layered Mini Store/Library artwork and native icons for local review
steam-graphics() {
	tsx .steam/serakki-mini/capture/capsules.ts
}

package_docker() (
	local architecture="$1" purpose="$2" image
	shift 2
	docker info >/dev/null || return $?
	mkdir -p .out/release .out/steam || return $?
	image=$(docker build --quiet --platform linux/amd64 --file electron/builder/Dockerfile .) || return $?
	docker run --rm --platform linux/amd64 \
		--mount "type=bind,source=$PWD/.out/release,target=/project/.out/release" \
		--mount "type=bind,source=$PWD/.out/steam,target=/project/.out/steam" \
		--volume serakki-electron-cache:/root/.cache/electron \
		--volume serakki-builder-cache:/root/.cache/electron-builder \
		"$image" bash -c 'source Argcfile.sh; package_docker_platforms "$@"' -- "$architecture" "$purpose" "$@"
)

package_docker_platforms() (
	local architecture="$1" purpose="$2" platform
	local -a jobs=()
	shift 2
	case "$architecture" in
		x64 | arm64) ;;
		*) echo 'Expected Windows/Linux architecture: x64 or arm64.' >&2; return 2 ;;
	esac
	case "$purpose" in
		build | release) ;;
		*) echo 'Expected packaging purpose: build or release.' >&2; return 2 ;;
	esac
	case "$#:$*" in
		"1:windows" | "1:linux" | "2:windows linux" | "2:linux windows") ;;
		*) echo 'Select Windows, Linux or both exactly once for Docker packaging.' >&2; return 2 ;;
	esac
	trap 'trap "" INT TERM; wait; exit 130' INT
	trap 'trap "" INT TERM; wait; exit 143' TERM
	# One immutable image supplies both targets; each packaged tree is still checked in full.
	prepare_package || return $?
	for platform in "$@"; do
		case "$platform" in
			windows) package_windows_artifacts "$architecture" "$purpose" & ;;
			linux) package_linux_artifacts "$architecture" "$purpose" & ;;
		esac
		jobs+=("$platform" "$!")
	done
	join_packaging_jobs "${jobs[@]}"
)

prepare_website() {
	unset SERAKKI_PREMIUM_KEY SERAKKI_CATALOG_STORAGE SERAKKI_CATALOG_PUBLICATION_STORAGE
	tsx src/site-build/main.ts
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
	format_check
	lint_check
	build-web
	translations_check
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
	local domain target name origin
	export SERAKKI_HOST=cloud SERAKKI_WEB_ENVIRONMENT=local
	export SERAKKI_APP_ORIGIN=https://serakki.localhost:1355
	export SERAKKI_ASSET_ORIGIN="$SERAKKI_APP_ORIGIN"
	# Local source uses the same workspace limit Terraform deploys into the API.
	export SERAKKI_REGISTRATION_LIMIT
	SERAKKI_REGISTRATION_LIMIT="$(jq -er '.dev.auth.limit | select(type == "number" and . >= 0 and floor == .)' infra/workspace.json)" || return $?
	domain="$(jq -er '.dev.domain' infra/workspace.json)" || return $?
	name="$(jq -er '.dev.dns.cdn.name' infra/workspace.json)" || return $?
	export VITE_SERAKKI_STRIPE_CATALOG_URL="https://$name.$domain/catalog/stripe.json"
	for target in public premium community; do
		name="$(jq -er --arg target "$target" '.dev.dns[$target].name' infra/workspace.json)" || return $?
		origin="https://$name.$domain"
		case "$target" in
			public) export SERAKKI_PUBLIC_ORIGIN="$origin" ;;
			premium) export SERAKKI_PREMIUM_ORIGIN="$origin" ;;
			community) export SERAKKI_COMMUNITY_ORIGIN="$origin" ;;
		esac
	done
	export VITE_SERAKKI_CATALOG_URLS
	VITE_SERAKKI_CATALOG_URLS="$(jq -cn --arg public "$SERAKKI_PUBLIC_ORIGIN" --arg premium "$SERAKKI_PREMIUM_ORIGIN" --arg community "$SERAKKI_COMMUNITY_ORIGIN" '[$public, $premium, $community]')" || return $?
}

# @cmd Build the local web application into the shared disposable web output without credentials
# @option --mode <MODE> Application mode: game or mini (defaults to game)
build-web() (
	_infra_no_arguments build-web "$@" || return $?
	local mode
	mode=$(application_mode) || return $?
	_infra_environment
	unset BUNNYNET_API_KEY NEON_API_KEY RESEND_API_KEY DATABASE_URL SERAKKI_AUTH_SECRET SERAKKI_PREMIUM_KEY SERAKKI_CATALOG_STORAGE SERAKKI_CATALOG_PUBLICATION_STORAGE
	unset SERAKKI_USER_DATA_KEY SERAKKI_USER_DATA_STORAGE SERAKKI_AUTH_MAIL_KEY
	_web_local_environment || return $?
	# One writer owns this disposable output; failed preparation cannot retain a previous app.
	rm -rf .out/web-build
	prepare_website || return $?
	tsx src/application-build/script/build.ts start "$mode"
)

# @cmd Serve current web source with HMR against cloud dev over local HTTPS
dev-web() (
	_infra_no_arguments dev-web "$@" || return $?
	_web_local_start dev
)

# @cmd Run the prepared local HTTPS application against cloud dev
preview-web() (
	_infra_no_arguments preview-web "$@" || return $?
	local file
	for file in .out/web-build/server/index.mjs .out/web-build/client/index.html .out/web-build/client/_shell.html; do
		if [[ ! -f "$file" ]]; then
			echo "Missing prepared web application: $file. Run argc build-web first." >&2
			return 1
		fi
	done
	_web_local_start preview
)

_web_local_start() (
	if [[ "$(uname -s)" != Darwin ]]; then echo 'Local HTTPS web commands support macOS only.' >&2; return 1; fi
	local server="$1" environment=dev _infra_dir _infra_bucket _infra_region _infra_key _infra_zone_id
	unset DATABASE_URL S3_ENDPOINT S3_REGION S3_BUCKET S3_ACCESS_KEY_ID S3_SECRET_ACCESS_KEY SERAKKI_AUTH_SECRET SERAKKI_PREMIUM_KEY SERAKKI_CATALOG_STORAGE SERAKKI_CATALOG_PUBLICATION_STORAGE BUNNYNET_API_KEY NEON_API_KEY RESEND_API_KEY
	unset SERAKKI_USER_DATA_KEY SERAKKI_USER_DATA_STORAGE SERAKKI_AUTH_MAIL_KEY
	unset STRIPE_SECRET_KEY STRIPE_PUBLIC_KEY STRIPE_API_KEY STRIPE_ACCOUNT TF_VAR_stripe TF_VAR_stripe_public SERAKKI_STRIPE_OFFERS SERAKKI_CHECKOUT_POLICY
	_infra_prepare app
	_infra_provider_config "$_infra_dir/.terraform/providers" || return $?
	_infra_require_secrets
	_infra_require_backend
	if [[ "$server" == dev ]]; then
		_web_local_environment
		prepare_website
	fi
	portless --version >/dev/null
	# The shared proxy never receives runtime credentials; only its application child reads dev state.
	portless proxy start --https --port 1355
	if [[ "$(portless get serakki --no-worktree)" != https://serakki.localhost:1355 ]]; then
		echo 'Portless is already running with different HTTPS/domain settings. Stop that proxy before starting Serakki preview.' >&2
		return 1
	fi
	export SERAKKI_WEB_SERVER="$server"
	export -f _web_local_run _web_local_app _web_local_environment
	# Portless owns the port, child lifetime and route cleanup; SOPS runs only in that child.
	exec portless --name serakki -- bash -c _web_local_run
)

_web_local_run() {
	set -euo pipefail
	set +x
	# Chrome resolves .localhost itself; Safari and Node use the macOS resolver.
	if ! node --input-type=module <<'NODE'
import { lookup } from "node:dns/promises";
try {
  const { address } = await lookup("serakki.localhost");
  if (address !== "127.0.0.1" && address !== "::1") process.exit(1);
} catch { process.exit(1); }
NODE
	then
		local sync_command
		sync_command="$(printf '%q ' env "PATH=$PATH" "PORTLESS_STATE_DIR=${PORTLESS_STATE_DIR:-$HOME/.portless}" "$(mise which portless)" hosts sync)"
		osascript - "$sync_command" <<'APPLESCRIPT'
on run arguments
  do shell script (item 1 of arguments) with administrator privileges
end run
APPLESCRIPT
	fi
	exec sops exec-env --same-process infra/secrets.dev.enc.json 'exec bash -c _web_local_app'
}

_web_local_app() {
	set -euo pipefail
	set +x
	unset STRIPE_SECRET_KEY STRIPE_PUBLIC_KEY STRIPE_API_KEY STRIPE_ACCOUNT TF_VAR_stripe TF_VAR_stripe_public SERAKKI_STRIPE_OFFERS SERAKKI_CHECKOUT_POLICY
	local runtime name value
	_web_local_environment
	export APP_ENV=dev
	printf 'Loading cloud dev runtime configuration...\n'
	runtime="$(TF_WORKSPACE=dev terraform -chdir=infra/app show -json | jq -ce '
		select(.values.outputs.environment.value.name == "dev") |
		.values.root_module.resources |
		(map(select(.address == "neon_project.app"))[0].values.connection_uri) as $database |
		(map(select(.address == "neon_function.api"))[0].values.environment_variables) + {DATABASE_URL: $database}
	')"
	for name in DATABASE_URL SERAKKI_AUTH_SECRET SERAKKI_AUTH_MAIL_KEY SERAKKI_AUTH_MAIL_SENDER SERAKKI_AUTH_MAIL_NAME SERAKKI_AUTH_ORIGINS SERAKKI_PREMIUM_KEY SERAKKI_CATALOG_STORAGE SERAKKI_CATALOG_PUBLICATION_STORAGE SERAKKI_PUBLIC_ORIGIN SERAKKI_PREMIUM_ORIGIN SERAKKI_COMMUNITY_ORIGIN SERAKKI_USER_DATA_ORIGIN SERAKKI_USER_DATA_KEY SERAKKI_USER_DATA_STORAGE STRIPE_API_KEY STRIPE_PUBLIC_KEY SERAKKI_STRIPE_OFFERS SERAKKI_CHECKOUT_POLICY; do
		if ! value="$(jq -er --arg name "$name" '.[$name] | select(type == "string" and length > 0)' <<<"$runtime")"; then
			printf 'Missing deployed dev runtime setting: %s. Run argc deploy dev.\n' "$name" >&2
			return 1
		fi
		export "$name=$value"
	done
	unset runtime value BUNNYNET_API_KEY NEON_API_KEY RESEND_API_KEY AWS_ACCESS_KEY_ID AWS_SECRET_ACCESS_KEY
	unset STRIPE_SECRET_KEY STRIPE_ACCOUNT TF_VAR_stripe TF_VAR_stripe_public
	if [[ "$SERAKKI_WEB_SERVER" == dev ]]; then
		printf '\nSerakki dev (HMR, cloud dev): https://serakki.localhost:1355\nCtrl+C stops this server and removes its route.\n'
		exec vite --host 127.0.0.1 --port "$PORT" --strictPort
	fi
	printf '\nSerakki preview (cloud dev): https://serakki.localhost:1355\nCtrl+C stops this server and removes its route.\n'
	exec srvx --prod --host 127.0.0.1 --port "$PORT" --static "$PWD/.out/web-build/client" "$PWD/.out/web-build/server/index.mjs"
}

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
		# Publishable keys configure Stripe.js; they cannot authorize management API probes.
		if [[ -z "$url" ]]; then break; fi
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
	local org selection name label url header
	_infra_setup_identity || return $?
	_infra_secrets='{}'
	if [[ -e "infra/secrets.$environment.enc.json" ]]; then
		_infra_secrets="$(sops decrypt "infra/secrets.$environment.enc.json" | jq -e 'select(type == "object")')" || return $?
	fi
	org="$(jq -er --arg environment "$environment" '.[$environment].neon.org' infra/workspace.json)" || return $?
	_infra_setup_key BUNNYNET_API_KEY 'Bunny account API key' 'https://api.bunny.net/storagezone' 'AccessKey: ' || return $?
	_infra_setup_key NEON_API_KEY 'Neon organization API key' "https://console.neon.tech/api/v2/projects?org_id=$org" 'Authorization: Bearer ' || return $?
	_infra_setup_key RESEND_API_KEY 'Resend full-access API key' 'https://api.resend.com/domains' 'Authorization: Bearer ' || return $?
	_infra_setup_key STRIPE_API_KEY 'Stripe API key' 'https://api.stripe.com/v1/products?limit=1' 'Authorization: Bearer ' || return $?
	_infra_setup_key STRIPE_PUBLIC_KEY 'Stripe publishable key' '' '' || return $?
	# Rotation is part of this same guided command, including still-valid keys.
	while :; do
		printf 'Update a saved key? [bunny/neon/resend/stripe/stripe-public; Enter to continue]: ' >&2
		IFS= read -r selection || selection=
		case "$selection" in
			'') return ;;
			bunny) name=BUNNYNET_API_KEY; label='Bunny account API key'; url='https://api.bunny.net/storagezone'; header='AccessKey: ' ;;
			neon) name=NEON_API_KEY; label='Neon organization API key'; url="https://console.neon.tech/api/v2/projects?org_id=$org"; header='Authorization: Bearer ' ;;
			resend) name=RESEND_API_KEY; label='Resend full-access API key'; url='https://api.resend.com/domains'; header='Authorization: Bearer ' ;;
			stripe) name=STRIPE_API_KEY; label='Stripe API key'; url='https://api.stripe.com/v1/products?limit=1'; header='Authorization: Bearer ' ;;
			stripe-public) name=STRIPE_PUBLIC_KEY; label='Stripe publishable key'; url=; header= ;;
			*) echo 'Choose bunny, neon, resend, stripe, stripe-public or press Enter.' >&2; continue ;;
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
	sops exec-env "infra/secrets.$environment.enc.json" "export TF_VAR_stripe=\$STRIPE_API_KEY TF_VAR_stripe_public=\$STRIPE_PUBLIC_KEY; unset STRIPE_SECRET_KEY STRIPE_PUBLIC_KEY STRIPE_ACCOUNT TF_WORKSPACE; ${workspace:+export TF_WORKSPACE=$workspace;} $command"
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
	sops exec-env "infra/secrets.$environment.enc.json" "unset NEON_API_KEY RESEND_API_KEY STRIPE_SECRET_KEY STRIPE_PUBLIC_KEY STRIPE_API_KEY STRIPE_ACCOUNT; export TF_WORKSPACE=default TF_VAR_state_zone_id=$_infra_zone_id; terraform -chdir=infra/bootstrap init -reconfigure -backend-config=.backend.s3.tfbackend" || return $?
	_infra_require_backend || return $?
	sops exec-env "infra/secrets.$environment.enc.json" "unset NEON_API_KEY RESEND_API_KEY STRIPE_SECRET_KEY STRIPE_PUBLIC_KEY STRIPE_API_KEY STRIPE_ACCOUNT; export TF_WORKSPACE=default TF_VAR_state_zone_id=$_infra_zone_id; terraform -chdir=infra/bootstrap apply" || return $?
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
infra-plan() (
	local _infra_dir _infra_bucket _infra_region _infra_key _infra_zone_id environment
	_infra_target infra-plan "$@" || return $?
	_infra_prepare app || return $?
	_infra_provider_config "$_infra_dir/.terraform/providers" || return $?
	_infra_require_secrets || return $?
	_infra_require_backend || return $?
	_infra_app_exec '' workspace select "$environment"
	_infra_app_exec "$environment" plan "-out=$PWD/.out/terraform/plan-$environment.tfplan"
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

# @cmd Guide setup, build, plan and publication of one environment through Terraform
# @arg environment! Workspace configured in infra/workspace.json
# @flag --skip-binaries Publish hosted content while retaining existing desktop installers
deploy() (
	local environment
	local -a publication_arguments
	_infra_target deploy "${argc_environment:-}" || return $?
	_infra_environment
	_infra_preflight || return $?
	if [[ "${argc_skip_binaries:-0}" != 1 ]]; then build_release_artifacts || return $?; fi
	_infra_setup || return $?
	if [[ "${argc_skip_binaries:-0}" == 1 ]]; then
		# Hosted terminal owners include their publication dependencies, never installer uploads/purges.
		publication_arguments=(
			-target=terraform_data.frontend_purge
			-target=terraform_data.cdn_purge
			-target=terraform_data.discovery_purge
			-target=s3sync_prune.public
			-target=s3sync_prune.premium
			-target=s3sync_prune.community
			-target=bunnynet_pullzone_edgerule.user_data_headers
			-target=bunnynet_pullzone_edgerule.user_data_read_only
			-target=bunnynet_pullzone_edgerule.file_head
		)
	else
		# Only the fresh desktop recipe may hand prepared game directories to the hosted compiler.
		export TF_VAR_prepared
		TF_VAR_prepared="$(jq -cn --arg root "$PWD" '
			["serakki", "serakki-mini", "serakki-web"]
			| map({key: ($root + "/game/" + .), value: ($root + "/game/" + . + "/build")})
			| from_entries
		')" || return $?
	fi
	# Resend returns API-owned DNS cardinality; prepare its existing resource identities first.
	# Both phases remain Terraform plans/applies. Only the complete graph compiles hosted content.
	if [[ "${argc_skip_binaries:-0}" == 1 ]]; then
		_infra_app_exec "$environment" apply -var=publish_binaries=false -target=resend_domain.mail -target=resend_api_key.auth || return $?
		_infra_app_exec "$environment" apply -var=publish_binaries=false "${publication_arguments[@]}"
	else
		_infra_app_exec "$environment" apply -target=resend_domain.mail -target=resend_api_key.auth || return $?
		_infra_app_exec "$environment" apply
	fi
)

# @cmd Refresh public game catalogs outside deployment; Terraform already owns normal deployment publication
# @arg environment! Workspace configured in infra/workspace.json
game-catalog-refresh() (
	local environment _infra_dir _infra_bucket _infra_region _infra_key _infra_zone_id command
	_infra_target game-catalog-refresh "$@" || return $?
	_infra_prepare app || return $?
	_infra_provider_config "$_infra_dir/.terraform/providers" || return $?
	_infra_require_secrets || return $?
	_infra_require_backend || return $?
	export -f _game_catalog_refresh
	command="$(printf '%q ' bash -c '_game_catalog_refresh "$1"' _ "$environment")"
	sops exec-env "infra/secrets.$environment.enc.json" "$command"
)

_game_catalog_refresh() {
	set -euo pipefail
	set +x
	local environment="$1" storage
	export TF_WORKSPACE="$environment"
	storage="$(terraform -chdir=infra/app show -json | jq -ce --arg workspace "$environment" '
		.values as $state |
		select($state.outputs.environment.value.name == $workspace) |
		["public", "premium", "community"] | map(. as $channel |
			($state.root_module.resources | map(select(.address == ("bunnynet_storage_zone.app[\"" + $channel + "\"]")))[0].values) as $zone |
			{
				url: ("https://" + $state.outputs.environment.value.hosts[$channel]),
				endpoint: ("https://" + $zone.hostname_s3),
				region: ($zone.region | ascii_downcase),
				bucket: $zone.name,
				key: $zone.password
			}
		)
	')"
	unset AWS_ACCESS_KEY_ID AWS_SECRET_ACCESS_KEY NEON_API_KEY RESEND_API_KEY STRIPE_SECRET_KEY STRIPE_PUBLIC_KEY STRIPE_API_KEY STRIPE_ACCOUNT TF_VAR_stripe TF_VAR_stripe_public
	printf '%s' "$storage" | tsx src/pack-catalog/script/refresh.ts
}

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
	unset BUNNYNET_API_KEY NEON_API_KEY RESEND_API_KEY S3SYNC_ACCESS_KEY S3SYNC_SECRET_KEY
	local config source version repository release platform expected binary asset download cache cache_stage archive_url archive_hash archive_binary
	platform="$(_infra_provider_platform)" || return $?
	trap 'if [[ -n "${download:-}" ]]; then rm -f -- "$download" "$download.zip"; fi; if [[ -n "${cache_stage:-}" ]]; then rm -rf -- "$cache_stage"; fi' EXIT
	for config in infra/provider/neon.json infra/provider/script.json infra/provider/resend.json infra/provider/s3sync.json; do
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
	for config in infra/provider/neon.json infra/provider/script.json infra/provider/resend.json infra/provider/s3sync.json; do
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
	unset BUNNYNET_API_KEY NEON_API_KEY RESEND_API_KEY S3SYNC_ACCESS_KEY S3SYNC_SECRET_KEY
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
	python3 - "$directory/infra/app/.terraform.lock.hcl" infra/provider/neon.json infra/provider/script.json infra/provider/resend.json infra/provider/s3sync.json <<'PYLOCK'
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
	for source in marek-hanzal/neon marek-hanzal/script marek-hanzal/resend marek-hanzal/s3sync; do
		terraform -chdir="$directory/infra/app" providers lock -fs-mirror="$_infra_provider_mirror" \
			-platform="$platform" "$source"
	done
	terraform -chdir="$directory/infra/app" providers lock \
		-platform=darwin_amd64 -platform=darwin_arm64 -platform=linux_amd64 -platform=linux_arm64 \
		-platform=windows_amd64 hashicorp/random hashicorp/archive
	terraform -chdir="$directory/infra/app" providers lock \
		-platform=darwin_amd64 -platform=darwin_arm64 -platform=linux_amd64 -platform=linux_arm64 \
		-platform=windows_amd64 -platform=windows_arm64 stripe/stripe
	python3 - "$directory/infra/app/.terraform.lock.hcl" infra/provider/neon.json infra/provider/script.json infra/provider/resend.json infra/provider/s3sync.json <<'PYPINLOCK'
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
	for config in infra/provider/neon.json infra/provider/script.json infra/provider/resend.json infra/provider/s3sync.json; do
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
    include = ["registry.terraform.io/marek-hanzal/neon", "registry.terraform.io/marek-hanzal/script", "registry.terraform.io/marek-hanzal/resend", "registry.terraform.io/marek-hanzal/s3sync"]
  }
  direct {
    exclude = ["registry.terraform.io/marek-hanzal/neon", "registry.terraform.io/marek-hanzal/script", "registry.terraform.io/marek-hanzal/resend", "registry.terraform.io/marek-hanzal/s3sync"]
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
	unset BUNNYNET_API_KEY NEON_API_KEY RESEND_API_KEY TF_VAR_state_zone_id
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
	for name in ${!AWS_@} ${!TF_LOG@} ${!TF_CLI_ARGS@}; do unset "$name"; done
	unset SOPS_AGE_KEY SOPS_AGE_KEY_CMD BUNNYNET_API_KEY NEON_API_KEY RESEND_API_KEY
	unset TF_DATA_DIR TF_WORKSPACE TF_CLI_CONFIG_FILE TF_VAR_prepared TF_VAR_build_environment TF_VAR_publish_binaries TF_VAR_state_zone_id TF_VAR_github RESEND_BASE_URL SERAKKI_AUTH_SECRET SERAKKI_PREMIUM_KEY SERAKKI_CATALOG_STORAGE SERAKKI_CATALOG_PUBLICATION_STORAGE
	unset SERAKKI_USER_DATA_KEY SERAKKI_USER_DATA_STORAGE SERAKKI_AUTH_MAIL_KEY
	unset S3SYNC_ACCESS_KEY S3SYNC_SECRET_KEY
	unset STRIPE_SECRET_KEY STRIPE_PUBLIC_KEY STRIPE_API_KEY STRIPE_ACCOUNT TF_VAR_stripe TF_VAR_stripe_public SERAKKI_STRIPE_OFFERS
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
