#!/usr/bin/env bash
set -euo pipefail

# @describe Serakki public website
web_dir=$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd -P)
export PATH="$web_dir/node_modules/.bin:$PATH"

input_path() {
	case "$1" in
		/* | [A-Za-z]:[/\\]*) printf '%s\n' "$1" ;;
		*) printf '%s/%s\n' "${ARGC_PWD:-$PWD}" "$1" ;;
	esac
}

# @cmd Install the pinned public website dependencies
install() {
	mkdir -p .out/patches
	cp -R -- "$web_dir/../game/patches/@tanstack" .out/patches/
	npm ci
}

prepare_web() {
	argc --argc-run "$web_dir/../wasm/Argcfile.sh" build >&2 || return $?
	local project="$web_dir/../project/serakki-web"
	if [[ -n "${argc_project:-}" ]]; then project=$(input_path "$argc_project") || return $?; fi
	tsx src/site-build/main.ts "$project"
}

# @cmd Build the public site and its browser previews
# @option --project <PATH> Authored website demo project
build() {
	export SERAKKI_APP_ORIGIN="${SERAKKI_APP_ORIGIN:-http://127.0.0.1:4173}"
	rm -rf "$web_dir/../.out/web-build" || return $?
	prepare_web || return $?
	tsx src/application-build/script/build.ts
}

# @cmd Serve the public site with HMR
# @option --project <PATH> Authored website demo project
dev() {
	export SERAKKI_APP_ORIGIN=http://127.0.0.1:4173
	prepare_web || return $?
	exec vite --host 127.0.0.1 --port 4173 --strictPort
}

# @cmd Serve the prepared static website
preview() {
	local output="$web_dir/../.out/web-build/client"
	[[ -s "$output/index.html" ]] || { echo 'Run argc web build before preview.' >&2; return 1; }
	exec python3 -m http.server 4173 --bind 127.0.0.1 --directory "$output"
}

# @cmd Typecheck the website and the Game code it imports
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
	if [[ "$#" == 0 ]]; then set -- src test *.config.ts deploy.mjs; fi
	./node_modules/.bin/depcruise --config .dependency-cruiser.cjs --output-type err-long "$@"
}

# @cmd Run the website tests, including the WASM binding
# @arg filters~ Vitest file or directory filters
test() {
	argc --argc-run "$web_dir/../wasm/Argcfile.sh" build || return $?
	if [[ "$#" == 0 ]]; then vitest run --no-color; return $?; fi
	local filter path
	local -a filters=()
	for filter in "$@"; do
		path=$(input_path "$filter") || return $?
		if [[ -e "$path" ]]; then filter="$path"; fi
		filters+=("$filter")
	done
	vitest run --no-color "${filters[@]}"
}

eval "$(argc --argc-eval "$web_dir/Argcfile.sh" "$@")"; exit "$?"
