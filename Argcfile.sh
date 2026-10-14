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

export SERAKKI_MODE="${SERAKKI_MODE:-game}"

select_mini() {
	if [[ -z "${1:-}" ]]; then
		return 0
	fi
	if [[ ! -d "game/$1" ]]; then
		echo "Mini project does not exist: game/$1" >&2
		return 1
	fi
	export SERAKKI_MODE=mini
	argc_project="game/$1"
}

run_repo_utils() {
	tsx src/serakki-utils/serakki-utils.ts "$@"
}

selected_game_directory() {
	local directory
	directory="${argc_project:-game/serakki}/build"
	if [[ ! -f "$directory/game.json" ]]; then
		echo "Expected a built game directory at $directory." >&2
		return 1
	fi
	printf '%s\n' "$directory"
}

bundled_game_directory() {
	if [[ ! -f .out/desktop/game/default/game.json ]]; then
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

build_desktop() {
	start-build
	electron-vite build
	cp .out/desktop/build/renderer/electron-renderer.html .out/desktop/build/renderer/index.html
	node --check .out/desktop/build/main/index.js
	mkdir -p .out/desktop/legal
	cp EULA.md PRIVACY.md .out/desktop/legal/
}

stage_game_directories() (
	local source project index argument with_mini=0 silent=0
	local -a build_arguments build_command projects prebuilt sources stage_arguments
	build_command=(node .out/desktop/build/main/cli/serakki.js)
	for argument in "$@"; do
		case "$argument" in
			--source-cli) build_command=(tsx src/serakki-cli/serakki.ts) ;;
			--with-mini) with_mini=1 ;;
			--silent) silent=1 ;;
			*) echo "Unexpected bundled preparation argument: $argument" >&2; return 1 ;;
		esac
	done
	# Failed selection/build must not leave another distribution ready for packaging.
	rm -rf .out/desktop/game
	projects=("${argc_project:-game/serakki}")
	prebuilt=("${SERAKKI_PREBUILT_GAME_DIRECTORY:-}")
	if [[ "$with_mini" == 1 && "$SERAKKI_MODE" == game &&
		("${projects[0]}" == game/serakki || -n "${SERAKKI_PREBUILT_MINI_GAME_DIRECTORY:-}") ]]; then
		projects+=(game/serakki-mini)
		prebuilt+=("${SERAKKI_PREBUILT_MINI_GAME_DIRECTORY:-}")
	elif [[ -n "${SERAKKI_PREBUILT_MINI_GAME_DIRECTORY:-}" ]]; then
		echo "An additional Mini directory is only accepted by full application preparation." >&2
		return 1
	fi
	for index in "${!projects[@]}"; do
		project=${projects[$index]}
		argc_project=$project
		if [[ -z "${prebuilt[$index]}" ]]; then
			build_arguments=(game build "$project")
			if [[ "$silent" == 1 ]]; then build_arguments+=(--silent); fi
			"${build_command[@]}" "${build_arguments[@]}" || return $?
			source=$(selected_game_directory) || return $?
		else
			source=${prebuilt[$index]}
		fi
		sources+=("$source")
	done
	stage_arguments=(game-directory stage "${sources[0]}" --output .out/desktop/game)
	if [[ ${#sources[@]} == 2 ]]; then stage_arguments+=(--additional "${sources[1]}"); fi
	run_repo_utils "${stage_arguments[@]}"
)

prepare_development() {
	start-build
	stage_game_directories --source-cli --with-mini
}

format_check() {
	biome format .
}

lint_check() {
	biome lint .
}

dependency_check() {
	depcruise \
		src electron shared test web \
		electron.vite.config.ts vite.config.ts vitest.config.ts \
		--output-type err-long
}

copy_paste_check() {
	jscpd --config jscpd.json
}

package_macos_artifacts() {
	local packaged_asar packaged_cli version
	version=$(desktop_version)
	packaged_cli=.out/desktop/release/mac-arm64/Serakki.app/Contents/MacOS/serakki-cli
	packaged_asar=.out/desktop/release/mac-arm64/Serakki.app/Contents/Resources/app.asar
	electron-builder \
		--config electron-builder.yml \
		--mac \
		--arm64 \
		--publish never
	"$packaged_cli" --version | grep -F "$version"
	verify_packaged_games .out/desktop/release/mac-arm64/Serakki.app/Contents/Resources/game
	if grep -aEq '"[^"]+\.js\.map"' "$packaged_asar"; then
		echo "Packaged application contains JavaScript source maps." >&2
		exit 1
	fi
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

# @cmd Install exact JavaScript dependencies from the lockfile
install() {
	npm ci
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

llm_lock_hash() {
	local root_dir
	root_dir=$1
	shasum -a 256 "$root_dir/package-lock.json" | awk '{print substr($1, 1, 12)}'
}

build_llm_cache_archive() {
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

	lock_hash=$(llm_lock_hash "$root_dir")
	archive="$output_dir/serakki-npm-cache-linux-x64-$lock_hash.tgz"
	rm -f "$archive"
	tar -C "$root_dir" -czf "$archive" .npm-cache
	archive_hash=$(shasum -a 256 "$archive" | awk '{print $1}')

	echo
	echo "Cache archive ready:"
	echo "  $archive"
	echo "  SHA-256: $archive_hash"
}

# @cmd Build and verify the offline Linux x64 npm cache for LLM environments
llm-cache() {
	(
		local root_dir work_dir
		root_dir=$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd)
		work_dir="$root_dir/.npm-cache/.work"
		trap 'rm -rf "$work_dir"' EXIT
		build_llm_cache_archive "$root_dir" "$root_dir"
	)
}

# @cmd Build a standalone Git and npm snapshot for LLM environments
llm-snapshot() {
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
			echo "LLM snapshots require a clean worktree. Commit or stash repository changes first." >&2
			exit 1
		fi
		branch=$(git -C "$root_dir" branch --show-current)
		if [[ -z "$branch" ]]; then
			echo "LLM snapshots require a named Git branch; detached HEAD is not supported." >&2
			exit 1
		fi
		origin=$(git -C "$root_dir" remote get-url origin 2>/dev/null || true)
		if [[ -z "$origin" ]]; then
			echo "LLM snapshots require an origin remote so the restored repository can fetch missing blobs when needed." >&2
			exit 1
		fi

		head=$(git -C "$root_dir" rev-parse HEAD)
		head_short=$(git -C "$root_dir" rev-parse --short=12 HEAD)
		lock_hash=$(llm_lock_hash "$root_dir")
		snapshot_dir="$root_dir/.llm/$head_short-$lock_hash"
		work_dir="$snapshot_dir/.work"
		agent_dir="$work_dir/repository"
		verify_dir="$work_dir/verify"
		git_archive="$snapshot_dir/serakki-agent-$head_short.zip"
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
		cleanup_llm_snapshot() {
			restore_source_git_config
			rm -rf "$work_dir"
		}
		trap cleanup_llm_snapshot EXIT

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

		build_llm_cache_archive "$root_dir" "$snapshot_dir"

		git_archive_hash=$(shasum -a 256 "$git_archive" | awk '{print $1}')
		cache_archive_hash=$(shasum -a 256 "$cache_archive" | awk '{print $1}')
		cat > "$manifest" <<EOF
Serakki LLM snapshot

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
		echo "LLM snapshot ready:"
		echo "  $snapshot_dir"
		echo "  $(basename -- "$git_archive")"
		echo "  $(basename -- "$cache_archive")"
		echo "  $(basename -- "$manifest")"
	)
}

# @cmd Regenerate the portable game-project JSON Schema
# @option --project <PATH> Portable project directory (defaults to game/serakki)
game-schema() {
	tsx src/serakki-cli/serakki.ts game schema --output "${argc_project:-game/serakki}/schema.json"
}

# @cmd Synchronize application translations and remove dead static keys
translations-sync() {
	run_repo_utils translations sync --repository . --source src/translation
}

# @cmd Regenerate the renderer route tree without building the application
routes() {
	run_repo_utils repository routes --repository .
}

# @cmd Check application translations without changing files
translations-check() {
	run_repo_utils translations check --repository . --source src/translation
}

# @cmd Tag main and request hosted builds and publication of both GitHub releases
# @flag --wait Wait for the entire hosted release and return its result
# @arg ref! Complete release tag, for example v0.5.3
release() {
	local ref commit repo remote_tag run_id notes answer
	ref=$argc_ref
	repo=marek-hanzal/serakki
	if [[ ! "$ref" =~ ^v[0-9]+\.[0-9]+\.[0-9]+(-[0-9A-Za-z.-]+)?$ ]]; then
		echo "Expected a release tag such as v0.5.3 or v0.5.3-dev.1." >&2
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
	npm version --allow-same-version --no-git-tag-version "${ref#v}"
	git add -- package.json package-lock.json "$notes"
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

# @cmd Set the repository package version without creating a Git tag
# @flag --skip-project Leave the game project unchanged when it is absent from a lightweight checkout
# @arg version! Version to write
# @option --project <PATH> Portable project directory (defaults to game/serakki)
version() {
	local version_backup
	local -a version_arguments
	version_backup=$(mktemp -d)
	cp -p package.json "$version_backup/package.json"
	cp -p package-lock.json "$version_backup/package-lock.json"
	if [[ "${argc_skip_project:-0}" != 1 ]]; then
		cp -p "${argc_project:-game/serakki}/project.json" "$version_backup/project.json"
	fi
	if ! npm version --allow-same-version --no-git-tag-version "$argc_version"; then
		cp -p "$version_backup/package.json" package.json
		cp -p "$version_backup/package-lock.json" package-lock.json
		if [[ "${argc_skip_project:-0}" != 1 ]]; then
			cp -p "$version_backup/project.json" "${argc_project:-game/serakki}/project.json"
			rm -f "${argc_project:-game/serakki}/project.json.version.pending"
		fi
		rm -R "$version_backup"
		return 1
	fi
	version_arguments=(repository version --repository .)
	if [[ "${argc_skip_project:-0}" != 1 ]]; then
		version_arguments+=(--project "${argc_project:-game/serakki}/project.json")
	fi
	if ! run_repo_utils "${version_arguments[@]}"; then
		cp -p "$version_backup/package.json" package.json
		cp -p "$version_backup/package-lock.json" package-lock.json
		if [[ "${argc_skip_project:-0}" != 1 ]]; then
			cp -p "$version_backup/project.json" "${argc_project:-game/serakki}/project.json"
			rm -f "${argc_project:-game/serakki}/project.json.version.pending"
		fi
		rm -R "$version_backup"
		return 1
	fi
	rm -R "$version_backup"
}

# @cmd Start the Electron application in development mode
# @option --project <PATH> Portable project directory (defaults to game/serakki)
dev() {
	prepare_development
	electron-vite dev
}

# @cmd Start development with the loopback Chromium control endpoint
# @option --project <PATH> Portable project directory (defaults to game/serakki)
dev-control() {
	prepare_development
	SERAKKI_DEV_CONTROL=1 electron-vite dev
}

# @cmd Build the embedded TanStack Start server and client
start-build() {
	vite build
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

# @cmd Build the desktop application without game data
desktop-build() {
	build_desktop
}

# @cmd Archive the compiled desktop for reuse by native packaging jobs
# @arg output! Tar archive to write
desktop-archive() {
	assert_desktop
	tar -cf - .out/desktop/build .out/desktop/legal .output > "$argc_output"
}

# @cmd Smoke the compiled Start middleware and its renderer entry on this native runner
desktop-smoke() {
	assert_desktop
	node --input-type=module <<'NODE'
import { createServer } from "node:http";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
const { middleware: middlewareFn } = await import(pathToFileURL(resolve(".output/server/index.mjs")).href);
if (typeof middlewareFn !== "function") throw new Error("Compiled Start middleware is missing.");
const server = createServer(middlewareFn);
try {
	await new Promise((resolveFn, rejectFn) => {
		server.once("error", rejectFn);
		server.listen(0, "127.0.0.1", resolveFn);
	});
	const address = server.address();
	if (address === null || typeof address === "string") throw new Error("Missing smoke server port.");
	const origin = `http://127.0.0.1:${address.port}`;
	const page = await fetch(origin, { signal: AbortSignal.timeout(10000) });
	if (page.status !== 200) throw new Error(`Compiled renderer returned HTTP ${page.status}.`);
	const html = await page.text();
	const entry = html.match(/<script\b[^>]*\bsrc="([^"]+)"/u)?.[1];
	if (entry === undefined) throw new Error("Compiled renderer has no script entry.");
	const script = await fetch(new URL(entry, origin), { signal: AbortSignal.timeout(10000) });
	if (script.status !== 200 || (await script.text()).length === 0)
		throw new Error("Compiled renderer script is unavailable.");
	console.log("Compiled Start middleware and renderer entry are available.");
} finally {
	server.closeAllConnections();
	await new Promise((resolveFn) => server.close(resolveFn));
}
NODE
}

# @cmd Restore a compiled desktop archive before game preparation or native packaging
# @arg archive! Tar archive produced by desktop-archive
desktop-restore() {
	clean_desktop
	rm -rf .output
	tar -xf - < "$argc_archive"
	assert_desktop
}

# @cmd Validate the authored game without building output
# @flag --silent Suppress warning diagnostics
# @option --project <PATH> Portable project directory (defaults to game/serakki)
game-validate() {
	local -a validate_arguments
	validate_arguments=(game validate "${argc_project:-game/serakki}")
	if [[ "${argc_silent:-0}" == 1 ]]; then
		validate_arguments+=(--silent)
	fi
	tsx src/serakki-cli/serakki.ts "${validate_arguments[@]}"
}

# @cmd Prepare only missing Artwork derivatives without building a game directory
# @option --project <PATH> Portable project directory (defaults to game/serakki)
game-cache-artwork() {
	SERAKKI_ARTWORK_CACHE_PROJECT="${argc_project:-game/serakki}" tsx --input-type=module <<'NODE'
import { mkdir, readdir } from "node:fs/promises";
import { join, resolve } from "node:path";
import { Effect } from "effect";
import { ArtworkLimits } from "./src/game-config-resource/constant/ArtworkLimits.ts";
import { ResourceProcessingConcurrency } from "./src/game-config-resource/constant/ResourceProcessingConcurrency.ts";
import { createArtworkCacheFn } from "./src/game-config-resource/fn/createArtworkCacheFn.ts";
import { prepareGameArtworkFx } from "./src/game-config-resource/fx/prepareGameArtworkFx.ts";

const project = resolve(process.env.SERAKKI_ARTWORK_CACHE_PROJECT);
const cache = createArtworkCacheFn(project);
await mkdir(cache.directory, { recursive: true });
const directory = join(project, "artwork");
const files = (await readdir(directory, { withFileTypes: true }))
  .filter((file) => file.isFile() && file.name.endsWith(".avif"));
const prepared = await Effect.runPromise(Effect.forEach(files, (file) =>
  prepareGameArtworkFx({
    source: join(directory, file.name),
    width: ArtworkLimits.packedMaxDimension,
    cache,
  }).pipe(Effect.uninterruptible),
  { concurrency: ResourceProcessingConcurrency },
));
const hits = prepared.filter((resource) => resource.cacheHit).length;
const conversions = prepared.filter((resource) => resource.resized && !resource.cacheHit).length;
console.log(`Artwork resize cache: ${hits} hits, ${conversions} conversions, ${prepared.length - hits - conversions} unchanged sources.`);
NODE
}

# @cmd Build and stage the game directory using the compiled CLI
# @option --project <PATH> Portable project directory (defaults to game/serakki)
game-build() {
	stage_game_directories
}

# @cmd Build Electron and verify the bundled game directory
# @option --mini <NAME> Build Mini mode from game/<NAME>
# @option --project <PATH> Portable project directory (defaults to game/serakki)
build() (
	select_mini "${argc_mini:-}"
	desktop-build
	stage_game_directories --with-mini
)

assert_desktop() {
	local file actual_version
	for file in .out/desktop/build/main/index.js .out/desktop/build/main/cli/serakki.js \
		.out/desktop/build/preload/index.cjs .out/desktop/build/renderer/index.html \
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

prepare_package() {
	if [[ "${argc_reuse_desktop:-0}" == 1 ]]; then
		assert_desktop
		rm -rf .out/desktop/release
		stage_game_directories --with-mini
	else
		clean_desktop
		build
	fi
}

# @cmd Open the unpacked macOS arm64 application
# @flag --headless Serve the application without opening an Electron window
# @flag --build Force a rebuild before opening the application
# @option --install <DIR?> Replace Serakki Preview.app in this directory (defaults to /Applications) and open it; close the installed app first
# @flag --skip-game Skip bundled game preparation and verification
# @option --port Port for the local app server (defaults to 32310)
# @option --mini <NAME> Preview Mini mode from game/<NAME> (always rebuilds the app)
# @option --project <PATH> Portable project directory (defaults to game/serakki)
preview-macos() (
	local application install_directory desktop_directory
	if [[ -n "${argc_mini:-}" ]]; then
		select_mini "$argc_mini"
		argc_build=1
	fi
	application=.out/desktop/release/mac-arm64/Serakki.app
	if [[ "${argc_build:-0}" == 1 || ! -d "$application" ]]; then
		clean_desktop
		build_desktop
		if [[ "${argc_skip_game:-0}" == 1 ]]; then
			echo "Skipping bundled game preparation and verification (--skip-game)."
			mkdir -p .out/desktop/game
		else
			stage_game_directories --with-mini
		fi
		electron-builder \
			--config electron-builder.yml \
			--mac \
			--arm64 \
			--dir \
			--publish never
	fi
	if [[ -n "${argc_install+x}" ]]; then
		install_directory=${argc_install:-/Applications}
		mkdir -p "$install_directory"
		install_directory=$(cd "$install_directory" && pwd -P)
		desktop_directory=$(cd .out/desktop && pwd -P)
		case "$install_directory/" in
		"$desktop_directory/"*)
			echo "Install preview outside .out/desktop so later builds cannot delete it." >&2
			return 1
			;;
		esac
		rm -rf "$install_directory/Serakki Preview.app"
		cp -a "$application" "$install_directory/Serakki Preview.app"
		application="$install_directory/Serakki Preview.app"
	fi
	local launch_arguments=()
	if [[ -n "${argc_port:-}" ]]; then
		launch_arguments+=(--port "$argc_port" --serakki-parallel-preview)
	elif [[ -n "${argc_mini:-}" ]]; then
		launch_arguments+=(--serakki-parallel-preview)
	fi
	if [[ "${argc_headless:-0}" == 1 ]]; then
		launch_arguments+=(--headless)
	fi
	if [[ ${#launch_arguments[@]} -gt 0 ]]; then
		open -n "$application" --args "${launch_arguments[@]}"
	else
		open "$application"
	fi
	if [[ "${argc_headless:-0}" == 1 ]]; then
		echo "Headless Serakki: http://127.0.0.1:${argc_port:-32310}/"
	fi
)

# @cmd Run the compiled Serakki CLI
# @flag --build Force a rebuild before running the CLI
# @arg arguments~ Arguments passed to serakki-cli
preview-cli() {
	local cli
	cli=.out/desktop/build/main/cli/serakki.js
	if [[ "${argc_build:-0}" == 1 || ! -f "$cli" ]]; then
		clean_desktop
		desktop-build
	fi
	if [[ -n "${argc_arguments+x}" ]]; then
		node "$cli" "${argc_arguments[@]}"
		return
	fi
	node "$cli"
}

# @cmd Build macOS arm64 release artifacts
# @flag --reuse-desktop Package the current compiled desktop without recompiling it
# @option --project <PATH> Portable project directory (defaults to game/serakki)
package-macos() {
	prepare_package
	package_macos_artifacts
}

# @cmd Build Windows x64 release artifacts
# @flag --reuse-desktop Package the current compiled desktop without recompiling it
# @option --project <PATH> Portable project directory (defaults to game/serakki)
package-windows() {
	prepare_package
	package_windows_artifacts
}

# @cmd Build Linux x64 AppImage release artifacts
# @flag --reuse-desktop Package the current compiled desktop without recompiling it
# @option --project <PATH> Portable project directory (defaults to game/serakki)
package-linux() {
	prepare_package
	package_linux_artifacts x64
}

# @cmd Build Linux arm64 AppImage release artifacts
# @flag --reuse-desktop Package the current compiled desktop without recompiling it
# @option --project <PATH> Portable project directory (defaults to game/serakki)
package-linux-arm64() {
	prepare_package
	package_linux_artifacts arm64
}

# @cmd Validate the authored website project and prepare browser input/media
website-prepare() {
	tsx web/site/build/main.ts
}

# @cmd Develop the website from current source
website-dev() {
	website-prepare || return $?
	(cd web/site && vite --host 127.0.0.1 --port 4173 --strictPort)
}

build_website() {
	website-prepare || return $?
	(cd web/site && vite build)
	(cd web/site && vite build --config editor-demo.vite.config.ts)
}

# @cmd Prerender and typecheck the static website
website-build() {
	build_website
	tsc -p web/site/tsconfig.json --noEmit --noUnusedLocals --noUnusedParameters
	tsc -p web/site/tsconfig.editor-demo.json --noEmit --noUnusedLocals --noUnusedParameters
}

# @cmd Check and build the static website
website-check() {
	biome format web/site
	biome lint web/site
	website-build
	depcruise web/site/src web/site/build web/site/vite.config.ts web/site/editor-demo.vite.config.ts \
		--ts-config "$PWD/web/site/tsconfig.json" --output-type err-long
	jscpd --config jscpd.json web/site/src web/site/build web/site/vite.config.ts web/site/editor-demo.vite.config.ts
}

# @cmd Format website source and build tooling
website-format() {
	biome format --write web/site
}

# @cmd Build current website source and serve the static documents
# @option --port=4173 Static preview port
website-preview() {
	website-build
	python3 -m http.server "${argc_port:-4173}" --bind 127.0.0.1 --directory .out/website/client
}

# @cmd Format the repository, optionally filtered by paths
# @arg filters~ File or directory filters
format() {
	if [[ -n "${argc_filters+x}" ]]; then
		biome format --write "${argc_filters[@]}"
		return
	fi
	biome format --write .
}

# @cmd Report custom Biome lint warnings, optionally filtered by paths
# @arg filters~ File or directory filters
lint() {
	if [[ -n "${argc_filters+x}" ]]; then
		biome lint "${argc_filters[@]}"
		return
	fi
	lint_check
}

# @cmd Typecheck source, tests, and Electron
typecheck() {
	tsc -p tsconfig.json --noEmit --noUnusedLocals --noUnusedParameters
	tsc -p tsconfig.test.json --noEmit --noUnusedLocals --noUnusedParameters
	tsc -p tsconfig.electron.json --noEmit --noUnusedLocals --noUnusedParameters
	tsc -p web/site/tsconfig.json --noEmit --noUnusedLocals --noUnusedParameters
	tsc -p web/site/tsconfig.editor-demo.json --noEmit --noUnusedLocals --noUnusedParameters
	tsc -p web/api/tsconfig.json --noEmit --noUnusedLocals --noUnusedParameters
}

# @cmd Validate the complete active dependency graph
dc() {
	dependency_check
}

run_tests() {
	vitest run --no-color "$@"
}

# @cmd Run the permanent test suite, optionally filtered by paths
# @option --shard Vitest file shard in index/count form
# @arg filters~ Vitest file or directory filters
test() {
	if [[ -n "${argc_filters+x}" ]]; then
		if [[ -n "${argc_shard:-}" ]]; then
			run_tests --shard "$argc_shard" "${argc_filters[@]}"
		else
			run_tests "${argc_filters[@]}"
		fi
		return
	fi
	if [[ -n "${argc_shard:-}" ]]; then
		run_tests --shard "$argc_shard"
	else
		run_tests
	fi
}

# @cmd Test native filesystem, process, archive, and Electron-runtime boundaries
platform-check() {
	run_tests \
		test/filesystem-write/FilesystemWrite.test.ts \
		test/game-persistence/fx/createFilesystemGameSaveFilesFx.test.ts \
		test/project-authoring/filesystem/ProjectFiles.test.ts \
		test/project-authoring/filesystem/Deletion.test.ts \
		test/electron/editor-project/createEditorJsonExportDirectoryFx.test.ts \
		test/electron/game-catalog/createFilesystemGameDirectoryCatalogFx.test.ts \
		test/electron/CliInstallation.test.ts \
		test/electron/CliRemovalClaim.test.ts \
		test/application-build/fx/stageBundledGamesFx.test.ts \
		test/game-config-source/fx/collectSourceFilesFx.test.ts \
		test/game-config-resource/fx/transcodeAudioResourceFileFx.test.ts \
		test/resource-authoring/fx/withEditorResourceUploadsFx.test.ts \
		test/game-config-resource/fx/prepareCachedVisualResourceFx.test.ts \
		test/game-config-resource/fx/prepareGameArtworkFx.test.ts \
		test/scripts/desktopArchive.test.ts
}

# @cmd Run the complete repository gate
# @flag --skip-game Skip bundled game preparation and verification
# @flag --skip-tests Run source and build checks without the test suite
# @flag --silent Suppress bundled game warning diagnostics during game preparation
# @option --project <PATH> Portable project directory (defaults to game/serakki)
check() {
	format_check
	lint_check
	infra-check
	build_website
	translations-check
	typecheck
	build_desktop
	if [[ "${argc_skip_game:-0}" == 1 ]]; then
		echo "Skipping bundled game preparation and verification (--skip-game)."
	elif [[ "${argc_silent:-0}" == 1 ]]; then
		stage_game_directories --with-mini --silent
	else
		stage_game_directories --with-mini
	fi
	dependency_check
	copy_paste_check
	if [[ "${argc_skip_tests:-0}" != 1 ]]; then
		test
	fi
}

# @cmd Build the site, three hello pages and the bundled Neon API without cloud credentials
# @arg environment! Target environment: dev or prod
web-build() (
	local environment target output
	_infra_target web-build "$@"
	_infra_environment
	unset BUNNYNET_API_KEY NEON_API_KEY
	for target in my studio game; do
		if [[ ! -f "web/$target/index.html" ]]; then
			printf 'Web deployment is not ready: missing web/%s/index.html. No files were uploaded.\n' "$target" >&2
			return 1
		fi
	done
	output="$PWD/.out/web/$environment"
	rm -rf "$output"
	mkdir -p "$output/site"
	website-build
	cp -R .out/website/client/. "$output/site/"
	for target in my studio game; do
		mkdir -p "$output/$target"
		cp "web/$target/index.html" "$output/$target/"
	done
	(cd web/api && vite build --outDir "$output/api" --emptyOutDir)
	tsc -p web/api/tsconfig.json --noEmit --noUnusedLocals --noUnusedParameters
	if [[ ! -f "$output/api/index.mjs" ]]; then
		echo 'Missing bundled Neon API. No files were uploaded.' >&2
		return 1
	fi
	SERAKKI_API_BUNDLE="$output/api/index.mjs" node --input-type=module <<'NODE'
import { pathToFileURL } from "node:url";
const { default: app } = await import(pathToFileURL(process.env.SERAKKI_API_BUNDLE).href);
const response = await app.fetch(new Request("https://api.example.test/health"));
if (response.status !== 200 || (await response.json()).status !== "ok") {
	throw new Error("Compiled Neon Fetch handler failed its health request.");
}
console.log("Compiled Neon Fetch handler is available.");
NODE
	dependency_check
	for target in site my studio game; do
		if [[ ! -f "$output/$target/index.html" ]]; then
			printf 'Missing %s/index.html. No files were uploaded.\n' "$target" >&2
			return 1
		fi
		find "$output/$target" -type f -print0 >"$output/$target.files"
	done
)

# @cmd Build every hosted target, apply its Terraform infrastructure and publish all four Bunny websites
# @arg environment! Target environment: dev or prod
deploy() (
	local _infra_dir _infra_bucket _infra_region _infra_key environment
	_infra_target deploy "$@"
	web-build "$environment"
	if [[ ! -f infra/app/functions.tf ]]; then
		echo 'Deployment awaits Neon provider integration in infra/app/functions.tf. No cloud changes were made.' >&2
		return 1
	fi
	_infra_prepare app
	_infra_require_secrets
	_infra_require_backend
	# SOPS launches only the publisher; build tools never receive decrypted credentials.
	infra-apply "$environment"
	export -f _web_publish
	sops exec-env infra/secrets.enc.json "bash -c '_web_publish $environment'"
)

_web_publish() (
	set -euo pipefail
	set +x
	local environment="$1" output target phase file relative storage prefix bucket pullzone
	: "${BUNNYNET_API_KEY:?Missing Bunny API key in encrypted secrets}"
	: "${NEON_API_KEY:?Missing Neon API key in encrypted secrets}"
	output="$PWD/.out/web/$environment"
	prefix="$(jq -er '.prefix' infra/app.json)"
	storage="$(TF_WORKSPACE="$environment" terraform -chdir=infra/app output -json storage)"
	# Check every destination before the first upload, including the exact environment prefix.
	printf '%s' "$storage" | jq -e --arg prefix "$prefix-$environment-" '
		. as $storage | all(["site", "my", "studio", "game"][];
			. as $target | $storage[$target].bucket == ($prefix + $target) and
			($storage[$target].pullzone | type == "number" and . > 0))
	' >/dev/null
	for phase in assets html; do
		for target in site my studio game; do
			bucket="$(printf '%s' "$storage" | jq -er --arg target "$target" '.[$target].bucket')"
			while IFS= read -r -d '' file; do
				if [[ "$phase" == assets && "$file" == *.html || "$phase" == html && "$file" != *.html ]]; then continue; fi
				relative="${file#"$output/$target/"}"
				bunny storage files upload "$file" --zone "$bucket" --to "$relative" --checksum --output json >/dev/null
			done <"$output/$target.files"
		done
	done
	for target in site my studio game; do
		pullzone="$(printf '%s' "$storage" | jq -er --arg target "$target" '.[$target].pullzone')"
		bunny api POST "/pullzone/$pullzone/purgeCache" --output json >/dev/null
	done
	printf 'Published all four static websites to %s.\n' "$environment"
)

# @cmd Verify public HTTPS for all four sites and the Neon API after DNS/TLS provisioning
# @arg environment! Target environment: dev or prod
web-smoke() (
	local environment target host title
	_infra_target web-smoke "$@"
	for target in site my studio game api; do
		host="$(jq -er --arg environment "$environment" --arg target "$target" '.domain as $domain | .dns[$environment][$target] | if . == "" then $domain else . + "." + $domain end' infra/app.json)"
		if [[ "$target" == api ]]; then
			curl --fail --silent --show-error --max-time 20 "https://$host/health" | jq -e '.status == "ok"' >/dev/null
		elif [[ "$target" == site ]]; then
			curl --fail --silent --show-error --max-time 20 "https://$host/" | rg -i '<title>[^<]*Serakki' >/dev/null
		else
			case "$target" in
			my) title=My ;;
			studio) title=Studio ;;
			game) title=Game ;;
			esac
			curl --fail --silent --show-error --max-time 20 "https://$host/" | rg "Hello from Serakki $title" >/dev/null
		fi
		printf 'HTTPS OK: %s\n' "$host"
	done
)

# @cmd Create the private S3 zone required before Terraform backend initialization
infra-bootstrap-create() (
	_infra_no_arguments infra-bootstrap-create "$@"
	local _infra_dir _infra_bucket _infra_region _infra_key zone_id
	_infra_prepare bootstrap
	zone_id="$(_infra_state_zone_id)"
	if [[ -n "$zone_id" ]]; then
		printf 'State zone already exists: %s (ID %s)\n' "$_infra_bucket" "$zone_id"
		return
	fi
	if [[ -e "$_infra_dir/.terraform/terraform.tfstate" || -e infra/secrets.enc.json ]]; then
		echo 'State zone missing but bootstrap metadata or secrets exist. Recover the original backend.' >&2
		return 1
	fi
	printf 'Creating private S3 state zone: %s (%s)\n' "$_infra_bucket" "$_infra_region"
	# The creation response can contain passwords; never publish it to the terminal.
	bunny storage zones create "$_infra_bucket" --region "$(printf '%s' "$_infra_region" | tr '[:lower:]' '[:upper:]')" \
		--tier hdd --s3 --no-pull-zone --no-link --force --profile "${BUNNYNET_PROFILE:-default}" --output json >/dev/null
)

# @cmd Encrypt a supplied Bunny API key and import the state zone's S3 credentials
infra-secrets-init() (
	_infra_no_arguments infra-secrets-init "$@"
	set +x
	umask 077
	local _infra_bucket _infra_region zone_id recipients encrypted
	if [[ -e infra/secrets.enc.json ]]; then
		echo 'Secrets already exist. Use argc infra-secrets-edit.' >&2
		return 1
	fi
	if [[ -n "${SOPS_AGE_KEY_FILE:-}" && ! -f "$SOPS_AGE_KEY_FILE" ]]; then
		echo 'SOPS_AGE_KEY_FILE must point to an existing private age identity.' >&2
		return 1
	fi
	_infra_sops_identity
	if [[ ! -f "$SOPS_AGE_KEY_FILE" && -e .sops.yaml ]]; then
		echo 'Restore the existing Serakki age identity before initializing secrets.' >&2
		return 1
	fi
	_infra_state_config
	_infra_environment
	read -rs -p 'Bunny account API key: ' BUNNYNET_API_KEY
	printf '\n'
	: "${BUNNYNET_API_KEY:?Bunny account API key is required}"
	export BUNNYNET_API_KEY
	read -rs -p 'Neon organization API key: ' NEON_API_KEY
	printf '\n'
	: "${NEON_API_KEY:?Neon organization API key is required}"
	export NEON_API_KEY
	zone_id="$(_infra_state_zone_id)"
	if [[ -z "$zone_id" ]]; then
		echo 'State zone missing. Run argc infra-bootstrap-create first.' >&2
		return 1
	fi
	if [[ ! -f "$SOPS_AGE_KEY_FILE" ]]; then
		mkdir -p "$(dirname "$SOPS_AGE_KEY_FILE")"
		age-keygen -o "$SOPS_AGE_KEY_FILE"
	fi
	if [[ ! -e .sops.yaml ]]; then
		recipients="$(age-keygen -y "$SOPS_AGE_KEY_FILE" | jq -Rsc 'split("\n") | map(select(length > 0)) | join(",")')"
		printf 'creation_rules:\n  - path_regex: ^infra/.*\\.enc\\.json$\n    age: %s\n' "$recipients" >.sops.yaml
	fi
	encrypted="$(mktemp infra/.secrets.enc.XXXXXX)"
	trap "$(printf 'rm -f -- %q' "$encrypted")" EXIT
	# Credentials cross stdin and process environments, never arguments or plaintext files.
	bunny storage zones credentials "$zone_id" --connection s3 --show-secret --no-save-env \
		--profile "${BUNNYNET_PROFILE:-default}" --output json |
		jq -e --arg id "$zone_id" --arg bucket "$_infra_bucket" --arg region "$_infra_region" '
			select(.accessKeyId == $bucket and .region == $region and (.secretAccessKey | type == "string" and length > 0)) |
			{
				BUNNYNET_API_KEY: env.BUNNYNET_API_KEY,
				NEON_API_KEY: env.NEON_API_KEY,
				AWS_ACCESS_KEY_ID: .accessKeyId,
				AWS_SECRET_ACCESS_KEY: .secretAccessKey,
				AWS_REGION: .region,
				TF_VAR_state_zone_id: $id
			}
		' | sops encrypt --filename-override infra/secrets.enc.json >"$encrypted"
	sops decrypt --input-type json --output-type json "$encrypted" >/dev/null
	mv "$encrypted" infra/secrets.enc.json
	printf 'Encrypted: infra/secrets.enc.json\nPrivate age identity: %s\n' "$SOPS_AGE_KEY_FILE"
)

# @cmd Edit encrypted provider/backend credentials with SOPS
infra-secrets-edit() (
	_infra_no_arguments infra-secrets-edit "$@"
	set +x
	umask 077
	_infra_require_secrets
	sops edit infra/secrets.enc.json
)

# @cmd Initialize the bootstrap directly against its private S3 state
infra-bootstrap-init() (
	_infra_no_arguments infra-bootstrap-init "$@"
	local _infra_dir _infra_bucket _infra_region _infra_key
	_infra_prepare bootstrap
	_infra_require_secrets
	export TF_WORKSPACE=default
	_infra_backend_config >"$_infra_dir/.backend.s3.tfbackend"
	sops exec-env infra/secrets.enc.json 'terraform -chdir=infra/bootstrap init -backend-config=.backend.s3.tfbackend'
)

# @cmd Preview the state-zone import and read the existing DNS zone
infra-bootstrap-plan() (
	_infra_no_arguments infra-bootstrap-plan "$@"
	local _infra_dir _infra_bucket _infra_region _infra_key
	_infra_prepare bootstrap
	_infra_require_secrets
	_infra_require_backend
	export TF_WORKSPACE=default
	sops exec-env infra/secrets.enc.json 'terraform -chdir=infra/bootstrap plan'
)

# @cmd Apply the bootstrap after Terraform's interactive plan review
infra-bootstrap-apply() (
	_infra_no_arguments infra-bootstrap-apply "$@"
	local _infra_dir _infra_bucket _infra_region _infra_key
	_infra_prepare bootstrap
	_infra_require_secrets
	_infra_require_backend
	export TF_WORKSPACE=default
	sops exec-env infra/secrets.enc.json 'terraform -chdir=infra/bootstrap apply'
)

# @cmd Initialize one environment's S3-backed Terraform workspace
# @arg environment! Terraform workspace: dev or prod
infra-init() (
	local _infra_dir _infra_bucket _infra_region _infra_key environment
	_infra_target infra-init "$@"
	_infra_prepare app
	_infra_require_secrets
	_infra_backend_config >"$_infra_dir/.backend.s3.tfbackend"
	sops exec-env infra/secrets.enc.json "TF_WORKSPACE=default terraform -chdir=infra/app init -backend-config=.backend.s3.tfbackend && terraform -chdir=infra/app workspace select -or-create $environment"
)

# @cmd Preview Bunny storage/CDN and explicitly published domains for one environment
# @arg environment! Terraform workspace: dev or prod
infra-plan() (
	local _infra_dir _infra_bucket _infra_region _infra_key environment
	_infra_target infra-plan "$@"
	_infra_prepare app
	_infra_require_secrets
	_infra_require_backend
	sops exec-env infra/secrets.enc.json "terraform -chdir=infra/app workspace select $environment && TF_WORKSPACE=$environment terraform -chdir=infra/app plan"
)

# @cmd Apply one environment after Terraform's interactive plan review
# @arg environment! Terraform workspace: dev or prod
infra-apply() (
	local _infra_dir _infra_bucket _infra_region _infra_key environment
	_infra_target infra-apply "$@"
	_infra_prepare app
	_infra_require_secrets
	_infra_require_backend
	sops exec-env infra/secrets.enc.json "terraform -chdir=infra/app workspace select $environment && TF_WORKSPACE=$environment terraform -chdir=infra/app apply"
)

# @cmd Format the Bunny Terraform configuration
infra-format() {
	_infra_no_arguments infra-format "$@"
	terraform fmt -recursive infra
}

# @cmd Refresh pinned Bunny provider checksums for supported development platforms
infra-lock() (
	_infra_no_arguments infra-lock "$@"
	local root
	_infra_environment
	unset BUNNYNET_API_KEY NEON_API_KEY
	for root in bootstrap app; do
		terraform -chdir="infra/$root" providers lock -platform=darwin_arm64 -platform=linux_amd64 -platform=linux_arm64 -platform=windows_amd64
	done
)

# @cmd Validate Terraform in an isolated directory without cloud credentials or remote state
infra-check() (
	_infra_no_arguments infra-check "$@"
	local directory root environment
	_infra_environment
	unset BUNNYNET_API_KEY NEON_API_KEY
	bash -n "$0"
	terraform fmt -check -recursive infra
	directory="$(mktemp -d "${TMPDIR:-/tmp}/serakki-infra-check.XXXXXX")"
	trap "$(printf 'rm -rf -- %q' "$directory")" EXIT
	mkdir -p "$directory/infra/bootstrap" "$directory/infra/app"
	cp infra/backend.json infra/app.json "$directory/infra/"
	for root in bootstrap app; do
		cp "infra/$root/"*.tf "infra/$root/.terraform.lock.hcl" "$directory/infra/$root/"
		terraform -chdir="$directory/infra/$root" init -backend=false -input=false -lockfile=readonly
		terraform -chdir="$directory/infra/$root" validate
	done
	mkdir -p "$directory/infra/app/tests"
	cp test/infra/*.tftest.hcl "$directory/infra/app/tests/"
	for environment in dev prod; do
		TF_WORKSPACE="$environment" terraform -chdir="$directory/infra/app" test
	done
)

_infra_prepare() {
	set +x
	umask 077
	_infra_environment
	_infra_state_config
	_infra_dir="$PWD/infra/$1"
	_infra_key="$1/terraform.tfstate"
}

_infra_state_config() {
	local config
	config="$(jq -er '
		select(.bucket | type == "string" and test("^[a-z0-9-]+$")) |
		select(.region | type == "string" and test("^[a-z]+$")) |
		[.bucket, .region] | @tsv
	' infra/backend.json)"
	IFS=$'\t' read -r _infra_bucket _infra_region <<<"$config"
}

_infra_state_zone_id() {
	bunny storage zones list --profile "${BUNNYNET_PROFILE:-default}" --output json |
		jq -r --arg name "$_infra_bucket" 'first(.[] | select(.Name == $name) | .Id) // ""'
}

_infra_target() {
	local task="$1"
	shift
	if [[ "$#" -ne 1 || ! "$1" =~ ^(dev|prod)$ ]]; then
		printf 'Usage: argc %s <dev|prod>\n' "$task" >&2
		return 2
	fi
	environment="$1"
}

_infra_require_secrets() {
	if [[ ! -f infra/secrets.enc.json ]]; then
		echo 'Run argc infra-bootstrap-create, then argc infra-secrets-init.' >&2
		return 1
	fi
	_infra_sops_identity
	unset BUNNYNET_API_KEY NEON_API_KEY TF_VAR_state_zone_id
}

_infra_sops_identity() {
	export SOPS_AGE_KEY_FILE="${SOPS_AGE_KEY_FILE:-${XDG_CONFIG_HOME:-$HOME/.config}/sops/age/serakki.agekey}"
	if [[ "$SOPS_AGE_KEY_FILE" != /* || "$SOPS_AGE_KEY_FILE" == "$PWD/"* ]]; then
		echo 'The private Serakki age identity must use an absolute path outside the repository.' >&2
		return 1
	fi
}

_infra_environment() {
	local name
	for name in ${!AWS_@} ${!TF_LOG@} ${!TF_CLI_ARGS@}; do unset "$name"; done
	unset TF_DATA_DIR TF_WORKSPACE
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

eval "$(argc --argc-eval "$0" "$@")"
