# Internal engine build operations. Public commands and workflow dispatch live in Argcfile.sh.

run_engine() {
	mise exec -- "$@"
}

engine_boost_directory() {
	printf '%s/.out/engine/dependencies/boost-1.92.0\n' "$PWD"
}

engine_macos_setup() (
	[[ "$(uname -s)" == Darwin && "$(uname -m)" == arm64 ]] || {
		echo 'The C++ dependencies target macOS arm64.' >&2; return 2;
	}
	mise trust mise.toml || return $?
	# Installing native tools must not reinstall JavaScript through the root install hook.
	MISE_NO_HOOKS=1 mise install github:llvm/llvm-project || return $?
	local sdk llvm node_root
	sdk=$(xcrun --sdk macosx --show-sdk-path) || return $?
	llvm=$(mise where github:llvm/llvm-project) || return $?
	node_root=$(mise where node) || return $?
	"$node_root/bin/node" --input-type=module - "$sdk" "$llvm" "${1:-}" <<'JS'
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { createReadStream } from "node:fs";
import { access, copyFile, lstat, mkdir, mkdtemp, readFile, rename, rm, writeFile } from "node:fs/promises";
import { dirname, isAbsolute, relative, resolve, sep } from "node:path";

const [sdk, llvm, localArchive] = process.argv.slice(2);
const root = process.cwd();
const pin = JSON.parse(await readFile("engine/dependencies.json", "utf8")).boost;
const dependencies = resolve(root, ".out/engine/dependencies");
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
	"$node_root/bin/node" --input-type=module - "$manifest" "$sdk" "$llvm" "$node_root" "$resource" "$linker" "$variant" <<'JS'
import { createHash } from "node:crypto";
import { createReadStream } from "node:fs";
import { readFile, readdir, writeFile } from "node:fs/promises";
import { relative, resolve } from "node:path";

const [manifest, sdk, llvm, nodeRoot, resource, linker, variant] = process.argv.slice(2);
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
const pinPath = resolve(root, "engine/dependencies.json");
const pin = JSON.parse(await readFile(pinPath, "utf8")).boost;
const boost = resolve(root, `.out/engine/dependencies/boost-${pin.version}`);
let prepared;
try { prepared = JSON.parse(await readFile(resolve(boost, "prepared.json"), "utf8")); }
catch (cause) { throw new Error("Run argc engine-setup to prepare the pinned Boost headers", { cause }); }
if (prepared.schema !== 1 || JSON.stringify(prepared.pin) !== JSON.stringify(pin) || prepared.compiler !== resolve(llvm, "bin/clang++") ||
    prepared.sdk !== sdk || prepared.platform !== process.platform || prepared.architecture !== process.arch ||
    prepared.deploymentTarget !== "14.0")
  throw new Error("Boost preparation differs from this pin/toolchain/target; run argc engine-setup");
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
    else throw new Error(`Unbound Boost file or link: ${path}; run argc engine-setup`);
  }
};
await collectBoost(boost);
if (installed.size) throw new Error("Prepared Boost headers are missing; run argc engine-setup");
for (const input of prepared.externalInputs) {
  files.add(input.path);
  expected.set(input.path, input.sha256);
}
files.add(pinPath);
for (const directory of ["engine/src", "test/engine"])
  await collect(resolve(root, directory), path => /\.(?:cpp|hpp|json)$/.test(path));
try {
  await collect(resolve(root, "engine/native-addon"), path => /\.(?:cpp|hpp)$/.test(path));
} catch (cause) {
  if (cause?.code !== "ENOENT") throw cause;
}
await collect(resolve(root, "engine/vendor"));
await collect(resolve(sdk, "usr/include/c++/v1"));
await collect(resolve(nodeRoot, "include/node"));
await collect(resource);
for (const file of ["Argcfile.sh", "mise.toml", "engine/build-macos.sh", "engine/build-windows.sh", "engine/.clang-format", "engine/.clang-tidy"])
  files.add(resolve(root, file));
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
    throw new Error(`Prepared Boost dependency changed: ${path}; run argc engine-setup`);
  const name = path.startsWith(`${root}/`) ? relative(root, path) : path;
  entries.push({ path: name, sha256 });
  combined.update(name).update("\0").update(sha256).update("\0");
}
const sha256 = combined.digest("hex");
await writeFile(manifest, JSON.stringify({ sha256, configuration, files: entries }, null, 2) + "\n");
process.stdout.write(sha256 + "\n");
JS
}

engine_debug_artifact() {
	local binary="$1" llvm="$2" node_root="$3" input_hash="$4" minimum
	minimum=$(verify_macos_engine_image "$binary") || return $?
	# Link DWARF while every object still exists, before publishing or cleaning the candidate.
	"$llvm/bin/dsymutil" --num-threads 1 "$binary" -o "$binary.dSYM" >"$binary.dsymutil.log" 2>&1 || {
		cat "$binary.dsymutil.log" >&2; return 1;
	}
	if rg -n 'warning:|error:' "$binary.dsymutil.log" >&2; then
		echo 'C++ source debug information was incomplete; candidate artifacts were not published.' >&2; return 1
	fi
	"$llvm/bin/llvm-dwarfdump" --uuid "$binary" "$binary.dSYM" >"$binary.debug-uuid.txt" || return $?
	"$llvm/bin/llvm-dwarfdump" --show-section-sizes "$binary.dSYM" >"$binary.debug-sections.txt" || return $?
	"$node_root/bin/node" --input-type=module - "$binary" "$input_hash" "$minimum" <<'JS'
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { createReadStream } from "node:fs";
import { readdir, readFile, writeFile } from "node:fs/promises";
import { basename, dirname, join } from "node:path";

const [binary, buildInputSha256, minimumJson] = process.argv.slice(2);
const minimum = JSON.parse(minimumJson);
assert.equal(minimum.minimumMacosVersion, "14.0");
const name = basename(binary);
const uuids = [...(await readFile(`${binary}.debug-uuid.txt`, "utf8")).matchAll(/^UUID: ([0-9A-F-]+) \(arm64\) /gm)];
assert.equal(uuids.length, 2, "Expected one arm64 binary and one dSYM UUID");
assert.equal(uuids[0][1], uuids[1][1], "Native artifact and dSYM UUIDs differ");
const sections = await readFile(`${binary}.debug-sections.txt`, "utf8");
const sectionBytes = section => {
  const match = sections.match(new RegExp(`^${section}\\s+(\\d+)`, "m"));
  assert.ok(match && Number(match[1]) > 0, `Missing ${section}`);
  return Number(match[1]);
};
const hash = async path => {
  const result = createHash("sha256");
  for await (const chunk of createReadStream(path)) result.update(chunk);
  return result.digest("hex");
};
const collect = async (directory, prefix = "") => {
  const files = [];
  for (const entry of (await readdir(directory, { withFileTypes: true })).sort((a, b) => a.name < b.name ? -1 : Number(a.name > b.name))) {
    const path = join(directory, entry.name), name = join(prefix, entry.name);
    if (entry.isDirectory()) files.push(...await collect(path, name));
    else if (entry.isFile()) files.push({ path: name, sha256: await hash(path) });
  }
  return files;
};
assert.equal(await hash(binary), minimum.sha256, "Engine image changed during minimum-version verification");
const lto = process.env.SERAKKI_ENGINE_LTO || "thin";
const ltoObjects = lto === "thin" ? await collect(join(dirname(binary), "lto"), "lto") : [];
assert.ok(lto !== "thin" || ltoObjects.length > 0, "ThinLTO backend objects were not retained");
await writeFile(`${binary}.debug.json`, JSON.stringify({
  buildInputSha256, lto: lto, minimumMacosVersion: minimum.minimumMacosVersion,
  artifact: { path: name, sha256: await hash(binary), uuid: uuids[0][1] },
  dsym: { path: `${name}.dSYM`, uuid: uuids[1][1], debugInfoBytes: sectionBytes("__debug_info"),
    debugLineBytes: sectionBytes("__debug_line"), files: await collect(`${binary}.dSYM`) },
  ltoObjects,
}, null, 2) + "\n");
JS
}

check_engine_debug_artifact() {
	local manifest="$1" llvm node_root
	llvm=$(mise where github:llvm/llvm-project) || return $?
	node_root=$(mise where node) || return $?
	"$node_root/bin/node" --input-type=module - "$manifest" "$llvm" <<'JS'
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { createReadStream } from "node:fs";
import { readFile } from "node:fs/promises";
import { dirname, join, resolve } from "node:path";

const [manifest, llvm] = process.argv.slice(2);
const output = dirname(resolve(manifest));
const hash = async path => {
  const result = createHash("sha256");
  for await (const chunk of createReadStream(path)) result.update(chunk);
  return result.digest("hex");
};
const original = await hash(manifest);
const expected = JSON.parse(await readFile(manifest, "utf8"));
const artifact = join(output, expected.artifact.path), dsym = join(output, expected.dsym.path);
const minimum = JSON.parse(execFileSync("bash", ["-c", 'source "$1"; verify_macos_engine_image "$2"',
  "serakki-debug-minimum", resolve("Argcfile.sh"), artifact], { encoding: "utf8" }));
assert.equal(expected.minimumMacosVersion, "14.0");
assert.equal(expected.artifact.sha256, minimum.sha256, "Verified Mach-O differs from debug receipt");
assert.equal(await hash(artifact), expected.artifact.sha256, "Native artifact hash differs");
for (const file of expected.dsym.files)
  assert.equal(await hash(join(dsym, file.path)), file.sha256, `dSYM file differs: ${file.path}`);
for (const file of expected.ltoObjects)
  assert.equal(await hash(join(output, file.path)), file.sha256, `Retained LTO object differs: ${file.path}`);
const uuids = [...execFileSync(join(llvm, "bin/llvm-dwarfdump"), ["--uuid", artifact, dsym], { encoding: "utf8" })
  .matchAll(/^UUID: ([0-9A-F-]+) \(arm64\) /gm)];
assert.equal(uuids.length, 2, "Expected one arm64 native image and one dSYM");
assert.equal(uuids[0][1], uuids[1][1], "Native artifact and dSYM UUIDs differ");
assert.equal(uuids[0][1], expected.artifact.uuid, "Manifest native UUID differs");
assert.equal(uuids[1][1], expected.dsym.uuid, "Manifest dSYM UUID differs");
for (const name of ["build-inputs.before.json", "build-inputs.after.json"])
  assert.equal(JSON.parse(await readFile(join(output, name), "utf8")).sha256, expected.buildInputSha256, "Build input provenance differs");
assert.equal(await hash(manifest), original, "Debug manifest changed during validation");
console.log(JSON.stringify({ valid: true, manifest, artifactSha256: expected.artifact.sha256,
  uuid: uuids[0][1], ltoObjects: expected.ltoObjects.length }));
JS
}

engine_check_dependencies() {
	local node_root="$1" manifest="$2" sdk="$3"; shift 3
	"$node_root/bin/node" --input-type=module - "$manifest" "$sdk" "$@" <<'JS'
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { resolve } from "node:path";

const [manifestPath, sdk, ...dependencyFiles] = process.argv.slice(2);
const root = process.cwd();
const manifest = JSON.parse(await readFile(manifestPath, "utf8"));
assert.equal(manifest.configuration.engine, "engine", "Expected canonical C++ build inputs");
const admitted = new Set(manifest.files.map(file => resolve(root, file.path)));
assert(admitted.has(resolve(sdk, "SDKSettings.json")), "Selected SDK is missing from guarded inputs");
const pin = JSON.parse(await readFile("engine/dependencies.json", "utf8")).boost;
const boost = resolve(root, `.out/engine/dependencies/boost-${pin.version}`);
const project = ["engine/src", "engine/native-addon", "engine/vendor", "test/engine"]
  .map(directory => resolve(root, directory));
const within = (path, directory) => path.startsWith(`${directory}/`);
for (const dependencyFile of dependencyFiles) {
  const flat = (await readFile(dependencyFile, "utf8")).replace(/\\\r?\n/g, "");
  const tokens = flat.slice(flat.indexOf(":") + 1).match(/(?:\\.|[^\s])+/g) ?? [];
  for (const token of tokens) {
    const path = resolve(token.replace(/\\(.)/gs, "$1").replace(/\$\$/g, "$"));
    if (within(path, boost) || path.includes("/boost/")) {
      assert(within(path, boost) && admitted.has(path), `Compiler used unbound Boost header: ${path}`);
    } else if (within(path, root)) {
      assert(project.some(directory => within(path, directory)) && admitted.has(path),
        `Compiler used unbound project input: ${path}`);
    } else {
      // SDK settings/libc++ and the explicit Node/resource closure retain their toolchain owners.
      // The selected SDK also owns C system headers; do not hash its entire unrelated contents.
      assert(within(path, sdk) || admitted.has(path), `Compiler used unbound toolchain input: ${path}`);
    }
  }
}
JS
}

# Callers own the array and append settings specific to their output.
engine_macos_flags() {
	local sdk="$1" root="$PWD"
	flags=(-std=c++23 -arch arm64 -mmacosx-version-min=14.0 -g -fPIC -fno-omit-frame-pointer -ffp-contract=off
		-Wall -Wextra -Wpedantic -Werror -Wconversion -Wsign-conversion -Wshadow -Wnon-virtual-dtor
		-Wold-style-cast -Woverloaded-virtual -Wnull-dereference -isysroot "$sdk" -nostdinc++
		-isystem "$sdk/usr/include/c++/v1" -I "$root/engine/src"
		-isystem "$root/engine/vendor" -isystem "$(engine_boost_directory)/include")
	case "${SERAKKI_ENGINE_LTO:-thin}" in
		off) ;;
		thin) flags+=(-flto=thin) ;;
		*) echo 'SERAKKI_ENGINE_LTO must be off or thin.' >&2; return 2 ;;
	esac
}

engine_macos_compile_commands() {
	local sdk llvm node_root
	local -a flags
	sdk=$(xcrun --sdk macosx --show-sdk-path) || return $?
	llvm=$(mise where github:llvm/llvm-project) || return $?
	node_root=$(mise where node) || return $?
	engine_macos_flags "$sdk" || return $?
	node --input-type=module - "$llvm/bin/clang++" "$node_root/include/node" "${flags[@]}" -O3 -DNDEBUG <<'JS'
import { access, readdir } from "node:fs/promises";
import { resolve } from "node:path";
const [compiler, nodeHeaders, ...flags] = process.argv.slice(2);
const directory = process.cwd();
for (const argument of [compiler, nodeHeaders, ...flags.flatMap((flag, index) => flag === "-isystem" ? [flags[index + 1]] : [])])
  await access(argument);
const commands = [];
for (const source of ["engine/src", "test/engine", "engine/native-addon"]) {
  const compileFlags = source === "engine/native-addon" ? [...flags, "-isystem", nodeHeaders] : flags;
  for (const entry of await readdir(source, { recursive: true, withFileTypes: true })) {
    if (!entry.isFile() || !entry.name.endsWith(".cpp")) continue;
    const file = resolve(entry.parentPath, entry.name);
    commands.push({ directory, file, arguments: [compiler, ...compileFlags, "-c", file] });
  }
}
console.log(JSON.stringify(commands));
JS
}

build_engine_core() (
	local variant="$1" root="$PWD" output="$PWD/.out/engine/$1" source object relative sdk llvm node_root resource linker before after engine_build_lock
	[[ "$(uname -s)" == Darwin && "$(uname -m)" == arm64 ]] || {
		echo 'The C++ build targets macOS arm64.' >&2; return 2;
	}
	sdk=$(xcrun --sdk macosx --show-sdk-path) || return $?
	llvm=$(mise where github:llvm/llvm-project) || return $?
	node_root=$(mise where node) || return $?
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
		relative="${source#engine/src/}"
		object="$output/objects/${relative//\//.}.o"
		run_engine clang++ "${flags[@]}" -MD -MF "$object.d" -c "$root/$source" -o "$object" || return $?
		objects+=("$object")
		dependencies+=("$object.d")
	done < <(rg --files engine/src -g '*.cpp' | sort)
	rm -f "$output/libserakki-engine.tmp.a" || return $?
	run_engine llvm-ar rcs "$output/libserakki-engine.tmp.a" "${objects[@]}" || return $?
	while IFS= read -r source; do
		relative="${source#test/engine/}"
		object="$output/objects/test.${relative//\//.}.o"
		run_engine clang++ "${flags[@]}" -MD -MF "$object.d" -c "$root/$source" -o "$object" || return $?
		tests+=("$object")
		dependencies+=("$object.d")
	done < <(rg --files test/engine -g '*.cpp' | sort)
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

engine_macos_addon_build() (
	local root="$PWD" output="$PWD/.out/engine/native" sdk llvm node_root resource linker before after engine_build_lock engine_core_copy_lock=""
	[[ -f engine/native-addon/addon.cpp ]] || {
		echo 'The C++ native-addon/addon.cpp source is not ready.' >&2; return 2;
	}
	[[ "$(uname -s)" == Darwin && "$(uname -m)" == arm64 ]] || {
		echo 'The C++ addon build targets macOS arm64.' >&2; return 2;
	}
	sdk=$(xcrun --sdk macosx --show-sdk-path) || return $?
	llvm=$(mise where github:llvm/llvm-project) || return $?
	node_root=$(mise where node) || return $?
	resource=$(run_engine clang++ -print-resource-dir) || return $?
	linker=$(xcrun --find ld) || return $?
	mkdir -p "$output" || return $?
	engine_build_lock="$output/.build-lock"
	mkdir "$engine_build_lock" 2>/dev/null || {
		echo 'A C++ addon build already owns this output directory.' >&2; return 2;
	}
	trap 'engine_build_exit=$?; rm -rf "$output/.link"; if [[ -n "$engine_core_copy_lock" ]]; then rmdir "$engine_core_copy_lock"; fi; rmdir "$engine_build_lock"; exit "$engine_build_exit"' EXIT
	rm -rf "$output/.link" || return $?
	mkdir -p "$output/.link" || return $?
	before=$(engine_build_fingerprint "$output/.link/build-inputs.before.json" "$sdk" "$llvm" "$node_root" "$resource" "$linker" native) || return $?
	if [[ "${1:-0}" != 1 ]]; then
		build_engine_core release || return $?
		local release_output="$root/.out/engine/release"
		mkdir "$release_output/.build-lock" 2>/dev/null || {
			echo 'A C++ release build started before addon archive staging.' >&2; return 2;
		}
		engine_core_copy_lock="$release_output/.build-lock"
		"$node_root/bin/node" --input-type=module - "$output/.link/build-inputs.before.json" "$release_output/build-inputs.after.json" <<'JS' || return $?
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
const [nativePath, corePath] = process.argv.slice(2);
const native = JSON.parse(await readFile(nativePath, "utf8"));
const core = JSON.parse(await readFile(corePath, "utf8"));
assert.deepEqual(core.files, native.files, "C++ core/addon source and toolchain inputs differ");
assert.equal(core.configuration.variant, "release", "Addon requires the release core");
const { variant: coreVariant, ...coreConfiguration } = core.configuration;
const { variant: nativeVariant, ...nativeConfiguration } = native.configuration;
assert.deepEqual(coreConfiguration, nativeConfiguration, "C++ core/addon compiler settings differ");
JS
		cp "$release_output/libserakki-engine.a" "$output/.link/libserakki-engine.a" || return $?
		rmdir "$engine_core_copy_lock" || return $?
		engine_core_copy_lock=""
	fi
	local -a flags
	engine_macos_flags "$sdk" || return $?
	flags+=(-O3 -DNDEBUG -isystem "$node_root/include/node")
	run_engine clang++ "${flags[@]}" -MD -MF "$output/.link/addon.d" -c "$root/engine/native-addon/addon.cpp" -o "$output/.link/addon.o" || return $?
	engine_check_dependencies "$node_root" "$output/.link/build-inputs.before.json" "$sdk" "$output/.link/addon.d" || return $?
	if [[ "${1:-0}" != 1 ]]; then
		if [[ "${SERAKKI_ENGINE_LTO:-thin}" == thin ]]; then flags+=(-Wl,-object_path_lto,"$output/.link/lto"); fi
		run_engine clang++ "${flags[@]}" -bundle -undefined dynamic_lookup "$output/.link/addon.o" \
			"$output/.link/libserakki-engine.a" -o "$output/.link/serakki-engine.node" || return $?
		engine_debug_artifact "$output/.link/serakki-engine.node" "$llvm" "$node_root" "$before" || return $?
	fi
	after=$(engine_build_fingerprint "$output/.link/build-inputs.after.json" "$sdk" "$llvm" "$node_root" "$resource" "$linker" native) || return $?
	[[ "$before" == "$after" ]] || {
		echo 'C++ addon inputs changed during compilation; candidate artifacts were not published.' >&2; return 1;
	}
	if [[ "${1:-0}" != 1 ]]; then
		check_engine_debug_artifact "$output/.link/serakki-engine.node.debug.json" || return $?
		rm -rf "$output/lto" || return $?
		if [[ -d "$output/.link/lto" ]]; then mv "$output/.link/lto" "$output/lto" || return $?; fi
		rm -rf "$output/serakki-engine.node.dSYM" || return $?
		mv "$output/.link/serakki-engine.node.dSYM" "$output/serakki-engine.node.dSYM" || return $?
		mv "$output/.link/serakki-engine.node" "$output/serakki-engine.node" || return $?
		mv "$output/.link/addon.o" "$output/addon.o" || return $?
		mv "$output/.link/build-inputs.before.json" "$output/build-inputs.before.json" || return $?
		mv "$output/.link/build-inputs.after.json" "$output/build-inputs.after.json" || return $?
		mv "$output/.link/serakki-engine.node.debug.json" "$output/serakki-engine.node.debug.json"
	else
		mv "$output/.link/addon.o" "$output/adapter-only.o" || return $?
		mv "$output/.link/build-inputs.before.json" "$output/adapter-only.build-inputs.before.json" || return $?
		mv "$output/.link/build-inputs.after.json" "$output/adapter-only.build-inputs.after.json"
	fi
)
