# macOS core build and toolchain shared by the Node-API linker.

run_engine() {
	engine_mise exec -- "$@"
}

engine_boost_directory() {
	printf '%s/.out/dependencies/boost-1.92.0\n' "$engine_dir"
}

engine_macos_setup() (
	[[ "$(uname -s)" == Darwin && "$(uname -m)" == arm64 ]] || {
		echo 'The C++ dependencies target macOS arm64.' >&2; return 2;
	}
	engine_mise trust "$engine_dir/mise.toml" || return $?
	MISE_NO_HOOKS=1 engine_mise install node github:llvm/llvm-project || return $?
	local sdk llvm node_root
	sdk=$(xcrun --sdk macosx --show-sdk-path) || return $?
	llvm=$(engine_mise where github:llvm/llvm-project) || return $?
	node_root=$(engine_mise where node) || return $?
	"$node_root/bin/node" --input-type=module - "$sdk" "$llvm" "${1:-}" <<'JS'
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { createReadStream } from "node:fs";
import { access, copyFile, lstat, mkdir, mkdtemp, readFile, rename, rm, writeFile } from "node:fs/promises";
import { dirname, isAbsolute, relative, resolve, sep } from "node:path";

const [sdk, llvm, localArchive] = process.argv.slice(2);
const root = process.cwd();
const pin = JSON.parse(await readFile("dependencies.json", "utf8")).boost;
const dependencies = resolve(root, ".out/dependencies");
const destination = resolve(dependencies, `boost-${pin.version}`);
const compiler = resolve(llvm, "bin/clang++");
for (const name of ["CPATH", "C_INCLUDE_PATH", "CPLUS_INCLUDE_PATH", "CCC_OVERRIDE_OPTIONS"])
  assert(!process.env[name], `Unset ${name}: engine does not admit ambient include/flag overrides`);
const hash = async path => {
  const digest = createHash("sha256");
  for await (const chunk of createReadStream(path)) digest.update(chunk);
  return digest.digest("hex");
};
await mkdir(dependencies, { recursive: true });
const lock = resolve(dependencies, ".setup-lock");
await mkdir(lock).catch(() => { throw new Error("Another engine dependency setup owns .setup-lock"); });
let stage;
try {
  stage = await mkdtemp(resolve(dependencies, ".boost-prepare-"));
  const archive = localArchive ? resolve(root, localArchive) : resolve(dependencies, `${pin.archiveRoot}.tar.bz2`);
  if (!localArchive) {
    let cached = true;
    try { await access(archive); } catch (cause) { if (cause.code !== "ENOENT") throw cause; cached = false; }
    if (!cached) {
      const download = resolve(stage, "archive.tar.bz2");
      execFileSync("curl", ["--fail", "--location", "--proto", "=https", "--proto-redir", "=https",
        "--tlsv1.2", "--retry", "2", "--output", download, pin.archiveUrl], { stdio: "inherit" });
      assert.equal(await hash(download), pin.archiveSha256, "Official Boost archive checksum mismatch");
      await rename(download, archive);
    }
  }
  assert.equal(await hash(archive), pin.archiveSha256, "Boost archive checksum mismatch; archive was not extracted");
  execFileSync("tar", ["-xjf", archive, "-C", stage, `${pin.archiveRoot}/boost`, `${pin.archiveRoot}/${pin.license}`],
    { stdio: "inherit" });
  assert.equal(await hash(archive), pin.archiveSha256, "Boost archive changed during extraction");
  const extracted = resolve(stage, pin.archiveRoot);
  const headers = new Set();
  const inputs = new Set([compiler, resolve(sdk, "SDKSettings.json")]);
  const common = ["-std=c++23", "-arch", "arm64", "-mmacosx-version-min=14.0", "-g", "-fPIC", "-fno-omit-frame-pointer", "-ffp-contract=off", "-isysroot", sdk,
    "-nostdinc++", "-isystem", resolve(sdk, "usr/include/c++/v1"), "-isystem", extracted];
  const profiles = [["-O3", "-DNDEBUG"], ["-O1", "-fsanitize=address,undefined", "-fno-sanitize-recover=all"]];
  const source = pin.headers.map(header => `#include <${header}>`).join("\n") + "\n";
  for (const profile of profiles) {
    const output = execFileSync(compiler, [...common, ...profile, "-M", "-MT", "boost", "-x", "c++", "-"],
      { input: source, encoding: "utf8", maxBuffer: 4 * 1024 * 1024 });
    const flat = output.replace(/\\\r?\n/g, "");
    const tokens = flat.slice(flat.indexOf(":") + 1).match(/(?:\\.|[^\s])+/g) ?? [];
    for (const token of tokens) {
      const path = token.replace(/\\(.)/gs, "$1").replace(/\$\$/g, "$");
      if (path === "-" || path === "<stdin>") continue;
      assert(isAbsolute(path), `Unexpected relative compiler dependency: ${path}`);
      if (path.startsWith(`${extracted}${sep}`)) headers.add(relative(extracted, path));
      else {
        assert(!path.includes(`${sep}boost${sep}`), `Unbound Boost dependency: ${path}`);
        inputs.add(path);
      }
    }
  }
  for (const header of pin.headers) assert(headers.has(header), `Compiler omitted declared Boost header: ${header}`);
  const prepared = resolve(stage, "prepared");
  const files = [];
  for (const path of [...headers].sort()) {
    assert(path.startsWith("boost/"), `Unexpected Boost header path: ${path}`);
    const sourcePath = resolve(extracted, path);
    assert((await lstat(sourcePath)).isFile(), `Boost header is not an ordinary file: ${path}`);
    const target = resolve(prepared, "include", path);
    await mkdir(dirname(target), { recursive: true });
    await copyFile(sourcePath, target);
    files.push({ path: `include/${path}`, sha256: await hash(target) });
  }
  await copyFile(resolve(extracted, pin.license), resolve(prepared, pin.license));
  files.push({ path: pin.license, sha256: await hash(resolve(prepared, pin.license)) });
  const externalInputs = [];
  for (const path of [...inputs].sort()) externalInputs.push({ path, sha256: await hash(path) });
  await writeFile(resolve(prepared, "prepared.json"), JSON.stringify({
    schema: 1, pin, platform: process.platform, architecture: process.arch, compiler, sdk,
    deploymentTarget: "14.0",
    profiles, files, externalInputs
  }, null, 2) + "\n");
  // Preparation is a deliberate separate operation, never an implicit build-time fetch.
  await rm(destination, { recursive: true, force: true });
  await rename(prepared, destination);
  process.stdout.write(`Prepared ${headers.size} Boost headers and ${pin.license}: ${destination}/include\n`);
} finally {
  if (stage) await rm(stage, { recursive: true, force: true });
  await rm(lock, { recursive: true, force: true });
}
JS
)

engine_build_fingerprint() {
	local manifest="$1" sdk="$2" llvm="$3" node_root="$4" resource="$5" linker="$6" variant="$7"
	shift 7
	"$node_root/bin/node" --input-type=module - "$manifest" "$sdk" "$llvm" "$resource" "$linker" "$variant" "$engine_dir" "$@" <<'JS'
import { createHash } from "node:crypto";
import { createReadStream } from "node:fs";
import { readFile, readdir, stat, writeFile } from "node:fs/promises";
import { relative, resolve } from "node:path";

const [manifest, sdk, llvm, resource, linker, variant, engine, ...extraInputs] = process.argv.slice(2);
const root = process.cwd();
const files = new Set();
const expected = new Map();
const collect = async (directory, accept = () => true) => {
  for (const entry of await readdir(directory, { withFileTypes: true })) {
    const path = resolve(directory, entry.name);
    if (entry.isDirectory()) await collect(path, accept);
    else if (entry.isFile() && accept(path)) files.add(path);
  }
};
for (const name of ["CPATH", "C_INCLUDE_PATH", "CPLUS_INCLUDE_PATH", "CCC_OVERRIDE_OPTIONS"])
  if (process.env[name]) throw new Error(`Unset ${name}: engine does not admit ambient include/flag overrides`);
const pinPath = resolve(engine, "dependencies.json");
const pin = JSON.parse(await readFile(pinPath, "utf8")).boost;
const boost = resolve(engine, `.out/dependencies/boost-${pin.version}`);
let prepared;
try { prepared = JSON.parse(await readFile(resolve(boost, "prepared.json"), "utf8")); }
catch (cause) { throw new Error("Run argc engine setup to prepare the pinned Boost headers", { cause }); }
if (prepared.schema !== 1 || JSON.stringify(prepared.pin) !== JSON.stringify(pin) || prepared.compiler !== resolve(llvm, "bin/clang++") ||
    prepared.sdk !== sdk || prepared.platform !== process.platform || prepared.architecture !== process.arch ||
    prepared.deploymentTarget !== "14.0")
  throw new Error("Boost preparation differs from this pin/toolchain/target; run argc engine setup");
const installed = new Set([resolve(boost, "prepared.json")]);
for (const input of prepared.files) {
  const path = resolve(boost, input.path);
  if (!path.startsWith(`${boost}/`)) throw new Error(`Invalid prepared Boost path: ${input.path}`);
  installed.add(path);
  expected.set(path, input.sha256);
}
const collectBoost = async directory => {
  for (const entry of await readdir(directory, { withFileTypes: true })) {
    const path = resolve(directory, entry.name);
    if (entry.isDirectory()) await collectBoost(path);
    else if (entry.isFile() && installed.delete(path)) files.add(path);
    else throw new Error(`Unbound Boost file or link: ${path}; run argc engine setup`);
  }
};
await collectBoost(boost);
if (installed.size) throw new Error("Prepared Boost headers are missing; run argc engine setup");
for (const input of prepared.externalInputs) {
  files.add(input.path);
  expected.set(input.path, input.sha256);
}
files.add(pinPath);
for (const directory of ["src", "test"])
  await collect(resolve(engine, directory), path => /\.(?:cpp|hpp|json)$/.test(path));
for (const input of extraInputs) {
  const path = resolve(root, input);
  if ((await stat(path)).isDirectory()) await collect(path);
  else files.add(path);
}
await collect(resolve(sdk, "usr/include/c++/v1"));
await collect(resource);
for (const file of ["Argcfile.sh", "mise.toml", "build-macos.sh", "macos-debug.sh", "inspect-macos.mjs", "build-environment.sh"])
  files.add(resolve(engine, file));
for (const path of [resolve(sdk, "SDKSettings.json"), resolve(llvm, "bin/clang++"), resolve(llvm, "bin/llvm-ar"),
  resolve(llvm, "bin/dsymutil"), resolve(llvm, "bin/llvm-dwarfdump"),
  resolve(llvm, "lib/libLTO.dylib"), "/usr/bin/ld", linker, process.execPath])
  files.add(path);
const configuration = {
  engine: "engine", variant, deploymentTarget: "14.0",
  node: process.versions, platform: process.platform, architecture: process.arch,
  lto: process.env.SERAKKI_ENGINE_LTO || "thin",
  compilerEnvironment: Object.fromEntries(["CPATH", "C_INCLUDE_PATH", "CPLUS_INCLUDE_PATH", "SDKROOT", "DEVELOPER_DIR", "MACOSX_DEPLOYMENT_TARGET", "CCC_OVERRIDE_OPTIONS"]
    .map(key => [key, process.env[key] ?? ""]))
};
const combined = createHash("sha256");
combined.update(JSON.stringify(configuration));
const entries = [];
for (const path of [...files].sort()) {
  const hash = createHash("sha256");
  for await (const chunk of createReadStream(path)) hash.update(chunk);
  const sha256 = hash.digest("hex");
  if (expected.has(path) && sha256 !== expected.get(path))
    throw new Error(`Prepared Boost dependency changed: ${path}; run argc engine setup`);
  const name = path.startsWith(`${root}/`) ? relative(root, path) : path;
  entries.push({ path: name, sha256 });
  combined.update(name).update("\0").update(sha256).update("\0");
}
const sha256 = combined.digest("hex");
await writeFile(manifest, JSON.stringify({ sha256, configuration, files: entries }, null, 2) + "\n");
process.stdout.write(sha256 + "\n");
JS
}

engine_check_dependencies() {
	local node_root="$1" manifest="$2" sdk="$3"; shift 3
	"$node_root/bin/node" --input-type=module - "$manifest" "$sdk" "$(engine_boost_directory)" "$@" <<'JS'
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { resolve } from "node:path";

const [manifestPath, sdk, boost, ...dependencyFiles] = process.argv.slice(2);
const root = process.cwd();
const manifest = JSON.parse(await readFile(manifestPath, "utf8"));
assert.equal(manifest.configuration.engine, "engine", "Expected canonical C++ build inputs");
const admitted = new Set(manifest.files.map(file => resolve(root, file.path)));
assert(admitted.has(resolve(sdk, "SDKSettings.json")), "Selected SDK is missing from guarded inputs");
const within = (path, directory) => path.startsWith(`${directory}/`);
for (const dependencyFile of dependencyFiles) {
  const flat = (await readFile(dependencyFile, "utf8")).replace(/\\\r?\n/g, "");
  const tokens = flat.slice(flat.indexOf(":") + 1).match(/(?:\\.|[^\s])+/g) ?? [];
  for (const token of tokens) {
    const path = resolve(token.replace(/\\(.)/gs, "$1").replace(/\$\$/g, "$"));
    if (within(path, boost) || path.includes("/boost/")) {
      assert(within(path, boost) && admitted.has(path), `Compiler used unbound Boost header: ${path}`);
    } else {
      // The selected SDK also owns C system headers; do not hash its entire unrelated contents.
      assert(within(path, sdk) || admitted.has(path), `Compiler used unbound input: ${path}`);
    }
  }
}
JS
}

# Callers own the array and append settings specific to their output.
engine_macos_flags() {
	local sdk="$1"
	flags=(-std=c++23 -arch arm64 -mmacosx-version-min=14.0 -g -fPIC -fno-omit-frame-pointer -ffp-contract=off
		-Wall -Wextra -Wpedantic -Werror -Wconversion -Wsign-conversion -Wshadow -Wnon-virtual-dtor
		-Wold-style-cast -Woverloaded-virtual -Wnull-dereference -isysroot "$sdk" -nostdinc++
		-isystem "$sdk/usr/include/c++/v1" -I "$engine_dir/src"
		-isystem "$(engine_boost_directory)/include")
	case "${SERAKKI_ENGINE_LTO:-thin}" in
		off) ;;
		thin) flags+=(-flto=thin) ;;
		*) echo 'SERAKKI_ENGINE_LTO must be off or thin.' >&2; return 2 ;;
	esac
}

engine_macos_compile_commands() {
	local node_headers="$1" sdk llvm node_root
	shift
	local -a flags
	sdk=$(xcrun --sdk macosx --show-sdk-path) || return $?
	llvm=$(engine_mise where github:llvm/llvm-project) || return $?
	node_root=$(engine_mise where node) || return $?
	engine_macos_flags "$sdk" || return $?
	if [[ -n "$node_headers" ]]; then flags+=(-isystem "$node_headers"); fi
	"$node_root/bin/node" --input-type=module - "$llvm/bin/clang++" "${flags[@]}" -O3 -DNDEBUG -- "$@" <<'JS'
import { access, readdir } from "node:fs/promises";
import { resolve } from "node:path";
const separator = process.argv.indexOf("--");
const [compiler, ...flags] = process.argv.slice(2, separator);
const directory = process.cwd();
for (const argument of [compiler, ...flags.flatMap((flag, index) => flag === "-isystem" ? [flags[index + 1]] : [])])
  await access(argument);
const commands = [];
for (const source of process.argv.slice(separator + 1)) {
  for (const entry of await readdir(source, { recursive: true, withFileTypes: true })) {
    if (!entry.isFile() || !entry.name.endsWith(".cpp")) continue;
    const file = resolve(entry.parentPath, entry.name);
    commands.push({ directory, file, arguments: [compiler, ...flags, "-c", file] });
  }
}
console.log(JSON.stringify(commands));
JS
}

build_engine_core() (
	local variant="$1" output="$engine_dir/.out/$1" source object relative sdk llvm node_root resource linker before after engine_build_lock
	[[ "$(uname -s)" == Darwin && "$(uname -m)" == arm64 ]] || {
		echo 'The C++ build targets macOS arm64.' >&2; return 2;
	}
	sdk=$(xcrun --sdk macosx --show-sdk-path) || return $?
	llvm=$(engine_mise where github:llvm/llvm-project) || return $?
	node_root=$(engine_mise where node) || return $?
	resource=$(run_engine clang++ -print-resource-dir) || return $?
	linker=$(xcrun --find ld) || return $?
	local -a flags
	engine_macos_flags "$sdk" || return $?
	case "$variant" in
		release) flags+=(-O3 -DNDEBUG) ;;
		sanitize) flags+=(-O1 -fsanitize=address,undefined -fno-sanitize-recover=all) ;;
		*) echo 'Expected C++ variant: release or sanitize.' >&2; return 2 ;;
	esac
	mkdir -p "$output/objects" || return $?
	engine_build_lock="$output/.build-lock"
	mkdir "$engine_build_lock" 2>/dev/null || {
		echo "A C++ $variant build already owns this output directory." >&2; return 2;
	}
	trap 'engine_build_exit=$?; rm -f "$output/libserakki-engine.tmp.a"; rm -rf "$output/.link"; rmdir "$engine_build_lock"; exit "$engine_build_exit"' EXIT
	rm -rf "$output/.link" || return $?
	mkdir -p "$output/.link" || return $?
	before=$(engine_build_fingerprint "$output/.link/build-inputs.before.json" "$sdk" "$llvm" "$node_root" "$resource" "$linker" "$variant") || return $?
	local -a objects=() tests=() dependencies=()
	while IFS= read -r source; do
		relative="${source#src/}"
		object="$output/objects/${relative//\//.}.o"
		run_engine clang++ "${flags[@]}" -MD -MF "$object.d" -c "$engine_dir/$source" -o "$object" || return $?
		objects+=("$object")
		dependencies+=("$object.d")
	done < <(rg --files src -g '*.cpp' | sort)
	rm -f "$output/libserakki-engine.tmp.a" || return $?
	run_engine llvm-ar rcs "$output/libserakki-engine.tmp.a" "${objects[@]}" || return $?
	while IFS= read -r source; do
		relative="${source#test/}"
		object="$output/objects/test.${relative//\//.}.o"
		run_engine clang++ "${flags[@]}" -MD -MF "$object.d" -c "$engine_dir/$source" -o "$object" || return $?
		tests+=("$object")
		dependencies+=("$object.d")
	done < <(rg --files test -g '*.cpp' | sort)
	engine_check_dependencies "$node_root" "$output/.link/build-inputs.before.json" "$sdk" "${dependencies[@]}" || return $?
	if [[ "${SERAKKI_ENGINE_LTO:-thin}" == thin ]]; then flags+=(-Wl,-object_path_lto,"$output/.link/lto"); fi
	# SDK headers and the macOS runtime form one ABI pair, including PMR exception unwinding.
	run_engine clang++ "${flags[@]}" "${tests[@]}" "$output/libserakki-engine.tmp.a" -o "$output/.link/engine-tests" || return $?
	engine_debug_artifact "$output/.link/engine-tests" "$llvm" "$node_root" "$before" || return $?
	after=$(engine_build_fingerprint "$output/.link/build-inputs.after.json" "$sdk" "$llvm" "$node_root" "$resource" "$linker" "$variant") || return $?
	[[ "$before" == "$after" ]] || {
		echo 'C++ build inputs changed during compilation; candidate artifacts were not published.' >&2; return 1;
	}
	check_engine_debug_artifact "$output/.link/engine-tests.debug.json" || return $?
	rm -rf "$output/lto" || return $?
	if [[ -d "$output/.link/lto" ]]; then mv "$output/.link/lto" "$output/lto" || return $?; fi
	mv "$output/libserakki-engine.tmp.a" "$output/libserakki-engine.a" || return $?
	rm -rf "$output/engine-tests.dSYM" || return $?
	mv "$output/.link/engine-tests.dSYM" "$output/engine-tests.dSYM" || return $?
	mv "$output/.link/engine-tests" "$output/engine-tests" || return $?
	mv "$output/.link/build-inputs.before.json" "$output/build-inputs.before.json" || return $?
	mv "$output/.link/build-inputs.after.json" "$output/build-inputs.after.json" || return $?
	mv "$output/.link/engine-tests.debug.json" "$output/engine-tests.debug.json"
)

engine_format_cpp() {
	local source
	while IFS= read -r source; do
		run_engine clang-format --style="file:$engine_dir/.clang-format" -i "$source" || return $?
	done < <(rg --files "$@" -g '*.cpp' -g '*.hpp' | sort)
}

engine_lint_cpp() {
	local node_headers="$1" source sdk result=0
	shift
	local -a flags
	sdk=$(xcrun --sdk macosx --show-sdk-path) || return $?
	engine_macos_flags "$sdk" || return $?
	if [[ -n "$node_headers" ]]; then flags+=(-isystem "$node_headers"); fi
	run_engine clang-tidy --config-file="$engine_dir/.clang-tidy" --verify-config || return $?
	while IFS= read -r source; do
		run_engine clang-format --style="file:$engine_dir/.clang-format" --dry-run --Werror "$source" || result=1
		if [[ "$source" == *.cpp ]]; then
			run_engine clang-tidy --config-file="$engine_dir/.clang-tidy" --header-filter="$engine_dir/src/.*" --quiet "$source" -- "${flags[@]}" || result=1
		fi
	done < <(rg --files "$@" -g '*.cpp' -g '*.hpp' | sort)
	return "$result"
}
