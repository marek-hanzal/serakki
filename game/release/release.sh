#!/usr/bin/env bash
set -euo pipefail
game_dir=$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")/.." && pwd -P)
repo_dir=$(dirname -- "$game_dir")
repo_tools() { mise -C "$repo_dir/tools" run "$@"; }
desktop_version() { node -p "require('./package.json').version"; }
compiled_desktop_mode() { node --input-type=module -e 'import {SerakkiBuild} from "./.out/desktop/build/main/build.js"; console.log(SerakkiBuild.mode)'; }
desktop_display_name() { if [[ "$1" == mini ]]; then echo 'Serakki Mini'; else echo Serakki; fi; }
cd -- "$game_dir"

prepare() {
	local version ref commit notes answer project steam_user steam_build steam_branch=test
	local -a release_files=(package.json package-lock.json)
	local -a admitted_paths=(. )
	version=$usage_version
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
		echo 'Prepare the Steam uploader with mise run //steam:setup and retain the Mini SteamPipe input.' >&2
		return 1
	fi
	if [[ "${usage_live:-false}" == true ]]; then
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
}

build_release_artifacts() (
	require_release_builder
	rm -rf .out/release .out/steam/game .out/steam/mini
	SERAKKI_RELEASE=true mise run build --mode game --project "$repo_dir/project/serakki" --project "$repo_dir/project/serakki-mini"
	notarize_macos .out/desktop/release/macos
	export_steam_payload windows .out/desktop/release/windows/win-unpacked
	SERAKKI_RELEASE=true mise run build --mode mini --project "$repo_dir/project/serakki-mini"
	notarize_macos .out/desktop/release/macos
	export_steam_payload windows .out/desktop/release/windows/win-unpacked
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

export_steam_payload() {
	local platform="$1" source="$2" mode destination
	mode=$(compiled_desktop_mode)
	destination=".out/steam/$mode/$platform"
	rm -rf "$destination"
	mkdir -p "$destination"
	if [[ "$platform" == macos ]]; then
		cp -a "$source" "$destination/"
		xcrun stapler staple "$destination/$(basename "$source")"
	else
		cp -a "$source/." "$destination/"
	fi
}

notarize_macos() {
	local output="$1" artifact mode application evidence profile="${APPLE_KEYCHAIN_PROFILE:-serakki-notary}"
	mode=$(compiled_desktop_mode)
	application="$output/mac-arm64/$(desktop_display_name "$mode").app"
	evidence=".out/notarization/$mode"
	mkdir -p "$evidence"
	local -a images=("$output"/*.dmg)
	artifact="${images[0]}"
	codesign --sign 'Developer ID Application: Marek Hanzal (4PC33M37YA)' --timestamp "$artifact" || return $?
	xcrun notarytool submit "$artifact" --keychain-profile "$profile" --wait --output-format json > "$evidence/submission.json" || return $?
	jq -e '.status == "Accepted"' "$evidence/submission.json" >/dev/null || return $?
	xcrun stapler staple "$artifact" || return $?
	cp "$artifact" .out/release/
	export_steam_payload macos "$application"
}

