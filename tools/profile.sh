tools_dir=$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd -P)
repo_dir=$(dirname -- "$tools_dir")
input_path() { case "$1" in /* | [A-Za-z]:*) printf '%s\n' "$1" ;; *) printf '%s/%s\n' "${MISE_ORIGINAL_CWD:-$PWD}" "$1" ;; esac; }
engine() { mise -C "$repo_dir/engine" run "$@"; }

engine-profile() (
	cd -- "$repo_dir"
	local run_dir profile_mode="${usage_mode:-timing}" steps="${usage_steps:-100}"
	run_dir=$(cd "$(input_path "$usage_run")" && pwd) || return $?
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
	local -a artifacts=("$input" "$runner" "$runner.map" "$addon" "$addon.debug.json" "$run_dir/prepared.json" "$PWD/tools/profile.sh" "$(command -v node)")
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
