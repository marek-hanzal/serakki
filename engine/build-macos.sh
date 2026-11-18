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
	MISE_NO_HOOKS=1 engine_mise install node github:llvm/llvm-project github:xmake-io/xmake || return $?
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
catch (cause) { throw new Error("Run mise run //engine:setup to prepare the pinned Boost headers", { cause }); }
if (prepared.schema !== 1 || JSON.stringify(prepared.pin) !== JSON.stringify(pin) || prepared.compiler !== resolve(llvm, "bin/clang++") ||
    prepared.sdk !== sdk || prepared.platform !== process.platform || prepared.architecture !== process.arch ||
    prepared.deploymentTarget !== "14.0")
  throw new Error("Boost preparation differs from this pin/toolchain/target; run mise run //engine:setup");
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
    else throw new Error(`Unbound Boost file or link: ${path}; run mise run //engine:setup`);
  }
};
await collectBoost(boost);
if (installed.size) throw new Error("Prepared Boost headers are missing; run mise run //engine:setup");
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
for (const file of ["mise.toml", "mise.toml", "build-macos.sh", "macos-debug.sh", "inspect-macos.mjs", "build-environment.sh", "xmake.lua"])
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
    throw new Error(`Prepared Boost dependency changed: ${path}; run mise run //engine:setup`);
  const name = path.startsWith(`${root}/`) ? relative(root, path) : path;
  entries.push({ path: name, sha256 });
  combined.update(name).update("\0").update(sha256).update("\0");
}
const sha256 = combined.digest("hex");
await writeFile(manifest, JSON.stringify({ sha256, configuration, files: entries }, null, 2) + "\n");
process.stdout.write(sha256 + "\n");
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

engine_macos_compile_commands() (
	local project="$engine_dir"
	if [[ -n "$1" ]]; then project="$engine_dir/../napi"; fi
	engine_xmake_configure "$project" macosx release "$project/.out/compdb" >&2 || return $?
	engine_mise exec -- xmake project -P "$project" -k compile_commands "$XMAKE_CONFIGDIR" >&2 || return $?
	cat "$XMAKE_CONFIGDIR/compile_commands.json"
)

build_engine_core() (
	local variant="$1" output="$engine_dir/.out/$1"
	engine_xmake_configure "$engine_dir" macosx "$variant" "$output" || return $?
	engine_xmake_build "$engine_dir" engine-tests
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
