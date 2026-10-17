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
	diff -rq .out/desktop/game "$1"
}

desktop_version() {
	node -p "require('./package.json').version"
}

clean_desktop() {
	rm -rf .out/desktop
}

build_start() (
	_infra_environment
	unset BUNNYNET_API_KEY NEON_API_KEY RESEND_API_KEY DATABASE_URL
	export SERAKKI_HOST=local SERAKKI_WEB_ENVIRONMENT=local
	unset SERAKKI_ASSET_ORIGIN SERAKKI_APP_ORIGIN SERAKKI_PUBLIC_ORIGIN SERAKKI_PREMIUM_ORIGIN SERAKKI_COMMUNITY_ORIGIN VITE_SERAKKI_CATALOG_URLS
	prepare_website || return $?
	tsx src/application-build/script/build.ts start "$1"
)

build_desktop() (
	_infra_environment
	unset BUNNYNET_API_KEY NEON_API_KEY RESEND_API_KEY DATABASE_URL
	build_start "$1"
	tsx src/application-build/script/build.ts desktop "$1"
	node --check .out/desktop/build/main/index.js
	mkdir -p .out/desktop/legal
	cp EULA.md PRIVACY.md .out/desktop/legal/
)

stage_game_directories() (
	local mode="$1" runner="$2" silent="${3:-0}" project source previous
	local -a build_arguments build_command sources stage_arguments selected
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
		source="$project/build"
		if [[ ! -f "$source/pack.json" ]]; then
			echo "Expected a built game directory at $source." >&2
			return 1
		fi
		sources+=("$source")
	done
	stage_arguments=(game-directory stage "${sources[0]}" --runtime "$mode" --output .out/desktop/game)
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
		electron.vite.config.ts vite.config.ts vitest.config.ts \
		--output-type err-long
}

verify_macos_application() {
	local application packaged_asar packaged_cli version
	application=$1
	version=$(desktop_version)
	packaged_cli="$application/Contents/MacOS/serakki-cli"
	packaged_asar="$application/Contents/Resources/app.asar"
	"$packaged_cli" --version | grep -F "$version"
	verify_packaged_games "$application/Contents/Resources/game"
	if grep -aEq '"[^"]+\.js\.map"' "$packaged_asar"; then
		echo "Packaged application contains JavaScript source maps." >&2
		return 1
	fi
}

package_macos_artifacts() {
	electron-builder \
		--config electron-builder.yml \
		--mac \
		--arm64 \
		--publish never
	verify_macos_application .out/desktop/release/mac-arm64/Serakki.app
}

package_windows_artifacts() {
	bundled_game_directory >/dev/null
	electron-builder \
		--config electron-builder.yml \
		--win \
		--x64 \
		--publish never
	verify_packaged_games .out/desktop/release/win-unpacked/resources/game
}

package_linux_artifacts() {
	local architecture unpacked
	bundled_game_directory >/dev/null
	architecture=$1
	unpacked=linux-unpacked
	if [[ "$architecture" == "arm64" ]]; then
		unpacked=linux-arm64-unpacked
	fi
	electron-builder \
		--config electron-builder.yml \
		--linux AppImage \
		"--$architecture" \
		--publish never
	verify_packaged_games ".out/desktop/release/$unpacked/resources/game"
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

gpt_lock_hash() {
	local root_dir
	root_dir=$1
	shasum -a 256 "$root_dir/package-lock.json" | awk '{print substr($1, 1, 12)}'
}

build_gpt_cache_archive() {
	local root_dir output_dir cache_dir work_dir registry lock_hash archive archive_hash
	local -a npm_args
	root_dir=$1
	output_dir=$2
	cache_dir="$root_dir/.npm-cache"
	work_dir="$cache_dir/.work"
	registry="https://registry.npmjs.org/"
	npm_args=(
		ci
		--omit=peer
		--registry="$registry"
		--cache="$cache_dir"
		--os=linux
		--cpu=x64
		--libc=glibc
		--ignore-scripts
		--no-audit
		--no-fund
	)

	for command in npm tar shasum; do
		if ! command -v "$command" >/dev/null 2>&1; then
			echo "Missing required command: $command" >&2
			return 1
		fi
	done
	if [[ ! -f "$root_dir/package.json" || ! -f "$root_dir/package-lock.json" ]]; then
		echo "package.json and package-lock.json must exist in $root_dir." >&2
		return 1
	fi

	mkdir -p "$cache_dir" "$output_dir"
	rm -rf "$work_dir"
	mkdir -p "$work_dir"
	cp "$root_dir/package.json" "$root_dir/package-lock.json" "$work_dir/"

	echo "Checking Linux x64 npm cache in $cache_dir ..."
	if (cd "$work_dir" && npm "${npm_args[@]}" --offline >/dev/null 2>&1); then
		echo "Existing npm cache is complete; reusing it."
	else
		echo "Refreshing npm cache from $registry ..."
		rm -rf "$work_dir/node_modules"
		(cd "$work_dir" && npm "${npm_args[@]}")
	fi

	echo "Verifying cache with a network-free install ..."
	rm -rf "$work_dir/node_modules"
	(cd "$work_dir" && npm "${npm_args[@]}" --offline)

	rm -rf "$work_dir"
	npm cache verify --cache="$cache_dir" >/dev/null
	rm -rf "$cache_dir/_logs"
	rm -f "$cache_dir/_update-notifier-last-checked"

	lock_hash=$(gpt_lock_hash "$root_dir")
	archive="$output_dir/serakki-npm-cache-linux-x64-$lock_hash.tgz"
	rm -f "$archive"
	tar -C "$root_dir" -czf "$archive" .npm-cache
	archive_hash=$(shasum -a 256 "$archive" | awk '{print $1}')

	echo
	echo "Cache archive ready:"
	echo "  $archive"
	echo "  SHA-256: $archive_hash"
}

# @cmd Build a Git snapshot and verified offline Linux x64 npm cache for web GPT
gpt-snapshot() {
	(
		local root_dir branch origin head head_short lock_hash snapshot_dir work_dir agent_dir verify_dir
		local git_archive cache_archive manifest git_archive_hash cache_archive_hash old_filter old_any
		local had_filter had_any source_config_restored
		local -a excluded_paths

		root_dir=$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd)
		excluded_paths=(
			game/serakki/artwork
			game/serakki/music
			game/serakki/image
			game/serakki/sfx
		)

		for command in git zip unzip npm tar shasum; do
			if ! command -v "$command" >/dev/null 2>&1; then
				echo "Missing required command: $command" >&2
				exit 1
			fi
		done
		if [[ -n "$(git -C "$root_dir" status --porcelain)" ]]; then
			echo "GPT snapshots require a clean worktree. Commit or stash repository changes first." >&2
			exit 1
		fi
		branch=$(git -C "$root_dir" branch --show-current)
		if [[ -z "$branch" ]]; then
			echo "GPT snapshots require a named Git branch; detached HEAD is not supported." >&2
			exit 1
		fi
		origin=$(git -C "$root_dir" remote get-url origin 2>/dev/null || true)
		if [[ -z "$origin" ]]; then
			echo "GPT snapshots require an origin remote so the restored repository can fetch missing blobs when needed." >&2
			exit 1
		fi

		head=$(git -C "$root_dir" rev-parse HEAD)
		head_short=$(git -C "$root_dir" rev-parse --short=12 HEAD)
		lock_hash=$(gpt_lock_hash "$root_dir")
		snapshot_dir="$root_dir/.gpt/$head_short-$lock_hash"
		work_dir="$snapshot_dir/.work"
		agent_dir="$work_dir/repository"
		verify_dir="$work_dir/verify"
		git_archive="$snapshot_dir/serakki-gpt-$head_short.zip"
		cache_archive="$snapshot_dir/serakki-npm-cache-linux-x64-$lock_hash.tgz"
		manifest="$snapshot_dir/manifest.txt"

		rm -rf "$snapshot_dir"
		mkdir -p "$work_dir"

		had_filter=0
		had_any=0
		source_config_restored=0
		if git -C "$root_dir" config --local --get uploadpack.allowFilter >/dev/null 2>&1; then
			had_filter=1
			old_filter=$(git -C "$root_dir" config --local --get uploadpack.allowFilter)
		else
			old_filter=
		fi
		if git -C "$root_dir" config --local --get uploadpack.allowAnySHA1InWant >/dev/null 2>&1; then
			had_any=1
			old_any=$(git -C "$root_dir" config --local --get uploadpack.allowAnySHA1InWant)
		else
			old_any=
		fi

		restore_source_git_config() {
			if [[ "$source_config_restored" == 1 ]]; then
				return
			fi
			if [[ "$had_filter" == 1 ]]; then
				git -C "$root_dir" config --local uploadpack.allowFilter "$old_filter"
			else
				git -C "$root_dir" config --local --unset-all uploadpack.allowFilter 2>/dev/null || true
			fi
			if [[ "$had_any" == 1 ]]; then
				git -C "$root_dir" config --local uploadpack.allowAnySHA1InWant "$old_any"
			else
				git -C "$root_dir" config --local --unset-all uploadpack.allowAnySHA1InWant 2>/dev/null || true
			fi
			source_config_restored=1
		}
		cleanup_gpt_snapshot() {
			restore_source_git_config
			rm -rf "$work_dir"
		}
		trap cleanup_gpt_snapshot EXIT

		# Serve this repository to the local partial clone without copying large media blobs.
		git -C "$root_dir" config --local uploadpack.allowFilter true
		git -C "$root_dir" config --local uploadpack.allowAnySHA1InWant true

		echo "Building sparse Git snapshot for $branch@$head_short ..."
		git clone \
			--no-local \
			--depth=1 \
			--single-branch \
			--branch "$branch" \
			--filter=blob:none \
			--no-checkout \
			"$root_dir" \
			"$agent_dir"
		git -C "$agent_dir" sparse-checkout set --no-cone \
			'/*' \
			'!/game/serakki/artwork/' \
			'!/game/serakki/music/' \
			'!/game/serakki/image/' \
			'!/game/serakki/sfx/'
		git -C "$agent_dir" reset --hard HEAD >/dev/null
		git -C "$agent_dir" remote set-url origin "$origin"
		restore_source_git_config

		if [[ "$(git -C "$agent_dir" rev-parse HEAD)" != "$head" ]]; then
			echo "Git snapshot HEAD does not match the source repository." >&2
			exit 1
		fi
		if [[ "$(git -C "$agent_dir" config --get remote.origin.promisor)" != true || \
			"$(git -C "$agent_dir" config --get remote.origin.partialclonefilter)" != blob:none ]]; then
			echo "Git snapshot is not a blobless partial clone." >&2
			exit 1
		fi
		for path in "${excluded_paths[@]}"; do
			if [[ -e "$agent_dir/$path" ]]; then
				echo "Excluded media path was materialized unexpectedly: $path" >&2
				exit 1
			fi
		done
		if [[ -n "$(git -C "$agent_dir" status --porcelain)" ]]; then
			echo "Generated Git snapshot worktree is not clean." >&2
			exit 1
		fi

		echo "Packing Git metadata and required blobs ..."
		(cd "$agent_dir" && zip -qr "$git_archive" .git)

		echo "Verifying Git archive without lazy fetching ..."
		mkdir -p "$verify_dir"
		unzip -q "$git_archive" -d "$verify_dir"
		GIT_NO_LAZY_FETCH=1 git -C "$verify_dir" reset --hard HEAD >/dev/null
		if [[ "$(git -C "$verify_dir" rev-parse HEAD)" != "$head" || \
			-n "$(git -C "$verify_dir" status --porcelain)" ]]; then
			echo "Git archive could not reproduce a clean source worktree offline." >&2
			exit 1
		fi
		for path in "${excluded_paths[@]}"; do
			if [[ -e "$verify_dir/$path" ]]; then
				echo "Git archive verification materialized excluded media: $path" >&2
				exit 1
			fi
		done
		rm -rf "$verify_dir" "$agent_dir"

		build_gpt_cache_archive "$root_dir" "$snapshot_dir"

		git_archive_hash=$(shasum -a 256 "$git_archive" | awk '{print $1}')
		cache_archive_hash=$(shasum -a 256 "$cache_archive" | awk '{print $1}')
		cat > "$manifest" <<EOF
Serakki web GPT snapshot

branch=$branch
head=$head
origin=$origin
lock_hash=$lock_hash

git_archive=$(basename -- "$git_archive")
git_sha256=$git_archive_hash
npm_cache_archive=$(basename -- "$cache_archive")
npm_cache_sha256=$cache_archive_hash

excluded_paths=${excluded_paths[*]}

Restore Git archive into an empty directory and run:
  GIT_NO_LAZY_FETCH=1 git reset --hard HEAD

Extract the npm cache archive at the repository root and install with:
  npm ci --offline --omit=peer --cache=.npm-cache --os=linux --cpu=x64 --libc=glibc --ignore-scripts --no-audit --no-fund
EOF

		echo
		echo "GPT snapshot ready:"
		echo "  $snapshot_dir"
		echo "  $(basename -- "$git_archive")"
		echo "  $(basename -- "$cache_archive")"
		echo "  $(basename -- "$manifest")"
	)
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

# @cmd Prepare and tag a release, then request hosted builds and publication
# @flag --wait Wait for the entire hosted release and return its result
# @arg version! Release version without v, for example 0.5.3
release() {
	local version ref commit repo remote_tag run_id notes answer project
	local -a release_files=(package.json package-lock.json)
	version=$argc_version
	ref="v$version"
	repo=marek-hanzal/serakki
	if [[ ! "$version" =~ ^(0|[1-9][0-9]*)\.(0|[1-9][0-9]*)\.(0|[1-9][0-9]*)(-[0-9A-Za-z-]+(\.[0-9A-Za-z-]+)*)?$ ]]; then
		echo "Expected a release version without v, such as 0.5.3 or 0.5.3-dev.1." >&2
		return 1
	fi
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
	git fetch --no-tags origin main
	if ! git merge-base --is-ancestor origin/main "$commit"; then
		echo "Local main must include origin/main before releasing." >&2
		return 1
	fi
	remote_tag=$(git ls-remote --refs origin "refs/tags/$ref")
	if [[ -n "$remote_tag" ]]; then
		git fetch --no-tags origin "refs/tags/$ref:refs/tags/$ref"
	fi
	if git show-ref --verify --quiet "refs/tags/$ref" && [[ "$(git rev-parse "$ref^{commit}")" != "$commit" ]]; then
		echo "Existing tag $ref points to another commit; release tags are immutable." >&2
		return 1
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
	git push --atomic origin HEAD:refs/heads/main "refs/tags/$ref:refs/tags/$ref"
	run_id=$(gh api --method POST "repos/$repo/actions/workflows/release.yml/dispatches" \
		-H 'X-GitHub-Api-Version: 2026-03-10' \
		-f "ref=$ref" -f "inputs[release_tag]=$ref" --jq '.workflow_run_id')
	if [[ ! "$run_id" =~ ^[1-9][0-9]*$ ]]; then
		echo "GitHub did not return a release run ID." >&2
		return 1
	fi
	echo "Release requested: https://github.com/$repo/actions/runs/$run_id"
	if [[ "${argc_wait:-0}" == 1 ]]; then
		gh run watch "$run_id" --repo "$repo" --exit-status
	fi
}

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
	build_start "$mode"
	stage_game_directories "$mode" source
	SERAKKI_DEV_CONTROL="${argc_control:-0}" tsx src/application-build/script/build.ts dev "$mode"
}

# @cmd Restore a Serakki Mini development Board snapshot through local MCP
# @arg arguments~ Scenario name and explicit --reset, optionally --port or --report
mini-scenario() {
	node game/serakki-mini/scenarios/load.mjs "$@"
}

# @cmd Inspect the editor MCP endpoint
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

# @cmd Build the desktop application and explicitly selected bundled games
# @option --mode <MODE> Application mode: game or mini (defaults to game)
# @option --project* <PATH> Portable projects: default first, then additional games (required unless --skip-game)
# @flag --skip-game Prepare only the application without bundled game content
build-desktop() (
	local mode
	mode=$(application_mode) || return $?
	if [[ "${argc_skip_game:-0}" != 1 ]]; then require_projects "$mode" || return $?; fi
	rm -rf .out/desktop/game
	build_desktop "$mode"
	if [[ "${argc_skip_game:-0}" == 1 ]]; then
		mkdir -p .out/desktop/game
	else
		stage_game_directories "$mode" compiled
	fi
)

assert_desktop() {
	local file actual_version
	for file in .out/desktop/build/main/index.js .out/desktop/build/main/cli/serakki.js \
		.out/desktop/build/main/build.js \
		.out/desktop/build/preload/index.cjs .output/public/_shell.html \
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
	assert_desktop
	runtime=$(compiled_desktop_mode) || return $?
	bundled_game_directory >/dev/null
	run_repo_utils game-directory verify .out/desktop/game --runtime "$runtime"
	rm -rf .out/desktop/release
}

# @cmd Build the macOS arm64 preview application without launching it
# @option --install <DIR?> Replace this mode's Preview.app in this directory (defaults to /Applications); close the installed app first
# @flag --skip-game Skip bundled game preparation and verification
# @option --mode <MODE> Application mode: game or mini (defaults to game)
# @option --project* <PATH> Portable projects: default first, then additional games (required unless --skip-game)
build-macos() (
	local mode runtime preview_name output application install_directory output_directory
	mode=$(application_mode) || return $?
	if [[ "${argc_skip_game:-0}" != 1 ]]; then require_projects "$mode" || return $?; fi
	clean_desktop
	build-desktop
	assert_desktop
	runtime=$(compiled_desktop_mode) || return $?
	if [[ "${argc_skip_game:-0}" != 1 ]]; then
		run_repo_utils game-directory verify .out/desktop/game --runtime "$runtime"
	fi
	preview_name='Serakki Preview'
	if [[ "$runtime" == mini ]]; then preview_name='Serakki Mini Preview'; fi
	output=".out/preview/macos/$runtime"
	application="$output/mac-arm64/Serakki.app"
	electron-builder \
		--config electron-builder.yml \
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
# @option --app <PATH> Application bundle (defaults to .out/preview/macos/game/mac-arm64/Serakki Preview.app)
# @option --port Port for the local app server (defaults to 32310)
preview-macos() {
	local application="${argc_app:-.out/preview/macos/game/mac-arm64/Serakki Preview.app}"
	if [[ ! -d "$application" ]]; then
		echo "Missing prepared application: $application. Run argc build-macos first, or select a built application with --app." >&2
		return 1
	fi
	local launch_arguments=()
	if [[ -n "${argc_port:-}" ]]; then
		launch_arguments+=(--port "$argc_port" --serakki-parallel-preview)
	fi
	if [[ ${#launch_arguments[@]} -gt 0 ]]; then
		open -n "$application" --args "${launch_arguments[@]}"
	else
		open "$application"
	fi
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

# @cmd Verify and package the prepared application as macOS arm64 artifacts
package-macos() {
	prepare_package
	package_macos_artifacts
}

# @cmd Verify and package the prepared application as Windows x64 artifacts
package-windows() {
	prepare_package
	package_windows_artifacts
}

# @cmd Verify and package the prepared application as Linux AppImage artifacts
# @option --arch <ARCH> Linux architecture: x64 or arm64 (defaults to x64)
package-linux() {
	local architecture="${argc_arch:-x64}"
	case "$architecture" in
		x64 | arm64) ;;
		*) echo 'Expected Linux architecture: x64 or arm64.' >&2; return 2 ;;
	esac
	prepare_package
	package_linux_artifacts "$architecture"
}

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

# @cmd Typecheck source, tests, and Electron
typecheck() {
	tsc -p tsconfig.json --noEmit --noUnusedLocals --noUnusedParameters
	tsc -p tsconfig.test.json --noEmit --noUnusedLocals --noUnusedParameters
	tsc -p tsconfig.electron.json --noEmit --noUnusedLocals --noUnusedParameters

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
		stage_game_directories "$mode" compiled 1
	else
		stage_game_directories "$mode" compiled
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

# @cmd Run the prepared local HTTPS application against cloud dev
preview-web() (
	_infra_no_arguments preview-web "$@"
	if [[ "$(uname -s)" != Darwin ]]; then echo 'preview-web supports macOS only.' >&2; return 1; fi
	local environment=dev _infra_dir _infra_bucket _infra_region _infra_key _infra_zone_id file
	for file in .out/web-build/server/index.mjs .out/web-build/client/index.html .out/web-build/client/_shell.html; do
		if [[ ! -f "$file" ]]; then
			echo "Missing prepared web application: $file. Run argc build-web first." >&2
			return 1
		fi
	done
	unset DATABASE_URL S3_ENDPOINT S3_REGION S3_BUCKET S3_ACCESS_KEY_ID S3_SECRET_ACCESS_KEY SERAKKI_AUTH_SECRET SERAKKI_PREMIUM_KEY SERAKKI_CATALOG_STORAGE SERAKKI_CATALOG_PUBLICATION_STORAGE BUNNYNET_API_KEY NEON_API_KEY RESEND_API_KEY
	unset SERAKKI_USER_DATA_KEY SERAKKI_USER_DATA_STORAGE SERAKKI_AUTH_MAIL_KEY
	unset STRIPE_SECRET_KEY STRIPE_PUBLIC_KEY STRIPE_API_KEY STRIPE_ACCOUNT TF_VAR_stripe
	_infra_prepare app
	_infra_provider_config "$_infra_dir/.terraform/providers" || return $?
	_infra_require_secrets
	_infra_require_backend
	portless --version >/dev/null
	# The shared proxy never receives runtime credentials; only its application child reads dev state.
	portless proxy start --https --port 1355
	if [[ "$(portless get serakki --no-worktree)" != https://serakki.localhost:1355 ]]; then
		echo 'Portless is already running with different HTTPS/domain settings. Stop that proxy before starting Serakki preview.' >&2
		return 1
	fi
	export -f _web_preview_run _web_preview_app _web_local_environment
	# Portless owns the port, child lifetime and route cleanup; SOPS runs only in that child.
	exec portless --name serakki -- bash -c _web_preview_run
)

_web_preview_run() {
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
	exec sops exec-env --same-process infra/secrets.dev.enc.json 'exec bash -c _web_preview_app'
}

_web_preview_app() {
	set -euo pipefail
	set +x
	unset STRIPE_SECRET_KEY STRIPE_PUBLIC_KEY STRIPE_API_KEY STRIPE_ACCOUNT TF_VAR_stripe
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
	for name in DATABASE_URL SERAKKI_AUTH_SECRET SERAKKI_AUTH_MAIL_KEY SERAKKI_AUTH_MAIL_SENDER SERAKKI_AUTH_MAIL_NAME SERAKKI_AUTH_ORIGINS SERAKKI_PREMIUM_KEY SERAKKI_CATALOG_STORAGE SERAKKI_CATALOG_PUBLICATION_STORAGE SERAKKI_PUBLIC_ORIGIN SERAKKI_PREMIUM_ORIGIN SERAKKI_COMMUNITY_ORIGIN SERAKKI_USER_DATA_ORIGIN SERAKKI_USER_DATA_KEY SERAKKI_USER_DATA_STORAGE SERAKKI_DEFAULT_GAME STRIPE_API_KEY; do
		if ! value="$(jq -er --arg name "$name" '.[$name] | select(type == "string" and length > 0)' <<<"$runtime")"; then
			printf 'Missing deployed dev runtime setting: %s. Run argc deploy dev.\n' "$name" >&2
			return 1
		fi
		export "$name=$value"
	done
	unset runtime value BUNNYNET_API_KEY NEON_API_KEY RESEND_API_KEY AWS_ACCESS_KEY_ID AWS_SECRET_ACCESS_KEY
	unset STRIPE_SECRET_KEY STRIPE_PUBLIC_KEY STRIPE_ACCOUNT TF_VAR_stripe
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
	sops exec-env "infra/secrets.$environment.enc.json" "unset STRIPE_SECRET_KEY STRIPE_PUBLIC_KEY STRIPE_ACCOUNT TF_WORKSPACE; export TF_VAR_stripe=\$STRIPE_API_KEY; ${workspace:+export TF_WORKSPACE=$workspace;} $command"
}

_infra_setup() {
	local _infra_secrets _infra_dir _infra_bucket _infra_region _infra_key _infra_zone_id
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
	if ! _infra_provider_config >/dev/null 2>&1 ||
		{ [[ -d infra/app/.terraform/providers ]] && ! _infra_provider_config "$PWD/infra/app/.terraform/providers" >/dev/null 2>&1; }; then
		infra-provider-install || return $?
	fi
	_infra_setup_credentials || return $?
	_infra_setup_state || return $?
	_infra_backend_config >"$_infra_dir/.backend.s3.tfbackend" || return $?
	sops exec-env "infra/secrets.$environment.enc.json" "unset NEON_API_KEY RESEND_API_KEY STRIPE_SECRET_KEY STRIPE_PUBLIC_KEY STRIPE_API_KEY STRIPE_ACCOUNT; export TF_WORKSPACE=default TF_VAR_state_zone_id=$_infra_zone_id; terraform -chdir=infra/bootstrap init -backend-config=.backend.s3.tfbackend" || return $?
	_infra_require_backend || return $?
	sops exec-env "infra/secrets.$environment.enc.json" "unset NEON_API_KEY RESEND_API_KEY STRIPE_SECRET_KEY STRIPE_PUBLIC_KEY STRIPE_API_KEY STRIPE_ACCOUNT; export TF_WORKSPACE=default TF_VAR_state_zone_id=$_infra_zone_id; terraform -chdir=infra/bootstrap apply" || return $?
	_infra_prepare app || return $?
	_infra_provider_config || return $?
	_infra_backend_config >"$_infra_dir/.backend.s3.tfbackend" || return $?
	_infra_app_exec default init -backend-config=.backend.s3.tfbackend || return $?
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
deploy() (
	local environment
	_infra_target deploy "$@" || return $?
	_infra_setup || return $?
	# Resend returns API-owned DNS cardinality; prepare its existing resource identities first.
	# Both phases remain Terraform plans/applies. Only the complete graph compiles content.
	_infra_app_exec "$environment" apply -target=resend_domain.mail -target=resend_api_key.auth || return $?
	_infra_app_exec "$environment" apply
)

# @cmd Refresh public game catalog JSONs from current storage packs and purge their exact CDN URLs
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
	unset AWS_ACCESS_KEY_ID AWS_SECRET_ACCESS_KEY NEON_API_KEY RESEND_API_KEY STRIPE_SECRET_KEY STRIPE_PUBLIC_KEY STRIPE_API_KEY STRIPE_ACCOUNT TF_VAR_stripe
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
	unset TF_DATA_DIR TF_WORKSPACE TF_CLI_CONFIG_FILE TF_VAR_build_environment TF_VAR_state_zone_id RESEND_BASE_URL SERAKKI_AUTH_SECRET SERAKKI_PREMIUM_KEY SERAKKI_CATALOG_STORAGE SERAKKI_CATALOG_PUBLICATION_STORAGE
	unset SERAKKI_USER_DATA_KEY SERAKKI_USER_DATA_STORAGE SERAKKI_AUTH_MAIL_KEY
	unset S3SYNC_ACCESS_KEY S3SYNC_SECRET_KEY
	unset STRIPE_SECRET_KEY STRIPE_PUBLIC_KEY STRIPE_API_KEY STRIPE_ACCOUNT TF_VAR_stripe
	export TF_INPUT=1
	export AWS_CONFIG_FILE=/dev/null AWS_SHARED_CREDENTIALS_FILE=/dev/null AWS_EC2_METADATA_DISABLED=true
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

# Parse exit with dispatch so edits during a long command cannot make Bash read a new tail.
eval "$(argc --argc-eval "$0" "$@")"; exit "$?"
