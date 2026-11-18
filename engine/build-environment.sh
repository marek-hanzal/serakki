# Toolchain and caller paths shared by the C++ builds.

engine_dir=$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd -P)

engine_mise() {
	mise -C "$engine_dir" "$@"
}

# Git Bash can restore the system Node ahead of mise's PATH on Windows.
engine_node() {
	case "$OSTYPE" in
		msys* | cygwin*)
			local directory
			directory=$(engine_mise where node) || return $?
			directory=$(cygpath -u "$directory") || return $?
			"$directory/node.exe" "$@"
			;;
		*) node "$@" ;;
	esac
}

engine_input_path() {
	case "$1" in
		/* | [A-Za-z]:[/\\]*) printf '%s\n' "$1" ;;
		*) printf '%s/%s\n' "${ARGC_PWD:-$PWD}" "$1" ;;
	esac
}

engine_xmake_configure() {
	local project xmake platform="$2" variant="$3" output="$4" llvm sdk headers
	project=$(cd -- "$1" && pwd -P)
	xmake=$(engine_mise which xmake)
	llvm=$(engine_mise where github:llvm/llvm-project)
	if [[ "$platform" == windows ]]; then
		sdk="$engine_dir/../.out/engine/dependencies/windows-x64"
		headers="$sdk/electron/include/node"
	else
		sdk=$(xcrun --sdk macosx --show-sdk-path)
		headers="$(engine_mise where node)/include/node"
	fi
	export XMAKE_CONFIGDIR="$project/.out/xmake/$platform-$variant"
	(cd -- "$project" && "$xmake" config -y -p "$platform" -a "$(if [[ "$platform" == windows ]]; then echo x64; else echo arm64; fi)" -m "$variant" \
		-o "$XMAKE_CONFIGDIR/build" --toolchain=serakki --llvm="$llvm" --native_sdk="$sdk" --headers="$headers" --artifacts="$output" --lto="${SERAKKI_ENGINE_LTO:-thin}")
}

engine_xmake_build() (
	local project="$1" xmake
	shift
	xmake=$(engine_mise which xmake)
	cd -- "$project"
	"$xmake" build -y "$@"
)
