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

source "$(dirname -- "${BASH_SOURCE[0]}")/engine/build-environment.sh"

# @cmd Build, test and maintain the standalone C++ engine
# @arg arguments~ Engine command and flags
engine() { argc --argc-run "$engine_dir/Argcfile.sh" "$@"; }

# @cmd Prepare, build and inspect the Node-API addon
# @arg arguments~ Node-API command and flags
napi() { argc --argc-run "$engine_dir/../napi/Argcfile.sh" "$@"; }

# @cmd Prepare and build the WebAssembly reactor
# @arg arguments~ WASM command and flags
wasm() { argc --argc-run "$engine_dir/../wasm/Argcfile.sh" "$@"; }

# @cmd Build and maintain desktop Game and Studio
# @arg arguments~ Game command and flags
game() { argc --argc-run "$engine_dir/../game/Argcfile.sh" "$@"; }

# @cmd Build, develop and maintain the public site
# @arg arguments~ Web command and flags
web() { argc --argc-run "$engine_dir/../web/Argcfile.sh" "$@"; }

# @cmd Run repository development tools
# @arg arguments~ Tool command and flags
tools() { argc --argc-run "$engine_dir/../tools/Argcfile.sh" "$@"; }

# @cmd Install each JavaScript module and host infrastructure tools
install() {
	game install
	web install
	tools install
	infra-provider-install
}

# @cmd Typecheck the desktop, website and repository tooling
typecheck() {
	game typecheck
	web typecheck
	tools typecheck
}

# @cmd Run product and website test suites
# @arg arguments~ Optional Game test selection
test() {
	if [[ "$#" -gt 0 ]]; then game test "$@"; else game test && web test; fi
}

# @cmd Run the complete local repository gate
# @flag --skip-game Skip bundled game preparation
# @flag --skip-tests Run source and build checks without the test suites
# @flag --silent Suppress bundled game warning diagnostics
# @option --mode <MODE> Application mode: game or mini (defaults to game)
# @option --project* <PATH> Portable projects: default first, then additional games
check() {
	local -a arguments=(check)
	if [[ "${argc_skip_game:-0}" == 1 ]]; then arguments+=(--skip-game); fi
	if [[ "${argc_silent:-0}" == 1 ]]; then arguments+=(--silent); fi
	if [[ -n "${argc_mode:-}" ]]; then arguments+=(--mode "$argc_mode"); fi
	if [[ -n "${argc_project+x}" ]]; then
		local project
		for project in "${argc_project[@]}"; do arguments+=(--project "$project"); done
	fi
	if ! tools dead-code; then echo 'Continuing without the dead code report.' >&2; fi
	module_source_command format --check
	terraform fmt -check -recursive infra
	module_source_command lint
	typecheck
	web build
	game "${arguments[@]}"
	dc
	tools jscpd
	if [[ "${argc_skip_tests:-0}" != 1 ]]; then test; fi
}

module_source_command() {
	local command="$1" root="${engine_dir%/engine}" filter path
	shift
	if [[ -z "${argc_filters+x}" ]]; then
		game "$command" "$@" . "$root/shared" && web "$command" "$@" && tools "$command" "$@"
		return $?
	fi
	local -a game_paths=() web_paths=() tools_paths=()
	for filter in "${argc_filters[@]}"; do
		path=$(engine_input_path "$filter") || return $?
		if [[ -e "$path" ]]; then path=$(realpath "$path") || return $?; fi
		case "$path" in
			"$root") game_paths+=(. "$root/shared"); web_paths+=(.); tools_paths+=(.) ;;
			"$root/game" | "$root/game/"* | "$root/shared" | "$root/shared/"*) game_paths+=("$path") ;;
			"$root/web" | "$root/web/"*) web_paths+=("$path") ;;
			"$root/tools" | "$root/tools/"* | "$root/infra/"*.json) tools_paths+=("$path") ;;
			"$root/infra" | "$root/infra/"*)
				if [[ "$command" == format && ( -d "$path" || "$path" == *.tf || "$path" == *.tfvars || "$path" == *.tftest.hcl ) ]]; then
					continue
				fi
				echo "Path is outside the $command checks: $filter" >&2
				return 2
				;;
			*) echo "Path is outside the source checks: $filter" >&2; return 2 ;;
		esac
	done
	if [[ -n "${game_paths[0]:-}" ]]; then game "$command" "$@" "${game_paths[@]}" || return $?; fi
	if [[ -n "${web_paths[0]:-}" ]]; then web "$command" "$@" "${web_paths[@]}" || return $?; fi
	if [[ -n "${tools_paths[0]:-}" ]]; then tools "$command" "$@" "${tools_paths[@]}" || return $?; fi
}

# @cmd Format module sources and Terraform, optionally filtered by paths
# @flag --check Check formatting without writing
# @arg filters~ File or directory filters
format() {
	local -a flags=() targets=()
	local root="${engine_dir%/engine}" filter path
	if [[ "${argc_check:-0}" == 1 ]]; then flags+=(--check); fi
	module_source_command format "${flags[@]+"${flags[@]}"}" || return $?
	if [[ -z "${argc_filters+x}" ]]; then targets=(infra); fi
	for filter in "${argc_filters[@]+"${argc_filters[@]}"}"; do
		path=$(engine_input_path "$filter") || return $?
		if [[ -e "$path" ]]; then path=$(realpath "$path") || return $?; fi
		case "$path" in
			"$root") targets+=("$root/infra") ;;
			"$root/infra" | "$root/infra/"*)
				if [[ -d "$path" || "$path" == *.tf || "$path" == *.tfvars || "$path" == *.tftest.hcl ]]; then
					targets+=("$path")
				fi
				;;
		esac
	done
	for path in "${targets[@]+"${targets[@]}"}"; do
		if [[ "${argc_check:-0}" == 1 ]]; then terraform fmt -check -recursive "$path" || return $?
		else terraform fmt -recursive "$path" || return $?; fi
	done
}

# @cmd Report module lint diagnostics, optionally filtered by paths
# @option --max-diagnostics Maximum diagnostics per module
# @arg filters~ File or directory filters
lint() { module_source_command lint --max-diagnostics "${argc_max_diagnostics:-20}"; }

# @cmd Generate the clangd compilation database for the prepared host toolchains
compile-commands() (
	local host output="$PWD/.out/engine/clangd" stage
	host=$(engine_node -p 'process.platform + "_" + process.arch') || return $?
	mkdir -p "$output" || return $?
	stage=$(mktemp -d "$output/.stage-XXXXXX") || return $?
	trap 'rm -f "$stage/core.json" "$stage/native.json" "$stage/wasm.json" "$stage/compile_commands.json"; rmdir "$stage"' EXIT
	case "$host" in
		darwin_arm64)
			engine compile-commands > "$stage/core.json" || return $?
			napi compile-commands > "$stage/native.json" || return $?
			;;
		win32_x64)
			printf '[]\n' > "$stage/core.json"
			napi compile-commands > "$stage/native.json" || return $?
			;;
		linux_x64) printf '[]\n' > "$stage/core.json"; printf '[]\n' > "$stage/native.json" ;;
		*) echo "Unsupported clangd build host: $host" >&2; return 2 ;;
	esac
	wasm compile-commands > "$stage/wasm.json" || return $?
	engine_node --input-type=module - "$stage" "$output" <<'JS'
import { readFile, rename, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
const [stage, output] = process.argv.slice(2);
const rows = new Map();
for (const name of ["core", "native", "wasm"]) {
  for (const entry of JSON.parse(await readFile(resolve(stage, `${name}.json`), "utf8"))) {
    if (!rows.has(entry.file)) rows.set(entry.file, entry);
  }
}
const result = [...rows.values()].sort((a, b) => a.file.localeCompare(b.file));
const file = resolve(stage, "compile_commands.json");
const destination = resolve(output, "compile_commands.json");
await writeFile(file, JSON.stringify(result, null, 2) + "\n");
await rename(file, destination);
console.log(`Wrote ${result.length} compile commands to ${destination}`);
JS
)

# @cmd Validate the complete active dependency graph
dc() { game dc && web dc && tools dc; }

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
