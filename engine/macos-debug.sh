# Native product images share the declared application floor; host defaults are not inputs.
verify_macos_engine_image() {
	local node_root
	node_root=$(engine_mise where node) || return $?
	"$node_root/bin/node" "$engine_dir/inspect-macos.mjs" "$1"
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
	llvm=$(engine_mise where github:llvm/llvm-project) || return $?
	node_root=$(engine_mise where node) || return $?
	"$node_root/bin/node" --input-type=module - "$manifest" "$llvm" "$engine_dir/inspect-macos.mjs" <<'JS'
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { createReadStream } from "node:fs";
import { readFile } from "node:fs/promises";
import { dirname, join, resolve } from "node:path";

const [manifest, llvm, inspect] = process.argv.slice(2);
const output = dirname(resolve(manifest));
const hash = async path => {
  const result = createHash("sha256");
  for await (const chunk of createReadStream(path)) result.update(chunk);
  return result.digest("hex");
};
const original = await hash(manifest);
const expected = JSON.parse(await readFile(manifest, "utf8"));
const artifact = join(output, expected.artifact.path), dsym = join(output, expected.dsym.path);
const minimum = JSON.parse(execFileSync(process.execPath, [inspect, artifact], { encoding: "utf8" }));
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
