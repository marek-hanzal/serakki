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
