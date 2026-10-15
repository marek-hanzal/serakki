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

# @cmd Install exact JavaScript dependencies and available host provider releases
install() {
	npm ci || return $?
	if _infra_provider_platform >/dev/null 2>&1; then
		infra-provider-install
	else
		echo 'JavaScript dependencies installed; Terraform provider releases support macOS arm64/amd64 and Linux amd64.'
	fi
}

# @cmd Apply the pinned dependency patches and fail if a patch no longer applies
patch-dependencies() {
	npx --no-install patch-package --error-on-fail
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
  argc patch-dependencies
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
	command jscpd --config jscpd.json web/site/src web/site/build web/site/vite.config.ts web/site/editor-demo.vite.config.ts
}

# @cmd Format website source and build tooling
website-format() {
	biome format --write web/site
}

# @cmd Build current website source and serve the static documents
# @option --port=4173 Static preview port
website-preview() {
	export SERAKKI_WEBSITE_PREVIEW_PORT="${argc_port:-4173}"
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
	for target in my game studio; do
		tsc -p "web/$target/tsconfig.json" --noEmit --noUnusedLocals --noUnusedParameters
	done
}

# @cmd Validate the complete active dependency graph
dc() {
	dependency_check
}

# @cmd Check duplicate code across source and hosted targets
jscpd() {
	command jscpd --config jscpd.json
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
	jscpd
	if [[ "${argc_skip_tests:-0}" != 1 ]]; then
		test
	fi
}

_web_environment() {
	local environment="$1" domain target name origin
	case "$environment" in dev | prod | local | preview) ;; *) echo 'Expected dev, prod, local or preview.' >&2; return 2 ;; esac
	if [[ "$environment" == preview ]]; then
		export VITE_SERAKKI_API_URL=https://api.serakki.localhost:1355/api
		export VITE_SERAKKI_MY_URL=https://my.serakki.localhost:1355
		export VITE_SERAKKI_GAME_URL=https://game.serakki.localhost:1355
		export VITE_SERAKKI_STUDIO_URL=https://studio.serakki.localhost:1355
		export SERAKKI_PACK_ORIGIN="https://$(jq -er '.dev | .dns.pack.name + "." + .domain' infra/app.json)"
		# Preview reads the cloud's active publication; it never activates its own candidate.
		unset SERAKKI_WEB_PUBLICATION
		return
	elif [[ "$environment" == local ]]; then
		export VITE_SERAKKI_API_URL=http://127.0.0.1:4177/api
		export VITE_SERAKKI_MY_URL=http://127.0.0.1:4174
		export VITE_SERAKKI_GAME_URL=http://127.0.0.1:4175
		export VITE_SERAKKI_STUDIO_URL=http://127.0.0.1:4176
		export SERAKKI_PACK_ORIGIN=http://127.0.0.1:4178
	else
		domain="$(jq -er --arg environment "$environment" '.[$environment].domain' infra/app.json)" || return $?
		for target in api my game studio; do
			name="$(jq -er --arg environment "$environment" --arg target "$target" '.[$environment].dns[$target].name' infra/app.json)" || return $?
			origin="https://$name.$domain"
			case "$target" in
				api) export VITE_SERAKKI_API_URL="$origin/api" ;;
				my) export VITE_SERAKKI_MY_URL="$origin" ;;
				game) export VITE_SERAKKI_GAME_URL="$origin" ;;
				studio) export VITE_SERAKKI_STUDIO_URL="$origin" ;;
			esac
		done
	fi
	if [[ "$environment" != local ]]; then
		name="$(jq -er --arg environment "$environment" '.[$environment].dns.pack.name' infra/app.json)" || return $?
		export SERAKKI_PACK_ORIGIN="https://$name.$domain"
	fi
	export SERAKKI_WEB_PUBLICATION="$PWD/.out/web-data/$environment/publication.json"
}

# @cmd Build and typecheck one hosted application without cloud credentials
# @arg environment! Target environment: dev, prod, local or preview
# @arg target! Hosted application: my, game, studio or api
web-target-build() (
	local environment="${1:-}" target="${2:-}" output
	if [[ "$#" != 2 ]]; then echo 'Usage: argc web-target-build <dev|prod|local|preview> <my|game|studio|api>' >&2; return 2; fi
	case "$target" in my | game | studio | api) ;; *) echo 'Expected my, game, studio or api.' >&2; return 2 ;; esac
	_infra_environment
	unset BUNNYNET_API_KEY NEON_API_KEY RESEND_API_KEY SERAKKI_AUTH_SECRET
	_web_environment "$environment" || return $?
	output="$PWD/.out/web/$environment/$target"
	# My's public registration bundles a few current renditions from the shared web artwork source.
	if [[ "$target" == my ]]; then website-prepare || return $?; fi
	vite build --config "web/$target/vite.config.ts" --outDir "$output" --emptyOutDir
	tsc -p "web/$target/tsconfig.json" --noEmit --noUnusedLocals --noUnusedParameters
)

# @cmd Build and preview one hosted frontend against the local API
# @arg target! Hosted frontend: my, game or studio
web-target-preview() (
	local target="${1:-}" port
	if [[ "$#" != 1 ]]; then echo 'Usage: argc web-target-preview <my|game|studio>' >&2; return 2; fi
	case "$target" in my) port=4174 ;; game) port=4175 ;; studio) port=4176 ;; *) echo 'Expected my, game or studio.' >&2; return 2 ;; esac
	web-target-build local "$target"
	vite preview --config "web/$target/vite.config.ts" --outDir "$PWD/.out/web/local/$target" --host 127.0.0.1 --port "$port" --strictPort
)

# @cmd Build and serve the local hosted API using explicit DATABASE_URL and S3 environment
web-api-preview() (
	_infra_no_arguments web-api-preview "$@"
	_web_environment local
	export APP_ENV=local
	export SERAKKI_MY_ORIGIN="$VITE_SERAKKI_MY_URL" SERAKKI_GAME_ORIGIN="$VITE_SERAKKI_GAME_URL" SERAKKI_STUDIO_ORIGIN="$VITE_SERAKKI_STUDIO_URL"
	: "${DATABASE_URL:?An explicit direct DATABASE_URL is required for local API migrations}"
	web-migration-build local
	node "$PWD/.out/web/local/migration/migrate.mjs"
	web-target-build local api
	SERAKKI_API_BUNDLE="$PWD/.out/web/local/api/index.mjs" node --input-type=module <<'NODE'
import { serve } from "@hono/node-server";
import { pathToFileURL } from "node:url";
const { default: app } = await import(pathToFileURL(process.env.SERAKKI_API_BUNDLE).href);
serve({ fetch: app.fetch, hostname: "127.0.0.1", port: 4177 }, () => console.log("Serakki API: http://127.0.0.1:4177"));
NODE
)

# @cmd Build the standalone SQL migration runner without cloud credentials
# @arg environment! Target environment: dev, prod, local or preview
web-migration-build() (
	if [[ "$#" != 1 ]]; then echo 'Usage: argc web-migration-build <dev|prod|local|preview>' >&2; return 2; fi
	_infra_environment
	_web_environment "$1" || return $?
	unset BUNNYNET_API_KEY NEON_API_KEY RESEND_API_KEY DATABASE_URL SERAKKI_AUTH_SECRET
	vite build --config src/application-build/config/MigrationViteConfig.ts --outDir "$PWD/.out/web/$1/migration" --emptyOutDir
)

# @cmd Build the Docker preview artifacts without cloud credentials
preview-web-build() (
	_infra_no_arguments preview-web-build "$@"
	_infra_environment
	unset BUNNYNET_API_KEY NEON_API_KEY RESEND_API_KEY DATABASE_URL SERAKKI_AUTH_SECRET
	_web_environment preview
	local output="$PWD/.out/web/preview" target
	rm -rf "$output"
	mkdir -p "$output/site"
	(
		export SERAKKI_PACK_ORIGIN=https://serakki.localhost:1355/__packs
		website-build
	)
	cp -R .out/website/client/. "$output/site/"
	mkdir -p "$output/site/__packs"
	cp -R .out/website-playground/pack/. "$output/site/__packs/"
	for target in my game studio api; do web-target-build preview "$target"; done
	web-migration-build preview
	vite build --config src/application-build/config/WebPreviewViteConfig.ts --outDir "$output/server" --emptyOutDir
)

# @cmd Serve the built static preview documents inside Docker
preview-web-frontends() (
	_infra_no_arguments preview-web-frontends "$@"
	exec node .out/web/preview/server/serve.mjs
)

# @cmd Migrate cloud dev and serve the built preview API inside Docker
preview-web-api() (
	_infra_no_arguments preview-web-api "$@"
	_web_environment preview
	export SERAKKI_MY_ORIGIN="$VITE_SERAKKI_MY_URL" SERAKKI_GAME_ORIGIN="$VITE_SERAKKI_GAME_URL" SERAKKI_STUDIO_ORIGIN="$VITE_SERAKKI_STUDIO_URL"
	node .out/web/preview/migration/migrate.mjs
	export SERAKKI_API_BUNDLE="$PWD/.out/web/preview/api/index.mjs"
	exec node --input-type=module <<'NODE'
import { serve } from "@hono/node-server";
import { pathToFileURL } from "node:url";
const { default: app } = await import(pathToFileURL(process.env.SERAKKI_API_BUNDLE).href);
const server = serve({ fetch: app.fetch, hostname: "0.0.0.0", port: 8080 });
process.on("SIGTERM", () => server.close(() => process.exit(0)));
process.on("SIGINT", () => server.close(() => process.exit(0)));
NODE
)

# @cmd Build and run local HTTPS applications/API in Docker against cloud dev
preview-web() (
	_infra_no_arguments preview-web "$@"
	if [[ "$(uname -s)" != Darwin ]]; then echo 'preview-web supports macOS only.' >&2; return 1; fi
	local environment=dev _infra_dir _infra_bucket _infra_region _infra_key
	unset DATABASE_URL S3_ENDPOINT S3_REGION S3_BUCKET S3_ACCESS_KEY_ID S3_SECRET_ACCESS_KEY NEON_AUTH_BASE_URL SERAKKI_AUTH_SECRET BUNNYNET_API_KEY NEON_API_KEY RESEND_API_KEY
	unset STRIPE_SECRET_KEY STRIPE_PUBLIC_KEY STRIPE_API_KEY STRIPE_ACCOUNT
	docker info --format '{{.ServerVersion}}' >/dev/null
	portless --version >/dev/null
	_infra_prepare app
	_infra_provider_config "$_infra_dir/.terraform/providers" || return $?
	_infra_require_secrets
	_infra_require_backend
	# Image build receives no provider, database or S3 credentials.
	docker compose -p serakki-preview -f infra/preview/compose.yaml build
	export -f _web_preview_run _web_preview_cleanup
	sops exec-env infra/secrets.enc.json 'bash -c _web_preview_run'
)

_web_preview_cleanup() {
	local route
	for route in serakki my.serakki game.serakki studio.serakki api.serakki; do portless alias --remove "$route" >/dev/null 2>&1 || true; done
	docker compose -p serakki-preview -f infra/preview/compose.yaml down >/dev/null 2>&1 || true
}

_web_preview_run() (
	set -euo pipefail
	set +x
	local runtime name value frontend_port api_port route
	runtime="$(TF_WORKSPACE=dev terraform -chdir=infra/app show -json | jq -ce '
		select(.values.outputs.environment.value.name == "dev") |
		.values.root_module.resources |
		(map(select(.address == "neon_project.app"))[0].values.connection_uri) as $database |
		(map(select(.address == "neon_function.api"))[0].values.environment_variables) + {DATABASE_URL: $database}
	')"
	for name in DATABASE_URL S3_ENDPOINT S3_REGION S3_BUCKET S3_ACCESS_KEY_ID S3_SECRET_ACCESS_KEY NEON_AUTH_BASE_URL SERAKKI_AUTH_SECRET; do
		value="$(jq -er --arg name "$name" '.[$name] | select(type == "string" and length > 0)' <<<"$runtime")"
		export "$name=$value"
	done
	unset runtime value BUNNYNET_API_KEY NEON_API_KEY RESEND_API_KEY AWS_ACCESS_KEY_ID AWS_SECRET_ACCESS_KEY
	unset STRIPE_SECRET_KEY STRIPE_PUBLIC_KEY STRIPE_API_KEY STRIPE_ACCOUNT
	trap _web_preview_cleanup EXIT
	trap 'exit 130' INT
	trap 'exit 143' TERM
	docker compose -p serakki-preview -f infra/preview/compose.yaml up -d --wait
	# The shared proxy outlives preview; it must never inherit cloud credentials.
	unset DATABASE_URL S3_ENDPOINT S3_REGION S3_BUCKET S3_ACCESS_KEY_ID S3_SECRET_ACCESS_KEY NEON_AUTH_BASE_URL SERAKKI_AUTH_SECRET
	frontend_port="$(docker compose -p serakki-preview -f infra/preview/compose.yaml port frontends 8080)"
	api_port="$(docker compose -p serakki-preview -f infra/preview/compose.yaml port api 8080)"
	# One Serakki preview owns these five names; unrelated Portless routes remain untouched.
	portless proxy start --https --port 1355
	if [[ "$(portless get serakki --no-worktree)" != https://serakki.localhost:1355 ]]; then
		echo 'Portless is already running with different HTTPS/domain settings. Stop that proxy before starting Serakki preview.' >&2
		return 1
	fi
	for route in serakki my.serakki game.serakki studio.serakki api.serakki; do
		if [[ "$route" == api.serakki ]]; then name="${api_port##*:}"; else name="${frontend_port##*:}"; fi
		portless alias "$route" "$name"
	done
	# Chrome resolves .localhost itself; Safari and Node use the macOS resolver.
	if ! node --input-type=module <<'NODE'
import { lookup } from "node:dns/promises";
try {
  for (const name of ["serakki", "my.serakki", "game.serakki", "studio.serakki", "api.serakki"]) {
    const { address } = await lookup(`${name}.localhost`);
    if (address !== "127.0.0.1" && address !== "::1") process.exit(1);
  }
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
	printf '\nSerakki preview (cloud dev):\n'
	for route in serakki my.serakki game.serakki studio.serakki api.serakki; do printf '  https://%s.localhost:1355\n' "$route"; done
	printf '\nCtrl+C stops the preview and removes its routes.\n'
	docker compose -p serakki-preview -f infra/preview/compose.yaml logs --follow
)

# @cmd Build the incremental static publisher without cloud credentials
# @arg environment! Target environment: dev or prod
web-publisher-build() (
	local environment
	_infra_target web-publisher-build "$@" || return $?
	_infra_environment
	unset BUNNYNET_API_KEY NEON_API_KEY RESEND_API_KEY DATABASE_URL SERAKKI_AUTH_SECRET
	vite build --config src/application-build/config/WebPublisherViteConfig.ts --outDir "$PWD/.out/web/$environment/publisher" --emptyOutDir
)

# @cmd Prepare canonical hosted game and Editor publication inputs and media
# @arg environment! Target environment: dev, prod or local
web-prepare() (
	if [[ "$#" != 1 ]]; then echo 'Usage: argc web-prepare <dev|prod|local>' >&2; return 2; fi
	local environment="$1"
	_infra_environment
	unset BUNNYNET_API_KEY NEON_API_KEY RESEND_API_KEY SERAKKI_AUTH_SECRET
	_web_environment "$environment" || return $?
	run_repo_utils web-publication --pack-origin "$SERAKKI_PACK_ORIGIN" --output "$PWD/.out/web-data/$environment"
)

# @cmd Serve prepared local game packs for all hosted previews
web-pack-preview() (
	_infra_no_arguments web-pack-preview "$@"
	if [[ ! -d .out/web-data/local/pack ]]; then
		echo 'Run argc web-prepare local first.' >&2
		return 1
	fi
	node --input-type=module <<'NODE'
import { serve } from "@hono/node-server";
import { serveStatic } from "@hono/node-server/serve-static";
import { Hono } from "hono";
import { cors } from "hono/cors";
const app = new Hono();
app.use("*", cors());
app.use("*", serveStatic({ root: ".out/web-data/local/pack" }));
serve({ fetch: app.fetch, hostname: "127.0.0.1", port: 4178 }, () => console.log("Serakki packs: http://127.0.0.1:4178"));
NODE
)

# @cmd Start an isolated local PostgreSQL cluster for hosted regression checks
# @option --bin <PATH> Directory containing PostgreSQL server binaries (otherwise PATH)
web-test-db-start() (
	local bin="${argc_bin:-}" data="$PWD/.out/web-test-db"
	if [[ -z "$bin" ]]; then bin="$(dirname "$(command -v postgres)")"; fi
	if [[ ! -x "$bin/postgres" ]]; then echo 'PostgreSQL server is required; pass --bin <directory>.' >&2; return 1; fi
	mkdir -p "$data"
	if [[ ! -f "$data/PG_VERSION" ]]; then
		"$bin/initdb" -D "$data" --username=serakki --auth=trust --no-locale >/dev/null
	fi
	if ! "$bin/pg_ctl" -D "$data" status >/dev/null 2>&1; then
		"$bin/pg_ctl" -D "$data" -l "$data/server.log" -o '-h 127.0.0.1 -p 55433 -k /tmp' -w start
	fi
	if [[ "$("$bin/psql" -h 127.0.0.1 -p 55433 -U serakki -d postgres -Atc "SELECT 1 FROM pg_database WHERE datname = 'serakki_web'")" != 1 ]]; then
		"$bin/createdb" -h 127.0.0.1 -p 55433 -U serakki serakki_web
	fi
	# Local development mirrors only the managed Auth UUID/FK target, without an Auth service.
	"$bin/psql" -h 127.0.0.1 -p 55433 -U serakki -d serakki_web -v ON_ERROR_STOP=1 \
		-c 'SET client_min_messages = warning; CREATE SCHEMA IF NOT EXISTS neon_auth; CREATE TABLE IF NOT EXISTS neon_auth."user" (id uuid PRIMARY KEY)' >/dev/null
	echo 'DATABASE_URL=postgresql://serakki@127.0.0.1:55433/serakki_web'
)

# @cmd Stop the isolated hosted-test PostgreSQL cluster
# @option --bin <PATH> Directory containing PostgreSQL server binaries (otherwise PATH)
web-test-db-stop() (
	local bin="${argc_bin:-}" data="$PWD/.out/web-test-db"
	if [[ -z "$bin" ]]; then bin="$(dirname "$(command -v postgres)")"; fi
	"$bin/pg_ctl" -D "$data" -m fast -w stop
)

# @cmd Build all hosted applications and the bundled Neon API without cloud credentials
# @arg environment! Target environment: dev or prod
web-build() (
	local environment target output
	_infra_target web-build "$@" || return $?
	_infra_environment
	unset BUNNYNET_API_KEY NEON_API_KEY RESEND_API_KEY
	for target in my studio game; do
		if [[ ! -f "web/$target/index.html" ]]; then
			printf 'Web deployment is not ready: missing web/%s/index.html. No files were uploaded.\n' "$target" >&2
			return 1
		fi
	done
	_web_environment "$environment" || return $?
	output="$PWD/.out/web/$environment"
	rm -rf "$output"
	mkdir -p "$output/site"
	website-build
	cp -R .out/website/client/. "$output/site/"
	web-prepare "$environment"
	mkdir -p "$output/pack"
	cp -R ".out/web-data/$environment/pack/." "$output/pack/"
	cp -R .out/website-playground/pack/. "$output/pack/"
	mkdir -p "$output/pack/public" "$output/pack/protected"
	printf '{"status":"ok"}\n' >"$output/pack/public/health.json"
	cp "$output/pack/public/health.json" "$output/pack/protected/health.json"
	for target in my studio game; do
		web-target-build "$environment" "$target"
	done
	web-target-build "$environment" api
	web-migration-build "$environment"
	web-publisher-build "$environment"
	if [[ ! -f "$output/api/index.mjs" ]]; then
		echo 'Missing bundled Neon API. No files were uploaded.' >&2
		return 1
	fi
	SERAKKI_API_BUNDLE="$output/api/index.mjs" node --input-type=module <<'NODE'
import { pathToFileURL } from "node:url";
import { readFile, writeFile } from "node:fs/promises";
import { zipSync } from "fflate";
const { default: app } = await import(pathToFileURL(process.env.SERAKKI_API_BUNDLE).href);
const response = await app.fetch(new Request("https://api.example.test/health"));
if (response.status !== 200 || (await response.json()).status !== "ok") {
	throw new Error("Compiled Neon Fetch handler failed its health request.");
}
console.log("Compiled Neon Fetch handler is available.");
const bundle = await readFile(process.env.SERAKKI_API_BUNDLE);
const archive = zipSync({ "index.mjs": [bundle, { mtime: new Date(1980, 0, 1) }] });
await writeFile(new URL("../api.zip", pathToFileURL(process.env.SERAKKI_API_BUNDLE)), archive);
NODE
	dependency_check
	for target in site my studio game pack; do
		if [[ "$target" != pack && ! -f "$output/$target/index.html" ]]; then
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
	_infra_target deploy "$@" || return $?
	web-build "$environment"
	_infra_prepare app || return $?
	_infra_provider_config "$_infra_dir/.terraform/providers" || return $?
	_infra_require_secrets || return $?
	_infra_require_backend || return $?
	# SOPS launches only the publisher; build tools never receive decrypted credentials.
	infra-apply "$environment"
	export -f _web_publish
	sops exec-env infra/secrets.enc.json "bash -c '_web_publish $environment'"
)

# @cmd Compare a prepared web build with Bunny without applying or publishing
# @arg environment! Target environment: dev or prod
web-publish-plan() (
	local _infra_dir _infra_bucket _infra_region _infra_key environment
	_infra_target web-publish-plan "$@" || return $?
	if [[ ! -f ".out/web/$environment/publisher/publish.mjs" ]]; then
		printf 'Missing prepared publisher. Run argc web-build %s first.\n' "$environment" >&2
		return 1
	fi
	_infra_prepare app || return $?
	_infra_require_secrets || return $?
	_infra_require_backend || return $?
	export -f _web_publish
	sops exec-env infra/secrets.enc.json "bash -c '_web_publish $environment --plan'"
)

_web_publish() (
	set -euo pipefail
	set +x
	local environment="$1" output storage prefix
	shift
	: "${BUNNYNET_API_KEY:?Missing Bunny API key in encrypted secrets}"
	output="$PWD/.out/web/$environment"
	prefix="$(jq -er --arg environment "$environment" '.[$environment].prefix' infra/app.json)"
	printf 'Reading %s deployment metadata from Terraform...\n' "$environment"
	storage="$(TF_WORKSPACE="$environment" terraform -chdir=infra/app output -json storage)"
	export SERAKKI_WEB_DEPLOYMENT
	SERAKKI_WEB_DEPLOYMENT="$(jq -cn --arg environment "$environment" --arg prefix "$prefix" \
		--arg output "$output" --arg publication "$PWD/.out/web-data/$environment/publication.json" \
		--argjson storage "$storage" \
		'{environment: $environment, prefix: $prefix, outputDirectory: $output, publicationFile: $publication, storage: $storage}')"
	unset NEON_API_KEY RESEND_API_KEY AWS_ACCESS_KEY_ID AWS_SECRET_ACCESS_KEY AWS_REGION AWS_SESSION_TOKEN
	unset STRIPE_SECRET_KEY STRIPE_PUBLIC_KEY STRIPE_API_KEY STRIPE_ACCOUNT
	node "$output/publisher/publish.mjs" "$@"
)

# @cmd Verify website/API HTTPS and public/protected pack delivery after provisioning
# @arg environment! Target environment: dev or prod
web-smoke() (
	local environment target host title
	_infra_target web-smoke "$@" || return $?
	for target in site my studio game api; do
		host="$(jq -er --arg environment "$environment" --arg target "$target" '.[$environment] | .domain as $domain | .dns[$target].name | if . == "" then $domain else . + "." + $domain end' infra/app.json)"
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
			curl --fail --silent --show-error --max-time 20 "https://$host/" | rg -i "<title>[^<]*Serakki[^<]*$title" >/dev/null
		fi
		printf 'HTTPS OK: %s\n' "$host"
	done
	host="$(jq -er --arg environment "$environment" '.[$environment] | .domain as $domain | .dns.pack.name + "." + $domain' infra/app.json)"
	curl --fail --silent --show-error --max-time 20 "https://$host/public/health.json" | jq -e '.status == "ok"' >/dev/null
	if [[ "$(curl --silent --show-error --max-time 20 --output /dev/null --write-out '%{http_code}' "https://$host/protected/health.json")" != 403 ]]; then
		echo 'Protected pack delivery must reject unsigned requests with HTTP 403.' >&2
		return 1
	fi
	printf 'HTTPS OK: %s (public available; protected requires a token)\n' "$host"
)

# @cmd Read public deployment metadata without exporting Terraform secrets
# @arg environment! Target environment: dev or prod
infra-info() (
	local _infra_dir _infra_bucket _infra_region _infra_key environment
	_infra_target infra-info "$@" || return $?
	_infra_prepare app || return $?
	_infra_require_secrets || return $?
	_infra_require_backend || return $?
	sops exec-env infra/secrets.enc.json "TF_WORKSPACE=$environment terraform -chdir=infra/app output -json" |
		jq '{environment: .environment.value, storage: .storage.value, api: .api.value, mail: .mail.value}'
)

# @cmd Verify native/custom Neon HTTPS and the public managed Auth JWKS endpoint
# @arg environment! Target environment: dev or prod
api-smoke() (
	local environment metadata native custom jwks
	_infra_target api-smoke "$@" || return $?
	metadata="$(infra-info "$environment")" || return $?
	native="$(printf '%s' "$metadata" | jq -er '.api.native_url')"
	custom="$(printf '%s' "$metadata" | jq -er '.api.custom_url')"
	jwks="$(printf '%s' "$metadata" | jq -er '.api.auth_jwks_url')"
	curl --fail --silent --show-error --max-time 30 "${native%/}/health" | jq -e '.status == "ok"' >/dev/null
	curl --fail --silent --show-error --max-time 30 "${custom%/}/health" | jq -e '.status == "ok"' >/dev/null
	curl --fail --silent --show-error --max-time 30 "$jwks" | jq -e '.keys | type == "array"' >/dev/null
	printf 'Native Neon API and managed Auth JWKS are available for %s.\n' "$environment"
)

# @cmd Read whitelisted live Neon Function identity and deployment metadata
# @arg environment! Target environment: dev or prod
api-info() (
	local _infra_dir _infra_bucket _infra_region _infra_key environment
	_infra_target api-info "$@" || return $?
	_infra_prepare app || return $?
	_infra_require_secrets || return $?
	_infra_require_backend || return $?
	export -f _api_info
	sops exec-env infra/secrets.enc.json "TF_WORKSPACE=$environment bash -c _api_info"
)

_infra_shared_dns_zone_id() {
	jq -er 'map({domain, dns_zone_id}) | unique | if length == 1 then .[0].dns_zone_id | select(type == "number" and . > 0) else error("Application environments must share one DNS zone for this command.") end' infra/app.json
}

# @cmd Read the existing Bunny DNS records for cutover snapshots and mail verification
infra-dns-info() (
	_infra_no_arguments infra-dns-info "$@"
	local zone
	_infra_environment
	_infra_require_secrets || return $?
	zone="$(_infra_shared_dns_zone_id)" || return $?
	sops exec-env infra/secrets.enc.json "bunny dns records list $zone --output json" | jq 'sort_by(.Id)'
)

# @cmd Read the environment's live Resend domain and public DNS requirements
# @arg environment! Target environment: dev or prod
infra-mail-info() (
	local environment domain arguments
	_infra_target infra-mail-info "$@" || return $?
	_infra_environment
	_infra_require_secrets || return $?
	domain="$(jq -er --arg environment "$environment" '.[$environment] | .domain as $domain | .dns.site.name | if . == "" then $domain else . + "." + $domain end' infra/app.json)"
	arguments="$(printf '_infra_mail_info %q' "$domain")"
	export -f _infra_mail_info
	sops exec-env infra/secrets.enc.json "bash -c $(printf '%q' "$arguments")"
)

_infra_mail_info() {
	python3 - "$1" <<'PYMAIL'
import json, os, sys, urllib.error, urllib.parse, urllib.request
key = os.environ.get("RESEND_API_KEY")
if not key:
    raise SystemExit("Add RESEND_API_KEY with Full access using argc infra-secrets-edit.")
def get(path):
    request = urllib.request.Request("https://api.resend.com" + path, headers={"Authorization": "Bearer " + key, "User-Agent": "Serakki-Infra/1.0"})
    try:
        with urllib.request.urlopen(request, timeout=30) as response:
            return json.load(response)
    except urllib.error.HTTPError as error:
        raise SystemExit(f"Resend inspection failed with HTTP {error.code}.") from None
domain = sys.argv[1]
path = "/domains?limit=100"
while True:
    page = get(path)
    domains = page["data"]
    found = next((entry for entry in domains if entry["name"] == domain), None)
    if found:
        detail = get("/domains/" + urllib.parse.quote(found["id"], safe=""))
        print(json.dumps({field: detail.get(field) for field in ["id", "name", "region", "status", "capabilities", "records"]}, indent=2))
        break
    if not page.get("has_more"):
        print(json.dumps({"name": domain, "status": "absent"}))
        break
    if not domains:
        raise SystemExit("Resend returned an empty page with has_more=true.")
    next_path = "/domains?limit=100&after=" + urllib.parse.quote(domains[-1]["id"], safe="")
    if next_path == path:
        raise SystemExit("Resend repeated its pagination cursor.")
    path = next_path
PYMAIL
}

# @cmd Adopt the exact existing production Webglobe DNS records without changing remote DNS
infra-mail-adopt() (
	_infra_no_arguments infra-mail-adopt "$@"
	local environment=prod _infra_dir _infra_bucket _infra_region _infra_key
	_infra_prepare app || return $?
	_infra_provider_config "$_infra_dir/.terraform/providers" || return $?
	_infra_require_secrets || return $?
	_infra_require_backend || return $?
	export -f _infra_mail_info _infra_mail_adopt _infra_shared_dns_zone_id
	sops exec-env infra/secrets.enc.json 'bash -c _infra_mail_adopt'
)

_infra_mail_adopt() (
	set -euo pipefail
	set +x
	local directory environment zone address identity config=infra/app/mail-cutover.tf.json
	directory="$(mktemp -d "${TMPDIR:-/tmp}/serakki-mail-adopt.XXXXXX")"
	trap "$(printf 'rm -rf -- %q' "$directory")" EXIT
	zone="$(_infra_shared_dns_zone_id)"
	bunny dns records list "$zone" --output json >"$directory/live.json"
	_infra_mail_info "$(jq -er '.prod.domain' infra/app.json)" >"$directory/resend.json"
	for environment in dev prod; do
		TF_WORKSPACE="$environment" terraform -chdir=infra/app state pull |
			jq '[.resources[] | select(.mode == "managed" and .type == "bunnynet_dns_record") | . as $resource | .instances[] | {address: ($resource.type + "." + $resource.name + (if has("index_key") then "[" + (.index_key | tojson) + "]" else "" end)), id: (.attributes.id | tostring), zone: .attributes.zone}]' >"$directory/$environment.json"
	done
	python3 - "$directory" <<'PYADOPT'
import json, pathlib, sys
root = pathlib.Path(sys.argv[1])
snapshot = json.loads(pathlib.Path("infra/mail-cutover.json").read_text())
app = json.loads(pathlib.Path("infra/app.json").read_text())["prod"]
domain = json.loads((root / "resend.json").read_text())
if app["dns_zone_id"] != snapshot["zone"] or app["domain"] != snapshot["domain"] or app["dns"]["site"]["name"] != "":
    raise SystemExit("Webglobe adoption is only for the recorded production zone/domain.")
if domain["name"] != snapshot["domain"] or domain.get("status") == "absent":
    raise SystemExit("Run argc infra-init prod before adopting DNS.")
incoming = [record for record in domain["records"] if record["record"] == "Receiving" and record["type"] == "MX" and record["name"].rstrip(".") in ["@", snapshot["domain"]]]
if len(incoming) != 1:
    raise SystemExit("Expected exactly one production incoming MX from Resend.")
mx = incoming[0]
mx_address = "bunnynet_dns_record.mail[" + json.dumps(":".join([mx["record"], mx["type"], mx["name"]])) + "]"
live = {str(record["Id"]): record for record in json.loads((root / "live.json").read_text())}
owners = []
for environment in ["dev", "prod"]:
    owners += [{**record, "environment": environment} for record in json.loads((root / (environment + ".json")).read_text())]
retired, imports = {}, []
for identity, expected in snapshot["records"].items():
    address = mx_address if identity == snapshot["incoming_mx_id"] else "bunnynet_dns_record.mail_dmarc" if identity == snapshot["dmarc_id"] else "bunnynet_dns_record.retired_mail[" + json.dumps(identity) + "]"
    matches = [owner for owner in owners if owner["id"] == identity or (owner["environment"] == "prod" and owner["address"] == address)]
    if matches:
        identities = [(owner["environment"], owner["address"], owner["zone"], owner["id"]) for owner in matches]
        if identities != [("prod", address, snapshot["zone"], identity)]:
            raise SystemExit("Conflicting Terraform DNS owner for " + identity)
    else:
        actual = live.get(identity)
        if actual is None or any(actual.get(field) != value for field, value in expected.items()):
            raise SystemExit("Live DNS differs from the reviewed Webglobe snapshot for " + identity)
        imports.append(address + "\t" + identity)
    if identity not in [snapshot["incoming_mx_id"], snapshot["dmarc_id"]]:
        types = {0: "A", 2: "CNAME", 3: "TXT", 4: "MX", 8: "SRV"}
        retired[identity] = {"name": expected["Name"], "type": types[expected["Type"]], "value": expected["Value"], "ttl": expected["Ttl"], "priority": expected["Priority"], "port": expected["Port"], "weight": expected["Weight"]}
resource = {"for_each": "${terraform.workspace == \"prod\" ? local.retired_mail : {}}", "zone": snapshot["zone"], "accelerated": False, **{field: "${each.value." + field + "}" for field in ["name", "type", "value", "ttl", "priority", "port", "weight"]}}
(root / "retired.tf.json").write_text(json.dumps({"locals": {"retired_mail": retired}, "resource": {"bunnynet_dns_record": {"retired_mail": resource}}}))
(root / "imports.tsv").write_text("".join(entry + "\n" for entry in imports))
PYADOPT
	# Only this invocation's no-clobber file may be removed by its cleanup.
	(set -C; cat "$directory/retired.tf.json" >"$config")
	trap "$(printf 'rm -f -- %q; rm -rf -- %q' "$config" "$directory")" EXIT
	terraform -chdir=infra/app workspace select prod
	while IFS=$'\t' read -r address identity; do
		TF_WORKSPACE=prod terraform -chdir=infra/app import "$address" "$zone|$identity"
	done <"$directory/imports.tsv"
	echo 'DNS adoption complete. Run argc infra-plan prod to review the Webglobe retirement and Resend cutover.'
)

# @cmd Verify every live DNS record is Terraform-owned, except Google verification TXT records
infra-dns-audit() (
	_infra_no_arguments infra-dns-audit "$@"
	local environment=dev _infra_dir _infra_bucket _infra_region _infra_key
	_infra_prepare app || return $?
	_infra_require_secrets || return $?
	_infra_require_backend || return $?
	export -f _infra_dns_audit _infra_shared_dns_zone_id
	sops exec-env infra/secrets.enc.json 'bash -c _infra_dns_audit'
)

_infra_dns_audit() (
	set -euo pipefail
	set +x
	local directory environment zone
	directory="$(mktemp -d "${TMPDIR:-/tmp}/serakki-dns-audit.XXXXXX")"
	trap "$(printf 'rm -rf -- %q' "$directory")" EXIT
	zone="$(_infra_shared_dns_zone_id)"
	bunny dns records list "$zone" --output json >"$directory/live.json"
	for environment in dev prod; do
		TF_WORKSPACE="$environment" terraform -chdir=infra/app state pull |
			jq '[.resources[] | select(.mode == "managed" and .type == "bunnynet_dns_record") | . as $resource | .instances[] | {address: ($resource.type + "." + $resource.name + (if has("index_key") then "[" + (.index_key | tojson) + "]" else "" end)), id: (.attributes.id | tostring), zone: .attributes.zone, name: .attributes.name, type: .attributes.type, value: .attributes.value, ttl: .attributes.ttl, priority: .attributes.priority, pullzone_id: .attributes.pullzone_id}]' >"$directory/$environment.json"
	done
	python3 - "$directory" "$zone" <<'PYAUDIT'
import json, pathlib, sys
root, zone = pathlib.Path(sys.argv[1]), str(sys.argv[2])
live = {str(record["Id"]): record for record in json.loads((root / "live.json").read_text())}
types = {"A": 0, "AAAA": 1, "CNAME": 2, "TXT": 3, "MX": 4, "PullZone": 7, "SRV": 8}
owners, duplicate, missing, drift = {}, [], [], []
for environment in ["dev", "prod"]:
    for record in json.loads((root / (environment + ".json")).read_text()):
        identity = record["id"]
        owner = environment + ":" + record["address"]
        if str(record["zone"]) != zone:
            raise SystemExit("Terraform DNS state points to another zone: " + owner)
        if identity in owners:
            duplicate.append({"id": identity, "owners": [owners[identity], owner]})
        owners[identity] = owner
        if identity not in live:
            missing.append({"id": identity, "owner": owner})
        elif types[record["type"]] != live[identity]["Type"] or any(record[field] != live[identity][remote] for field, remote in [("name", "Name"), ("value", "Value"), ("ttl", "Ttl"), ("priority", "Priority")]) or (record["type"] == "PullZone" and str(record["pullzone_id"]) != str(live[identity].get("LinkName"))):
            drift.append({"id": identity, "owner": owner})
google, unmanaged = [], []
for identity, record in live.items():
    if identity in owners:
        continue
    public = {"id": identity, "name": record["Name"], "value": record["Value"]}
    if record["Type"] == 3 and record["Value"].startswith("google-site-verification="):
        google.append(public)
    else:
        unmanaged.append(public)
report = {"managed": len(owners), "google_verification": google, "unmanaged": unmanaged, "missing": missing, "drift": drift, "duplicate_ownership": duplicate}
print(json.dumps(report, indent=2))
raise SystemExit(1 if unmanaged or missing or drift or duplicate else 0)
PYAUDIT
)

_api_info() (
	set -euo pipefail
	set +x
	local metadata
	metadata="$(terraform -chdir=infra/app output -json api)" || return $?
	export SERAKKI_API_METADATA="$metadata"
	python3 - <<'PY'
import json, os, urllib.request
metadata = json.loads(os.environ["SERAKKI_API_METADATA"])
url = "https://console.neon.tech/api/v2/projects/{project_id}/branches/{branch_id}/functions/api".format(**metadata)
request = urllib.request.Request(url, headers={"Authorization": "Bearer " + os.environ["NEON_API_KEY"]})
with urllib.request.urlopen(request, timeout=30) as response:
    payload = json.load(response)
function = payload.get("function", payload)
result = {key: function.get(key) for key in ["id", "slug", "created_at"]}
for name in ["current_deployment", "active_deployment"]:
    deployment = function.get(name) or {}
    result[name] = {key: deployment.get(key) for key in ["id", "created_at", "status"]}
print(json.dumps(result, indent=2))
PY
)

# @cmd Create the private S3 zone required before Terraform backend initialization
infra-bootstrap-create() (
	_infra_no_arguments infra-bootstrap-create "$@"
	local _infra_dir _infra_bucket _infra_region _infra_key zone_id
	_infra_prepare bootstrap || return $?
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
	_infra_sops_identity || return $?
	if [[ ! -f "$SOPS_AGE_KEY_FILE" && -e .sops.yaml ]]; then
		echo 'Restore the existing Serakki age identity before initializing secrets.' >&2
		return 1
	fi
	_infra_state_config || return $?
	_infra_environment
	read -rs -p 'Bunny account API key: ' BUNNYNET_API_KEY
	printf '\n'
	: "${BUNNYNET_API_KEY:?Bunny account API key is required}"
	export BUNNYNET_API_KEY
	read -rs -p 'Neon organization API key: ' NEON_API_KEY
	printf '\n'
	: "${NEON_API_KEY:?Neon organization API key is required}"
	export NEON_API_KEY
	read -rs -p 'Resend full-access API key: ' RESEND_API_KEY
	printf '\n'
	: "${RESEND_API_KEY:?Resend full-access API key is required}"
	export RESEND_API_KEY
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
				RESEND_API_KEY: env.RESEND_API_KEY,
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
	_infra_require_secrets || return $?
	sops edit infra/secrets.enc.json
)

# @cmd Initialize the bootstrap directly against its private S3 state
infra-bootstrap-init() (
	_infra_no_arguments infra-bootstrap-init "$@"
	local _infra_dir _infra_bucket _infra_region _infra_key
	_infra_prepare bootstrap || return $?
	_infra_require_secrets || return $?
	export TF_WORKSPACE=default
	_infra_backend_config >"$_infra_dir/.backend.s3.tfbackend"
	sops exec-env infra/secrets.enc.json 'terraform -chdir=infra/bootstrap init -backend-config=.backend.s3.tfbackend'
)

# @cmd Preview the state-zone import and read the existing DNS zone
infra-bootstrap-plan() (
	_infra_no_arguments infra-bootstrap-plan "$@"
	local _infra_dir _infra_bucket _infra_region _infra_key
	_infra_prepare bootstrap || return $?
	_infra_require_secrets || return $?
	_infra_require_backend || return $?
	export TF_WORKSPACE=default
	sops exec-env infra/secrets.enc.json 'terraform -chdir=infra/bootstrap plan'
)

# @cmd Apply the bootstrap after Terraform's interactive plan review
infra-bootstrap-apply() (
	_infra_no_arguments infra-bootstrap-apply "$@"
	local _infra_dir _infra_bucket _infra_region _infra_key
	_infra_prepare bootstrap || return $?
	_infra_require_secrets || return $?
	_infra_require_backend || return $?
	export TF_WORKSPACE=default
	sops exec-env infra/secrets.enc.json 'terraform -chdir=infra/bootstrap apply'
)

# @cmd Initialize one workspace and prepare Resend domain/key settings for DNS planning
# @arg environment! Terraform workspace: dev or prod
infra-init() (
	local _infra_dir _infra_bucket _infra_region _infra_key environment
	_infra_target infra-init "$@" || return $?
	_infra_prepare app || return $?
	_infra_provider_config || return $?
	_infra_require_secrets || return $?
	_infra_backend_config >"$_infra_dir/.backend.s3.tfbackend"
	sops exec-env infra/secrets.enc.json "TF_WORKSPACE=default terraform -chdir=infra/app init -backend-config=.backend.s3.tfbackend && terraform -chdir=infra/app workspace select -or-create $environment"
	_infra_require_backend || return $?
	_infra_provider_config "$_infra_dir/.terraform/providers" || return $?
	# Resend owns DNS cardinality; register it before the first complete plan.
	printf 'Preparing Resend domain and SMTP key for %s; Terraform will show its plan.\n' "$environment"
	sops exec-env infra/secrets.enc.json "TF_WORKSPACE=$environment terraform -chdir=infra/app apply -target=resend_domain.mail -target=resend_api_key.auth"
)

# @cmd Preview storage/CDN, DNS, HTTPS and application services for one environment
# @arg environment! Terraform workspace: dev or prod
infra-plan() (
	local _infra_dir _infra_bucket _infra_region _infra_key environment plan
	_infra_target infra-plan "$@" || return $?
	_infra_prepare app || return $?
	_infra_provider_config "$_infra_dir/.terraform/providers" || return $?
	_infra_require_secrets || return $?
	_infra_require_backend || return $?
	plan="$(printf '%q' "$PWD/.out/terraform/plan-$environment.tfplan")"
	sops exec-env infra/secrets.enc.json "export STRIPE_API_KEY=\"\${STRIPE_SECRET_KEY:-}\"; unset STRIPE_SECRET_KEY STRIPE_PUBLIC_KEY; terraform -chdir=infra/app workspace select $environment && TF_WORKSPACE=$environment terraform -chdir=infra/app plan -out=$plan && TF_WORKSPACE=$environment terraform -chdir=infra/app graph -plan=$plan > $plan.dot"
)

# @cmd Adopt one existing Bunny DNS record into a configured Terraform resource
# @arg environment! Target environment: dev or prod
# @arg address! Exact bunnynet_dns_record resource address
# @arg record_id! Existing Bunny record ID
infra-dns-import() (
	local _infra_dir _infra_bucket _infra_region _infra_key environment address record_id zone arguments
	if [[ "$#" != 3 || "$2" != bunnynet_dns_record.* || ! "$3" =~ ^[1-9][0-9]*$ ]]; then
		echo 'Usage: argc infra-dns-import <dev|prod> <bunnynet_dns_record address> <record ID>' >&2
		return 2
	fi
	address="$2" record_id="$3"
	_infra_target infra-dns-import "$1" || return $?
	_infra_prepare app || return $?
	_infra_provider_config "$_infra_dir/.terraform/providers" || return $?
	_infra_require_secrets || return $?
	_infra_require_backend || return $?
	zone="$(jq -er --arg environment "$environment" '.[$environment].dns_zone_id' infra/app.json)" || return $?
	arguments="$(printf '%q %q' "$address" "$zone|$record_id")"
	sops exec-env infra/secrets.enc.json "terraform -chdir=infra/app workspace select $environment && TF_WORKSPACE=$environment terraform -chdir=infra/app import $arguments"
)

# @cmd Apply one environment after Terraform's interactive plan review
# @arg environment! Terraform workspace: dev or prod
infra-apply() (
	local _infra_dir _infra_bucket _infra_region _infra_key environment
	_infra_target infra-apply "$@" || return $?
	_infra_prepare app || return $?
	_infra_provider_config "$_infra_dir/.terraform/providers" || return $?
	_infra_require_secrets || return $?
	_infra_require_backend || return $?
	sops exec-env infra/secrets.enc.json "export STRIPE_API_KEY=\"\${STRIPE_SECRET_KEY:-}\"; unset STRIPE_SECRET_KEY STRIPE_PUBLIC_KEY; terraform -chdir=infra/app workspace select $environment && TF_WORKSPACE=$environment terraform -chdir=infra/app apply"
)

# @cmd Release an exact stale state lock after verifying that its operation has stopped
# @arg environment! Target environment: dev or prod
# @arg lock_id! UUID from Terraform's lock diagnostic
infra-unlock() (
	local _infra_dir _infra_bucket _infra_region _infra_key environment lock
	if [[ "$#" -ne 2 || ! "$2" =~ ^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$ ]]; then
		echo 'Usage: argc infra-unlock <dev|prod> <lock UUID>' >&2
		return 2
	fi
	lock="$2"
	_infra_target infra-unlock "$1" || return $?
	_infra_prepare app || return $?
	_infra_require_secrets || return $?
	_infra_require_backend || return $?
	sops exec-env infra/secrets.enc.json "TF_WORKSPACE=$environment terraform -chdir=infra/app force-unlock $lock"
)

# @cmd Format the Bunny Terraform configuration
infra-format() {
	_infra_no_arguments infra-format "$@"
	terraform fmt -recursive infra
}

# @cmd Download and verify the pinned host provider release binaries
infra-provider-install() (
	_infra_no_arguments infra-provider-install "$@"
	_infra_environment
	unset BUNNYNET_API_KEY NEON_API_KEY RESEND_API_KEY
	local config source version repository release platform expected binary asset download cache cache_stage
	platform="$(_infra_provider_platform)" || return $?
	trap 'if [[ -n "${download:-}" ]]; then rm -f -- "$download"; fi; if [[ -n "${cache_stage:-}" ]]; then rm -rf -- "$cache_stage"; fi' EXIT
	for config in infra/provider.json infra/script-provider.json infra/resend-provider.json; do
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
		curl --fail --location --silent --show-error --proto '=https' --proto-redir '=https' \
			--output "$download" "$repository/releases/download/$release/${asset}_$platform" || return $?
		chmod 755 "$download"
		_infra_provider_verify "$download" "$expected" "$source" "$platform" || return $?
		# Publish verified bytes on the same filesystem; failed downloads preserve the installed artifact.
		mv -f -- "$download" "$binary"
	done
	_infra_provider_config || return $?
	# Existing Terraform cache links otherwise retain the former sibling build dependency.
	for config in infra/provider.json infra/script-provider.json infra/resend-provider.json; do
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

# @cmd Refresh registry checksums and preserve custom provider locks using the installed host binaries
infra-lock() (
	_infra_no_arguments infra-lock "$@"
	local directory root platform source
	_infra_environment
	unset BUNNYNET_API_KEY NEON_API_KEY RESEND_API_KEY
	_infra_provider_config || return $?
	platform="$(_infra_provider_platform)" || return $?
	directory="$(mktemp -d "${TMPDIR:-/tmp}/serakki-infra-lock.XXXXXX")"
	trap "$(printf 'rm -rf -- %q' "$directory")" EXIT
	mkdir -p "$directory/infra/bootstrap" "$directory/infra/app"
	cp infra/backend.json infra/app.json "$directory/infra/"
	for root in bootstrap app; do
		cp "infra/$root/"*.tf "infra/$root/.terraform.lock.hcl" "$directory/infra/$root/"
		terraform -chdir="$directory/infra/$root" init -backend=false -input=false
	done
	for root in bootstrap app; do
		terraform -chdir="$directory/infra/$root" providers lock -platform=darwin_arm64 -platform=linux_amd64 -platform=linux_arm64 -platform=windows_amd64 BunnyWay/bunnynet
	done
	for source in marek-hanzal/neon marek-hanzal/script marek-hanzal/resend; do
		terraform -chdir="$directory/infra/app" providers lock -fs-mirror="$_infra_provider_mirror" \
			-platform="$platform" "$source"
	done
	terraform -chdir="$directory/infra/app" providers lock \
		-platform=darwin_amd64 -platform=darwin_arm64 -platform=linux_amd64 -platform=linux_arm64 \
		-platform=windows_amd64 hashicorp/random
	terraform -chdir="$directory/infra/app" providers lock \
		-platform=darwin_amd64 -platform=darwin_arm64 -platform=linux_amd64 -platform=linux_arm64 \
		-platform=windows_amd64 -platform=windows_arm64 stripe/stripe
	for root in bootstrap app; do
		cp "$directory/infra/$root/.terraform.lock.hcl" "infra/$root/"
	done
)

# @cmd Validate Terraform in an isolated directory without cloud credentials or remote state
infra-check() (
	_infra_no_arguments infra-check "$@"
	local directory root environment mock_pid attempt
	_infra_environment
	unset BUNNYNET_API_KEY NEON_API_KEY RESEND_API_KEY
	_infra_provider_config || return $?
	bash -n "$0"
	terraform fmt -check -recursive infra
	directory="$(mktemp -d "${TMPDIR:-/tmp}/serakki-infra-check.XXXXXX")"
	trap "$(printf 'rm -rf -- %q' "$directory")" EXIT
	mkdir -p "$directory/infra/bootstrap" "$directory/infra/app"
	cp infra/backend.json infra/app.json "$directory/infra/"
	for root in bootstrap app; do
		cp "infra/$root/"*.tf "infra/$root/.terraform.lock.hcl" "$directory/infra/$root/"
		terraform -chdir="$directory/infra/$root" init -backend=false -input=false -lockfile=readonly
		TF_WORKSPACE=$(if [[ "$root" == app ]]; then printf dev; else printf default; fi) terraform -chdir="$directory/infra/$root" validate
	done
	export TF_VAR_api_archive="$directory/api.zip"
	mkdir -p "$directory/migration"
	printf 'throw new Error("infra-check must never execute JavaScript");\n' >"$directory/migration/migrate.mjs"
	python3 - "$TF_VAR_api_archive" <<'PY'
import sys, zipfile
with zipfile.ZipFile(sys.argv[1], "w") as archive:
    archive.writestr("index.mjs", "export default {fetch: () => new Response('hello')};")
PY
	mkdir -p "$directory/infra/app/tests"
	node test/infra/mockResend.mjs "$directory/resend-url" &
	mock_pid=$!
	trap "$(printf 'kill %q 2>/dev/null || true; wait %q 2>/dev/null || true; rm -rf -- %q' "$mock_pid" "$mock_pid" "$directory")" EXIT
	for attempt in {1..100}; do
		if [[ -s "$directory/resend-url" ]]; then break; fi
		kill -0 "$mock_pid" 2>/dev/null || return 1
		sleep 0.05
	done
	if [[ ! -s "$directory/resend-url" ]]; then echo 'Resend test fixture did not start.' >&2; return 1; fi
	export RESEND_BASE_URL="$(cat "$directory/resend-url")"
	cp test/infra/*.tftest.hcl "$directory/infra/app/tests/"
	for environment in dev prod; do
		TF_WORKSPACE="$environment" terraform -chdir="$directory/infra/app" test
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
		export TF_VAR_api_archive="$PWD/.out/web/$environment/api.zip"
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
	for config in infra/provider.json infra/script-provider.json infra/resend-provider.json; do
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
    include = ["registry.terraform.io/marek-hanzal/neon", "registry.terraform.io/marek-hanzal/script", "registry.terraform.io/marek-hanzal/resend"]
  }
  direct {
    exclude = ["registry.terraform.io/marek-hanzal/neon", "registry.terraform.io/marek-hanzal/script", "registry.terraform.io/marek-hanzal/resend"]
  }
}
EOF
}

_infra_state_config() {
	local config
	config="$(jq -er '
		select(.bucket | type == "string" and test("^[a-z0-9-]+$")) |
		select(.region | type == "string" and test("^[a-z]+$")) |
		[.bucket, .region] | @tsv
	' infra/backend.json)" || return $?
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
	_infra_sops_identity || return $?
	unset BUNNYNET_API_KEY NEON_API_KEY RESEND_API_KEY TF_VAR_state_zone_id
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
	unset TF_DATA_DIR TF_WORKSPACE TF_CLI_CONFIG_FILE TF_VAR_api_archive RESEND_BASE_URL SERAKKI_AUTH_SECRET
	unset STRIPE_SECRET_KEY STRIPE_PUBLIC_KEY STRIPE_API_KEY STRIPE_ACCOUNT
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
