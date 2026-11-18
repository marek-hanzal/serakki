# Windows x64 Node-API build and pinned toolchain preparation.

engine_windows_host() {
	local actual
	case "$1" in
		darwin_arm64 | win32_x64) ;;
		*) echo "Unsupported Windows addon build host: $1" >&2; return 2 ;;
	esac
	actual=$(engine_node -p 'process.platform + "_" + process.arch') || return $?
	[[ "$actual" == "$1" ]] || { echo "Expected build host $1, got $actual." >&2; return 2; }
}

engine_windows_setup() (
	local llvm
	engine_windows_host "$1" || return $?
	engine_mise trust "$engine_dir/mise.toml" || return $?
	MISE_NO_HOOKS=1 engine_mise install github:llvm/llvm-project github:xmake-io/xmake || return $?
	llvm=$(engine_mise where github:llvm/llvm-project) || return $?
	engine_node --input-type=module - "$llvm" "$1" "${2:-}" <<'JS'
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { createReadStream } from "node:fs";
import { access, copyFile, lstat, mkdir, mkdtemp, readFile, readdir, readlink, realpath, rename, rm, writeFile } from "node:fs/promises";
import { dirname, isAbsolute, relative, resolve, sep } from "node:path";
const [llvm, host, localBoost] = process.argv.slice(2), root = process.cwd();
const pin = JSON.parse(await readFile("napi/windows-dependencies.json", "utf8"));
const windows = host === "win32_x64";
const suffix = windows ? ".exe" : "";
const tool = name => resolve(llvm,"bin",name+suffix);
const tar = windows ? resolve(process.env.SystemRoot,"System32/tar.exe") : "tar";
const dependencies = resolve(".out/engine/dependencies"), output = resolve(dependencies, "windows-x64"), cache = resolve(dependencies, "windows-downloads");
const boost = JSON.parse(await readFile("engine/dependencies.json", "utf8")).boost;
const hash = async (path, algorithm = "sha256") => { const value = createHash(algorithm); for await (const bytes of createReadStream(path)) value.update(bytes); return value.digest("hex"); };
const verified = async (url, path, expected, algorithm = "sha256") => {
  let exists = true; try { await access(path); } catch (cause) { if (cause.code !== "ENOENT") throw cause; exists = false; }
  if (!exists) { await mkdir(dirname(path), {recursive:true}); execFileSync("curl", ["--fail", "--location", "--proto", "=https", "--proto-redir", "=https", "--tlsv1.2", "--retry", "2", "--output", path, url], {stdio:"inherit"}); }
  assert.equal(await hash(path, algorithm), expected, `Dependency checksum mismatch: ${path}`);
  return path;
};
await mkdir(dependencies, {recursive:true}); await mkdir(cache, {recursive:true});
const lock = resolve(dependencies, ".windows-setup-lock"); await mkdir(lock).catch(() => { throw new Error("Windows dependency setup is already running"); });
let stage;
try {
  stage = await mkdtemp(resolve(dependencies, ".windows-prepare-"));
  const xwinName = `xwin-${pin.xwinVersion}-${windows ? "x86_64-pc-windows-msvc" : "aarch64-apple-darwin"}`;
  const toolArchive = await verified(`https://github.com/Jake-Shadle/xwin/releases/download/${pin.xwinVersion}/${xwinName}.tar.gz`, resolve(cache, `${xwinName}.tar.gz`), pin.xwinSha256[host]);
  execFileSync(tar, ["-xzf", toolArchive, "-C", stage], {stdio:"inherit"});
  const xwin = resolve(stage, xwinName, `xwin${suffix}`);
  const manifest = await verified(pin.manifestUrl, resolve(cache, "VisualStudio.vsman"), pin.manifestSha256);
  // xwin documents that Microsoft's advertised manifest checksum is wrong. Bind
  // the actual immutable payload independently before admitting it to xwin's cache.
  const downloadCache = resolve(cache, "xwin"); await mkdir(resolve(downloadCache, "dl"), {recursive:true});
  await copyFile(manifest, resolve(downloadCache, "dl", `pkg_manifest_${pin.manifestSha256}.vsman`));
  const channel = resolve(stage, "channel.json");
  await writeFile(channel, JSON.stringify({channelItems:[{id:"Microsoft.VisualStudio.Manifests.VisualStudio", version:"17.14.37906.3", type:"Manifest", payloads:[{fileName:"VisualStudio.vsman", sha256:pin.manifestSha256, size:(await lstat(manifest)).size, url:pin.manifestUrl}]}]}));
  execFileSync(xwin, ["--accept-license", "--manifest", channel, "--cache-dir", downloadCache, "--arch", "x86_64", "--variant", "desktop", "--sdk-version", pin.sdkVersion, "--crt-version", pin.crtVersion, "splat", ...(windows ? ["--disable-symlinks"] : []), "--output", resolve(stage, "sysroot")], {stdio:"inherit"});
  assert.equal(await hash(resolve(downloadCache, "dl", `pkg_manifest_${pin.manifestSha256}.vsman`)), pin.manifestSha256);
  const headersArchive = await verified(`https://artifacts.electronjs.org/headers/dist/v${pin.electronVersion}/node-v${pin.electronVersion}-headers.tar.gz`, resolve(cache, "electron-headers.tar.gz"), pin.headersSha256);
  const headers = resolve(stage, "electron"); await mkdir(headers);
  execFileSync(tar, ["-xzf", headersArchive, "--strip-components=1", "-C", headers], {stdio:"inherit"});
  await access(resolve(headers, "include/node/node_api.h"));
  await copyFile(await verified(`https://artifacts.electronjs.org/headers/dist/v${pin.electronVersion}/win-x64/node.lib`, resolve(cache, "node.lib"), pin.importLibSha256), resolve(headers, "node.lib"));
  const nodeGyp = resolve(stage, "node-gyp"); await mkdir(nodeGyp);
  const nodeGypArchive = await verified(pin.nodeGyp.archiveUrl, resolve(cache, `node-gyp-${pin.nodeGyp.version}.tgz`), pin.nodeGyp.sha512, "sha512");
  execFileSync(tar, ["-xzf", nodeGypArchive, "--strip-components=1", "-C", nodeGyp,
    "package/src/win_delay_load_hook.cc", "package/LICENSE", "package/package.json"], {stdio:"inherit"});
  assert.equal(await hash(nodeGypArchive, "sha512"), pin.nodeGyp.sha512, "Node-gyp archive changed during extraction");
  assert.equal(JSON.parse(await readFile(resolve(nodeGyp, "package.json"), "utf8")).version, pin.nodeGyp.version);
  const boostArchive = localBoost ? resolve(root, localBoost) : resolve(dependencies, `${boost.archiveRoot}.tar.bz2`);
  await verified(boost.archiveUrl, boostArchive, boost.archiveSha256);
  execFileSync(tar, ["-xjf", boostArchive, "-C", stage, `${boost.archiveRoot}/boost`, `${boost.archiveRoot}/${boost.license}`], {stdio:"inherit"});
  const compiler = tool("clang++"), resource = execFileSync(compiler, ["-print-resource-dir"], {encoding:"utf8"}).trim();
  const include = [resolve(stage,"sysroot/crt/include"), ...["ucrt","shared","um","winrt","cppwinrt"].map(path => resolve(stage,"sysroot/sdk/include",path)), resolve(resource,"include")];
  const flags = [`--target=${pin.target}`, "-std=c++23", "-fms-compatibility-version=19.44", "-fms-runtime-lib=static", "-nostdinc++", "-nostdlibinc", ...include.flatMap(path => ["-isystem",path])];
  execFileSync(compiler, [...flags, "-fsyntax-only", "-x", "c++", "-"], {input:"#include <expected>\n#include <memory_resource>\n#include <bit>\nstatic_assert(__cplusplus >= 202302L);\nstd::expected<int,int> value(1);\nstd::pmr::unsynchronized_pool_resource pool;\n", stdio:["pipe","inherit","inherit"]});
  const extracted = resolve(stage, boost.archiveRoot), source = boost.headers.map(path => `#include <${path}>`).join("\n") + "\n";
  const flat = execFileSync(compiler, [...flags, "-O3", "-DNDEBUG", "-isystem", extracted, "-M", "-MT", "boost", "-x", "c++", "-"], {input:source, encoding:"utf8", maxBuffer:8*1024*1024}).replace(/\\\r?\n/g, "");
  const closure = new Set((flat.slice(flat.indexOf(":")+1).match(/(?:\\.|[^\s])+/g)??[]).map(path => resolve(path.replace(/\\([\s#\\])/g,"$1").replace(/\$\$/g,"$"))).filter(path => path.startsWith(`${resolve(extracted,"boost")}${sep}`)));
  for (const header of boost.headers) assert(closure.has(resolve(extracted,header)), `Missing target Boost header: ${header}`);
  for (const file of closure) { const target = resolve(stage,"boost/include",relative(extracted,file)); await mkdir(dirname(target),{recursive:true}); await copyFile(file,target); }
  await copyFile(resolve(extracted,boost.license),resolve(stage,"boost",boost.license));
  await rm(extracted,{recursive:true,force:true}); await rm(resolve(stage,xwinName),{recursive:true,force:true});
  const files = [];
  const collect = async directory => { for (const entry of await readdir(directory,{withFileTypes:true})) { const path=resolve(directory,entry.name); if(entry.isDirectory()) await collect(path); else if(entry.isSymbolicLink()) { const link=await readlink(path); assert(!isAbsolute(link) && (await realpath(path)).startsWith(`${stage}${sep}`),`SDK link leaves the prepared tree: ${path}`); files.push({path:relative(stage,path),link}); } else if(entry.isFile()) files.push({path:relative(stage,path),sha256:await hash(path)}); else throw new Error(`Unsupported dependency entry: ${path}`); } };
  await collect(stage);
  const externalInputs=[];
  for(const path of [compiler, tool("clang-cl"), tool("lld-link"), tool("llvm-readobj")]) externalInputs.push({path,sha256:await hash(path)});
  const collectResource = async directory => { for(const entry of await readdir(directory,{withFileTypes:true})){ const path=resolve(directory,entry.name); if(entry.isDirectory()) await collectResource(path); else if(entry.isFile()) externalInputs.push({path,sha256:await hash(path)}); } };
  await collectResource(resolve(resource,"include"));
  files.sort((a,b)=>a.path.localeCompare(b.path)); externalInputs.sort((a,b)=>a.path.localeCompare(b.path));
  await writeFile(resolve(stage,"prepared.json"),JSON.stringify({schema:1,pin,boost,compiler:tool("clang-cl"),resource,files,externalInputs},null,2)+"\n");
  await rm(output,{recursive:true,force:true}); await rename(stage,output); stage=undefined;
  console.log(`Prepared Windows x64 SDK ${pin.sdkVersion}, CRT ${pin.crtVersion}, Electron ${pin.electronVersion} and ${closure.size} target Boost headers`);
} finally { if(stage) await rm(stage,{recursive:true,force:true}); await rm(lock,{recursive:true,force:true}); }
JS
)

engine_windows_build() (
	engine_windows_host "$1" || return $?
	engine_xmake_configure "$napi_dir" windows release "$PWD/.out/engine/native-windows" || return $?
	if [[ "${2:-build}" == commands ]]; then
		engine_mise exec -- xmake project -P "$napi_dir" -k compile_commands "$XMAKE_CONFIGDIR" >&2 || return $?
		cat "$XMAKE_CONFIGDIR/compile_commands.json"
	else
		engine_xmake_build "$napi_dir" engine-addon
	fi
)
