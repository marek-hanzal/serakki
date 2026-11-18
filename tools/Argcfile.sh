#!/usr/bin/env bash
set -euo pipefail

# @describe Serakki repository maintenance tools
tools_dir=$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd -P)
repo_dir=$(dirname -- "$tools_dir")
source "$repo_dir/engine/build-environment.sh"
export PATH="$tools_dir/node_modules/.bin:$PATH"

engine() { argc --argc-run "$repo_dir/engine/Argcfile.sh" "$@"; }
napi() { argc --argc-run "$repo_dir/napi/Argcfile.sh" "$@"; }

# @cmd Install the pinned repository tooling dependencies
install() { npm ci; }

# @cmd Run a source repository utility
# @arg arguments~ Arguments passed to serakki-utils
utils() {
	if [[ "${1:-}" == -- ]]; then shift; fi
	tsx --tsconfig "$tools_dir/tsconfig.json" "$tools_dir/src/serakki-utils/serakki-utils.ts" "$@"
}

# @cmd Regenerate the typed route trees for Game and Web
routes() { utils repository routes --repository "$tools_dir/.."; }

# @cmd Start Serakki Press, list scenes or play one
# @arg arguments~ start | list | play <scene> [--port <PORT>]
press() (
	if [[ "${1:-}" == -- ]]; then shift; fi
	if [[ "${1:-}" == start ]]; then
		if [[ $# != 1 ]]; then echo 'Usage: argc tools press start' >&2; return 2; fi
		argc --argc-run "$repo_dir/game/Argcfile.sh" dev --control --project "$repo_dir/project/serakki-press"
		return $?
	fi
	cd -- "${ARGC_PWD:-$repo_dir}" || return $?
	tsx --tsconfig "$tools_dir/tsconfig.json" "$tools_dir/press/press.ts" "$@"
)

# @cmd Typecheck repository tooling
typecheck() { tsc -p "$tools_dir/tsconfig.json" --noEmit --noUnusedLocals --noUnusedParameters; }

# @cmd Measure the native C++ addon on the frozen benchmark matrix
# @flag --prepare-only Freeze inputs and the native addon without running timings
# @arg cases~ Optional named scenarios; the full matrix replaces benchmark/engine.md
engine-benchmark() (
	napi build --target macos || return $?
	typecheck || return $?
	local -a args=()
	if [[ -n "${argc_prepare_only:-}" ]]; then args+=(--prepare-only); fi
	if [[ -n "${argc_cases+x}" ]]; then args+=("${argc_cases[@]}"); fi
	if [[ ${#args[@]} -gt 0 ]]; then
		tsx benchmark-runner.ts "${args[@]}"
	else
		tsx benchmark-runner.ts
	fi
)

# @cmd Freeze Ultra input and an existing C++ image with its verified native symbols
# @option --scenario[ultra-64|ultra-64-conditions] Stress scenario (default ultra-64)
# @arg addon Path to a prebuilt native addon (default current C++ build)
engine-profile-prepare() (
	local addon="$repo_dir/.out/engine/native/serakki-engine.node"
	if [[ -n "${argc_addon:-}" ]]; then addon=$(engine_input_path "$argc_addon") || return $?; fi
	local manifest="$addon.debug.json"
	engine debug-check "$manifest" || return $?
	typecheck || return $?
	SERAKKI_BENCHMARK_ENGINE_ADDON="$addon" tsx benchmark-runner.ts --profile "${argc_scenario:-ultra-64}"
)

# @cmd Run finite C++ Ultra timing, liveness witness, operation clocks or native CPU sampling
# @option --mode[timing|witness|aggregate|time|counters] Observation mode (default timing)
# @option --steps <NUMBER> Measured steps after 20 warmup steps (default 100)
# @arg run! <PATH> Directory produced by engine-profile-prepare
engine-profile() (
	cd -- "$repo_dir"
	local run_dir profile_mode="${argc_mode:-timing}" steps="${argc_steps:-100}"
	run_dir=$(cd "$(engine_input_path "$argc_run")" && pwd) || return $?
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
	engine debug-check "$addon.debug.json" || return $?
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
	engine debug-check "$addon.debug.json" || return $?
	shasum -a 256 "${artifacts[@]}" >"$output/after.sha256" || return $?
	cmp "$output/before.sha256" "$output/after.sha256"
)

dead_code_report() (
	cd -- "$repo_dir"
	local scope="${1:-}" report=.out/dead-code/report.md result
	local -a arguments=(repository dead-code --repository "$repo_dir")
	if [[ -n "$scope" ]]; then
		arguments+=(--scope "$scope")
		report=.out/dead-code/scoped.md
	fi
	if utils "${arguments[@]}"; then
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
)

# @cmd Report unused and test-only TypeScript application code for review
# @arg scope <PATH> Optional repository-relative file or directory
dead-code() {
	dead_code_report "${argc_scope:-}"
}

# @cmd Run a repository tool with the configured TypeScript runtime
# @arg entrypoint! Tool entrypoint
# @arg arguments~ Arguments passed to the tool
tool() {
	local entrypoint
	entrypoint=$(engine_input_path "$1") || return $?
	shift
	tsx --tsconfig "$tools_dir/tsconfig.json" "$entrypoint" "$@"
}

format_check() (
	cd -- "$repo_dir" || return $?
	biome format .
	terraform fmt -check -recursive infra
)

lint_check() (
	cd -- "$repo_dir" || return $?
	biome lint . --max-diagnostics="${argc_max_diagnostics:-20}"
)

# @cmd Validate the complete active dependency graph
dc() (
	cd -- "$repo_dir" || return $?
	depcruise \
		game/src game/main game/preload game/utility game/contract game/builder game/test \
		game/*.config.ts web/src web/test web/*.config.ts web/deploy.mjs \
		tools/src tools/press tools/*.ts shared \
		--output-type err-long
)

# @cmd Format the repository, optionally filtered by paths
# @arg filters~ File or directory filters
# @flag --check Check formatting without writing
format() {
	if [[ "${argc_check:-0}" == 1 ]]; then format_check; return; fi
	if [[ -n "${argc_filters+x}" ]]; then
		cd -- "${ARGC_PWD:-$repo_dir}" || return $?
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
	cd -- "$repo_dir" || return $?
	biome format --write .
	terraform fmt -recursive infra
}

# @cmd Report custom Biome lint warnings, optionally filtered by paths
# @option --max-diagnostics Maximum diagnostics to display
# @arg filters~ File or directory filters
lint() {
	if [[ -n "${argc_filters+x}" ]]; then
		cd -- "${ARGC_PWD:-$repo_dir}" || return $?
		biome lint --max-diagnostics="${argc_max_diagnostics:-20}" "${argc_filters[@]}"
		return
	fi
	lint_check
}

# @cmd Check duplicate code across source, Electron and shared build contracts
jscpd() {
	cd -- "$repo_dir" || return $?
	command jscpd --config jscpd.json
}

eval "$(argc --argc-eval "$tools_dir/Argcfile.sh" "$@")"; exit "$?"
