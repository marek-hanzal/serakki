# Internal engine build operations. Public commands and workflow dispatch live in Argcfile.sh.

engine_windows_pin_json() {
	cat <<'JSON'
{
  "schema": 1,
  "target": "x86_64-pc-windows-msvc",
  "xwinVersion": "0.6.5",
  "xwinSha256": {
    "darwin_arm64": "21acd1e35d23b72efc8c47cbeda5028989f98089174b8c87074f892b65adbc01",
    "win32_x64": "1e711b754207d41bbac1533b5c05e22fe6ee71f9f480346c7a2b0542ff1e4f2d"
  },
  "sdkVersion": "10.0.22621",
  "crtVersion": "14.44.17.14",
  "manifestUrl": "https://download.visualstudio.microsoft.com/download/pr/95995f57-8355-4ff5-8d90-a7e1669fb3b3/da49c304df0fff4e75c20849171840a06840e845ce814104d709dfb5cd461668/VisualStudio.vsman",
  "manifestSha256": "d1d8109899558618035724949673f69f8c1b5704f542a2e76f31d87e425d5710",
  "electronVersion": "45.2.3",
  "headersSha256": "5300f8e7965734f7cc1aec0c89ce8c0b68644129b858fb0a530ebbd9cd4a4284",
  "importLibSha256": "c4ba898a42b8e5e37eeecae6e89c9831d59e0e2d9a279b4189fc2b349ac63156"
}
JSON
}

engine_windows_host() {
	local actual
	actual=$(engine_node -p 'process.platform + "_" + process.arch') || return $?
	[[ "$actual" == "$1" ]] || { echo "Expected build host $1, got $actual." >&2; return 2; }
}

engine_windows_setup() (
	local llvm windows_pin
	engine_windows_host "$1" || return $?
	mise trust mise.toml || return $?
	MISE_NO_HOOKS=1 mise install github:llvm/llvm-project || return $?
	llvm=$(mise where github:llvm/llvm-project) || return $?
	windows_pin=$(engine_windows_pin_json) || return $?
	engine_node --input-type=module - "$llvm" "$windows_pin" "$1" "${2:-}" <<'JS'
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { createReadStream } from "node:fs";
import { access, copyFile, lstat, mkdir, mkdtemp, readFile, readdir, readlink, realpath, rename, rm, writeFile } from "node:fs/promises";
import { dirname, isAbsolute, relative, resolve, sep } from "node:path";
const [llvm, pinJson, host, localBoost] = process.argv.slice(2), pin = JSON.parse(pinJson), root = process.cwd();
const windows = host === "win32_x64";
const suffix = windows ? ".exe" : "";
const tool = name => resolve(llvm,"bin",name+suffix);
const tar = windows ? resolve(process.env.SystemRoot,"System32/tar.exe") : "tar";
const dependencies = resolve(".out/engine/dependencies"), output = resolve(dependencies, "windows-x64"), cache = resolve(dependencies, "windows-downloads");
const boost = JSON.parse(await readFile("engine/dependencies.json", "utf8")).boost;
const {devDependencies} = JSON.parse(await readFile("package.json", "utf8"));
assert.equal(devDependencies.electron, pin.electronVersion, "Update the pinned Windows Electron headers/import library with this dependency upgrade");
const hash = async path => { const value = createHash("sha256"); for await (const bytes of createReadStream(path)) value.update(bytes); return value.digest("hex"); };
const verified = async (url, path, expected) => {
  let exists = true; try { await access(path); } catch (cause) { if (cause.code !== "ENOENT") throw cause; exists = false; }
  if (!exists) { await mkdir(dirname(path), {recursive:true}); execFileSync("curl", ["--fail", "--location", "--proto", "=https", "--proto-redir", "=https", "--tlsv1.2", "--retry", "2", "--output", path, url], {stdio:"inherit"}); }
  assert.equal(await hash(path), expected, `Dependency checksum mismatch: ${path}`);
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
  for(const path of [compiler, tool("clang-cl"), tool("lld-link"), tool("llvm-readobj"), resolve("node_modules/node-gyp/src/win_delay_load_hook.cc"), resolve("node_modules/node-gyp/LICENSE"), resolve("node_modules/node-gyp/package.json")]) externalInputs.push({path,sha256:await hash(path)});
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
	local llvm windows_pin
	engine_windows_host "$1" || return $?
	llvm=$(mise where github:llvm/llvm-project) || return $?
	windows_pin=$(engine_windows_pin_json) || return $?
	engine_node --input-type=module - "$llvm" "$windows_pin" "$1" "${2:-build}" <<'JS'
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { createReadStream } from "node:fs";
import { access, mkdir, readFile, readdir, readlink, realpath, rename, rm, writeFile } from "node:fs/promises";
import { dirname, isAbsolute, relative, resolve, sep } from "node:path";
const [llvm,pinJson,host,mode]=process.argv.slice(2),pin=JSON.parse(pinJson),root=process.cwd();
const windows = host === "win32_x64";
const tool = name => resolve(llvm,"bin",name+(windows ? ".exe" : ""));
for(const name of ["CPATH","C_INCLUDE_PATH","CPLUS_INCLUDE_PATH","CCC_OVERRIDE_OPTIONS","INCLUDE","LIB","LIBPATH","CL","_CL_","LINK"])
  assert(!process.env[name],`Unset ${name}: Windows C++ does not admit ambient toolchain overrides`);
const dependencies=resolve(".out/engine/dependencies/windows-x64"),output=resolve(".out/engine/native-windows"),work=resolve(output,".link"),lock=resolve(output,".build-lock");
const prepared=JSON.parse(await readFile(resolve(dependencies,"prepared.json"),"utf8").catch(cause=>{throw new Error("Prepare the Windows C++ dependencies with the setup command for this host",{cause});}));
assert.equal(prepared.schema,1);assert.deepEqual(prepared.pin,pin);
assert.deepEqual(prepared.boost,JSON.parse(await readFile("engine/dependencies.json","utf8")).boost);
assert.equal(prepared.compiler,tool("clang-cl"));
assert.equal(JSON.parse(await readFile("package.json","utf8")).devDependencies.electron,pin.electronVersion);
const compiler=prepared.compiler,linker=tool("lld-link"),readobj=tool("llvm-readobj");
const include=[resolve(dependencies,"sysroot/crt/include"),...["ucrt","shared","um","winrt","cppwinrt"].map(path=>resolve(dependencies,"sysroot/sdk/include",path)),resolve(prepared.resource,"include"),resolve(dependencies,"boost/include"),resolve(dependencies,"electron/include/node"),resolve("engine/vendor")];
const common=[`--target=${pin.target}`,"/nologo","/c","/EHsc","/MT","/O2","/Ob3","/DNDEBUG","/D_ITERATOR_DEBUG_LEVEL=0","/D_WIN32_WINNT=0x0a00","/DWINVER=0x0a00","/Z7","/Zc:__cplusplus","/X","/clang:-std=c++23","/clang:-fms-compatibility-version=19.44","/clang:-O3","/clang:-ffp-contract=off","/clang:-fno-omit-frame-pointer",`/I${resolve("engine/src")}`,...include.map(path=>`/imsvc${path}`)];
const lto=process.env.SERAKKI_ENGINE_LTO||"thin";assert(["thin","off"].includes(lto),"SERAKKI_ENGINE_LTO must be thin or off");if(lto==="thin")common.push("/clang:-flto=thin");
const warnings=["/W4","/WX","/clang:-Wconversion","/clang:-Wsign-conversion","/clang:-Wshadow","/clang:-Wold-style-cast","/clang:-Wnon-virtual-dtor","/clang:-Woverloaded-virtual","/clang:-Wnull-dereference"];
const hash=async path=>{const value=createHash("sha256");for await(const bytes of createReadStream(path))value.update(bytes);return value.digest("hex");};
const collect = async directory => {
  const files = [];
  for (const entry of await readdir(directory, {recursive:true,withFileTypes:true})) {
    const path = resolve(entry.parentPath,entry.name);
    if (entry.isFile()) files.push(path);
    else if (!entry.isDirectory()) throw new Error(`Unsupported source input: ${path}`);
  }
  return files;
};
const authored = [...await collect("engine/src"),...await collect("engine/native-addon")];
const sources = authored.filter(path => path.endsWith(".cpp"));
if (mode === "commands") {
  await Promise.all([compiler,...include].map(path => access(path)));
  const tests = (await collect("test/engine")).filter(path => path.endsWith(".cpp"));
  console.log(JSON.stringify([...sources,...tests].map(file => ({
    directory:root,file,arguments:[compiler,...common,...warnings,"--",file]
  }))));
  process.exit(0);
}
assert.equal(mode,"build");
const sourceFiles = [...authored,...await collect("engine/vendor"),
  ...["Argcfile.sh","mise.toml","engine/build-macos.sh","engine/build-windows.sh","engine/dependencies.json","package.json","package-lock.json"].map(file => resolve(root,file))];
const expected=new Map(prepared.files.filter(file=>file.sha256).map(file=>[resolve(dependencies,file.path),file.sha256]));
for(const input of prepared.externalInputs)expected.set(input.path,input.sha256);
const fingerprint=async path=>{
  for(const file of prepared.files.filter(file=>file.link))assert.equal(await readlink(resolve(dependencies,file.path)),file.link,"Prepared SDK link changed");
  const entries=[];for(const file of [...new Set([...sourceFiles,...expected.keys(),resolve(dependencies,"prepared.json"),process.execPath])].sort()){
    const sha256=await hash(file);if(expected.has(file))assert.equal(sha256,expected.get(file),`Windows dependency changed: ${file}`);
    const local = relative(root,file);
    const inside = !isAbsolute(local) && local !== ".." && !local.startsWith(`..${sep}`);
    entries.push({path:inside ? local.split(sep).join("/") : file,sha256});
  }
  const configuration={engine:"engine",variant:"native-windows",platform:"win32",architecture:"x64",compilerHost:host,pin,flags:common,warnings,lto};
  const sha256=createHash("sha256").update(JSON.stringify(configuration)).update(JSON.stringify(entries)).digest("hex");
  const manifest={sha256,configuration,files:entries};await writeFile(path,JSON.stringify(manifest,null,2)+"\n");return manifest;
};
await mkdir(output,{recursive:true});await mkdir(lock).catch(()=>{throw new Error("A Windows native build owns this output");});
try{
  await rm(work,{recursive:true,force:true});await mkdir(work);
  const before=await fingerprint(resolve(work,"build-inputs.before.json")),objects=[],dependencyFiles=[];
  for(const source of sources.sort()){
    const object=resolve(work,relative(root,source)+".obj");await mkdir(dirname(object),{recursive:true});
    const dependency=object+".d";execFileSync(compiler,[...common,...warnings,"/clang:-MD","/clang:-MT","/clang:object",`/clang:-MF${dependency}`,`/Fo${object}`,"--",source],{stdio:"inherit"});objects.push(object);dependencyFiles.push(dependency);
  }
  const hook=resolve(work,"win_delay_load_hook.obj");
  execFileSync(compiler,[...common,"/w","/clang:-MD","/clang:-MT","/clang:object",`/clang:-MF${hook}.d`,'/DHOST_BINARY="node.exe"',`/Fo${hook}`,"--",resolve("node_modules/node-gyp/src/win_delay_load_hook.cc")],{stdio:"inherit"});objects.push(hook);dependencyFiles.push(hook+".d");
  const admitted=new Set(await Promise.all(before.files.map(file=>realpath(resolve(root,file.path)))));
  for(const file of dependencyFiles){const flat=(await readFile(file,"utf8")).replace(/\\\r?\n/g,"");for(const token of flat.slice(flat.indexOf(":")+1).match(/(?:\\.|[^\s])+/g)??[]){const path=resolve(token.replace(/\\([\s#\\])/g,"$1").replace(/\$\$/g,"$"));assert(admitted.has(await realpath(path)),`Compiler used an unbound Windows dependency: ${path}`);}}
  const image=resolve(work,"serakki-engine.node"),pdb=resolve(work,"serakki-engine.pdb");
  execFileSync(linker,["/dll","/machine:x64","/nologo","/Brepro","/incremental:no","/opt:ref","/opt:icf","/debug:full",`/pdb:${pdb}`,`/out:${image}`,"/nxcompat","/dynamicbase","/highentropyva",`/libpath:${resolve(dependencies,"sysroot/crt/lib/x86_64")}`,`/libpath:${resolve(dependencies,"sysroot/sdk/lib/um/x86_64")}`,`/libpath:${resolve(dependencies,"sysroot/sdk/lib/ucrt/x86_64")}`,resolve(dependencies,"electron/node.lib"),"/DELAYLOAD:node.exe","delayimp.lib","libcpmt.lib","libcmt.lib","libvcruntime.lib","libucrt.lib","oldnames.lib","kernel32.lib",...objects],{stdio:"inherit"});
  const inspection=execFileSync(readobj,["--file-headers","--coff-imports","--coff-exports",image],{encoding:"utf8"});
  assert(inspection.includes("IMAGE_FILE_MACHINE_AMD64")&&inspection.includes("IMAGE_FILE_DLL"),"Expected one Windows x64 DLL");
  assert(inspection.includes("napi_register_module_v1"),"Windows image has no Node-API entrypoint");
  assert(/DelayImport\s*\{\s*Name:\s*node\.exe(?:\s|$)/i.test(inspection),"Windows image lost its delay-load executable import");
  assert(!/^Import\s*\{\s*Name:\s*node\.exe(?:\s|$)/im.test(inspection),"Windows image eagerly imports node.exe");
  assert(!/(?:Name:|DLLName:)\s*(?:VCRUNTIME\d|MSVCP\d|libc\+\+|libstdc\+\+)/i.test(inspection),"Windows image requires an unstaged C++ runtime DLL");
  await writeFile(resolve(work,"image-inspection.txt"),inspection);
  const after=await fingerprint(resolve(work,"build-inputs.after.json"));assert.equal(after.sha256,before.sha256,"Windows build inputs changed during compilation; nothing was published");
  await writeFile(resolve(work,"artifact.json"),JSON.stringify({schema:1,platform:"win32",architecture:"x64",compilerHost:host,wireFormat:"serakki-binary-2",electronVersion:pin.electronVersion,sha256:await hash(image),buildInputSha256:after.sha256,pdbSha256:await hash(pdb)},null,2)+"\n");
  for(const name of ["serakki-engine.node","serakki-engine.pdb","build-inputs.before.json","build-inputs.after.json","image-inspection.txt","artifact.json"])await rename(resolve(work,name),resolve(output,name));
  console.log(`Built Windows x64 C++ addon for Electron ${pin.electronVersion} on ${host}`);
}finally{await rm(work,{recursive:true,force:true});await rm(lock,{recursive:true,force:true});}
JS
)
