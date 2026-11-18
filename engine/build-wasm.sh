# Internal engine build operations. Public commands and workflow dispatch live in Argcfile.sh.

engine_wasm() (
	engine_node --input-type=module - "$1" <<'JS'
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { createReadStream } from "node:fs";
import { access, copyFile, lstat, mkdir, mkdtemp, readFile, readdir, readlink, realpath, rename, rm, writeFile } from "node:fs/promises";
import { dirname, isAbsolute, relative, resolve, sep } from "node:path";

const mode = process.argv[2], root = process.cwd();
const host = `${process.platform}_${process.arch}`;
const platforms = {
  darwin_arm64: {asset:"wasi-sdk-34.0-arm64-macos.tar.gz",sha256:"9c59398106b417f8f14913380fdf0097a8cc0ff4af9eb3ce0065a859e88d49e9"},
  linux_x64: {asset:"wasi-sdk-34.0-x86_64-linux.tar.gz",sha256:"b761e3a0721dbae9c09a0059e5fdb2bf917d1b4a8a7b430fb3b5aafb0984b2c4"},
  win32_x64: {asset:"wasi-sdk-34.0-x86_64-windows.tar.gz",sha256:"cccb5c323a9b34f0349a9b09e8804a0a7632c68c3310f4b5f437ed57d7e71d8f"}
};
assert(Object.hasOwn(platforms,host), `Unsupported pinned WASM host: ${host}`);
const pin = {version:"34.0",target:"wasm32-wasip1",host,...platforms[host]};
pin.url = `https://github.com/WebAssembly/wasi-sdk/releases/download/wasi-sdk-34/${pin.asset}`;
const dependencies = resolve(".out/engine/dependencies");
const preparedRoot = resolve(dependencies, `wasm-sdk34-${host}`);
const output = resolve(".out/engine/wasm");
const tar = process.platform === "win32" ? resolve(process.env.SystemRoot,"System32/tar.exe") : "tar";
const compilerName = process.platform === "win32" ? "clang++.exe" : "clang++";
const compiler = resolve(preparedRoot,"sdk/bin",compilerName);
const include = ["-I",resolve("engine/src"),"-isystem",resolve("engine/vendor"),"-isystem",resolve(preparedRoot,"boost/include")];
const boost = JSON.parse(await readFile("engine/dependencies.json", "utf8")).boost;
for (const name of ["CPATH", "C_INCLUDE_PATH", "CPLUS_INCLUDE_PATH", "CCC_OVERRIDE_OPTIONS"])
  assert(!process.env[name], `Unset ${name}: WASM admits no ambient include/flag overrides`);
const hash = async path => {
  const value = createHash("sha256");
  for await (const bytes of createReadStream(path)) value.update(bytes);
  return value.digest("hex");
};
const collect = async (directory, base = directory) => {
  const files = [];
  const portable = path => relative(base,path).split(sep).join("/");
  for (const entry of (await readdir(directory, {withFileTypes:true})).sort((a,b) => a.name.localeCompare(b.name))) {
    const path = resolve(directory, entry.name);
    if (entry.isDirectory()) files.push(...await collect(path, base));
    else if (entry.isSymbolicLink()) {
      const link = await readlink(path);
      const target = relative(base,await realpath(path));
      assert(!isAbsolute(link) && !isAbsolute(target) && target !== ".." && !target.startsWith(`..${sep}`),
        `Dependency link leaves its tree: ${path}`);
      files.push({path:portable(path),link});
    } else {
      assert(entry.isFile(), `Unsupported dependency entry: ${path}`);
      files.push({path:portable(path),sha256:await hash(path)});
    }
  }
  return files;
};
const flags = ["--target="+pin.target, "-std=c++23", "-O3", "-DNDEBUG", "-ffp-contract=off",
  "-fwasm-exceptions", "-mllvm", "-wasm-use-legacy-eh=false",
  "-Wall", "-Wextra", "-Wpedantic", "-Werror", "-Wconversion", "-Wsign-conversion", "-Wshadow",
  "-Wnon-virtual-dtor", "-Wold-style-cast", "-Woverloaded-virtual", "-Wnull-dereference"];
const exports = ["serakki_abi_version", "serakki_input_reserve", "serakki_create", "serakki_request",
  "serakki_output_pointer", "serakki_output_length", "serakki_close"];
const linkFlags = ["-mexec-model=reactor", "-lunwind", "-Wl,--export-memory", "-Wl,--stack-first",
  "-Wl,-z,stack-size=8388608", "-Wl,--initial-memory=33554432", "-Wl,--max-memory=2147483648",
  ...exports.map(name => "-Wl,--export="+name)];
const readPrepared = async () => {
  const prepared = JSON.parse(await readFile(resolve(preparedRoot,"prepared.json"),"utf8").catch(cause => {
    throw new Error("Run argc engine-wasm-setup to prepare the WASI SDK and Boost", {cause});
  }));
  assert.deepEqual({schema:prepared.schema,pin:prepared.pin,boost:prepared.boost,flags:prepared.flags,linkFlags:prepared.linkFlags},
    {schema:1,pin,boost,flags,linkFlags}, "WASM preparation changed; run argc engine-wasm-setup");
  return prepared;
};
if (mode === "commands") {
  await readPrepared();
  const sysroot = resolve(preparedRoot,"sdk/share/wasi-sysroot");
  await Promise.all([compiler, sysroot, include.at(-1)].map(path => access(path)));
  const commands = [];
  for (const source of ["engine/src", "engine/wasm"]) {
    for (const entry of await readdir(source, {recursive:true,withFileTypes:true})) {
      if (!entry.isFile() || !entry.name.endsWith(".cpp")) continue;
      const file = resolve(entry.parentPath,entry.name);
      commands.push({directory:root,file,arguments:[compiler,...flags,...include,`--sysroot=${sysroot}`,"-c",file]});
    }
  }
  console.log(JSON.stringify(commands));
  process.exit(0);
}
const admitModule = async bytes => {
  const module=await WebAssembly.compile(bytes);
  const imports=WebAssembly.Module.imports(module), actualExports=WebAssembly.Module.exports(module);
  assert.deepEqual(imports.map(value=>`${value.module}.${value.name}:${value.kind}`).sort(),
    ["environ_get","environ_sizes_get","clock_time_get","fd_close","fd_seek","fd_write","proc_exit"]
      .map(name=>`wasi_snapshot_preview1.${name}:function`).sort(), "Unexpected WASM host capability");
  assert.deepEqual(actualExports.map(value=>`${value.name}:${value.kind}`).sort(),
    ["memory:memory","_initialize:function",...exports.map(name=>`${name}:function`)].sort(), "Unexpected WASM ABI export");
  return {imports,exports:actualExports};
};
// Windows runs the native platform suite against an imported, source-bound image.
// Its original compiler/SDK receipt remains the origin; this host never claims a build.
if (host === "win32_x64" && mode === "build") {
  const lock=resolve(output,".build-lock");
  await mkdir(lock).catch(() => { throw new Error("Missing imported WASM output or another build owns it"); });
  try {
    const names=["serakki-engine.wasm","artifact.json","build-inputs.before.json","build-inputs.after.json"];
    const inputs=new Map(await Promise.all(names.map(async name=>[name,await readFile(resolve(output,name))])));
    const receipt=JSON.parse(inputs.get("artifact.json").toString("utf8"));
    const before=JSON.parse(inputs.get("build-inputs.before.json").toString("utf8"));
    const after=JSON.parse(inputs.get("build-inputs.after.json").toString("utf8"));
    assert.deepEqual(after,before,"Imported WASM build inputs changed during the original build");
    assert.deepEqual(Object.keys(before).sort(),["configuration","files","sha256"]);
    const configuration=before.configuration;
    assert.deepEqual(Object.keys(configuration).sort(),["abi","compiler","flags","linkFlags","node","target"]);
    assert.equal(configuration.target,pin.target); assert.equal(configuration.abi,1);
    assert.deepEqual(configuration.flags,flags); assert.deepEqual(configuration.linkFlags,linkFlags);
    assert.equal(typeof configuration.compiler,"string"); assert.equal(typeof configuration.node,"string");
    assert(Array.isArray(before.files) && before.files.length>0,"Missing original WASM input closure");
    const paths=new Set();
    for(const row of before.files) {
      assert(typeof row.path==="string" && !row.path.includes("\\") && !row.path.includes("\0") &&
        !isAbsolute(row.path) && !/^[A-Za-z]:/.test(row.path) && !row.path.split("/").includes(".."),
        "Nonportable original WASM input path");
      assert(!paths.has(row.path),"Duplicate original WASM input path"); paths.add(row.path);
    }
    const digest=createHash("sha256").update(JSON.stringify({configuration,files:before.files})).digest("hex");
    assert.equal(before.sha256,digest,"Original WASM input digest mismatch");
    assert.equal(receipt.buildInputSha256,digest,"Imported WASM receipt has different inputs");
    assert.equal(receipt.schema,1); assert.equal(receipt.platform,"wasm32");
    assert.equal(receipt.abi,1); assert.equal(receipt.wireFormat,"serakki-binary-2");
    const sourceMember=path=>/^(?:engine\/src|engine\/vendor|engine\/wasm)\//.test(path) ||
      path==="Argcfile.sh" || path==="engine/build-wasm.sh" || path==="engine/dependencies.json";
    const verifySource=async()=>{
      const current=[];
      for(const directory of ["engine/src","engine/vendor","engine/wasm"])
        current.push(...await collect(resolve(directory),root));
      for(const path of ["Argcfile.sh","engine/build-wasm.sh","engine/dependencies.json"])
        current.push({path,sha256:await hash(path)});
      const order=(a,b)=>a.path<b.path?-1:a.path>b.path?1:0;
      current.sort(order);
      assert.deepEqual(before.files.filter(row=>sourceMember(row.path)).sort(order),current,
        "Imported WASM source differs from this checkout; build it on a pinned WASI host");
    };
    await verifySource();
    const bytes=inputs.get("serakki-engine.wasm");
    assert.equal(createHash("sha256").update(bytes).digest("hex"),receipt.sha256,"Imported WASM image mismatch");
    assert.deepEqual(await admitModule(bytes),{imports:receipt.imports,exports:receipt.exports},
      "Imported WASM receipt differs from actual module");
    await verifySource();
    for(const [name,bytes] of inputs)
      assert(bytes.equals(await readFile(resolve(output,name))),`Imported WASM input changed: ${name}`);
    console.log(`Verified imported source-bound WASM ${receipt.sha256}; original compiler ${configuration.compiler}; Node ${configuration.node}`);
  } finally { await rm(lock,{recursive:true,force:true}); }
  process.exit(0);
}
await mkdir(dependencies, {recursive:true});
if (mode === "setup") {
  const lock = resolve(dependencies, ".wasm-setup-lock");
  await mkdir(lock).catch(() => { throw new Error("WASM dependency setup is already running"); });
  let stage;
  try {
    stage = await mkdtemp(resolve(dependencies, ".wasm-prepare-"));
    const cache = resolve(dependencies, "wasm"); await mkdir(cache, {recursive:true});
    const archive = resolve(cache, pin.asset);
    try { await access(archive); } catch (cause) {
      if (cause.code !== "ENOENT") throw cause;
      const download = resolve(stage, "sdk.tar.gz");
      execFileSync("curl", ["--fail", "--location", "--proto", "=https", "--proto-redir", "=https", "--tlsv1.2", "--retry", "2", "--output", download, pin.url], {stdio:"inherit"});
      assert.equal(await hash(download), pin.sha256, "Official WASI SDK checksum mismatch");
      await rename(download, archive);
    }
    assert.equal(await hash(archive), pin.sha256, "WASI SDK checksum mismatch; not extracted");
    const sdk = resolve(stage,"sdk"); await mkdir(sdk);
    execFileSync(tar, ["-xzf",archive,"--strip-components=1","-C",sdk], {stdio:"inherit"});
    assert.equal(await hash(archive), pin.sha256, "WASI SDK changed during extraction");
    const boostArchive = resolve(dependencies, `${boost.archiveRoot}.tar.bz2`);
    try { await access(boostArchive); } catch (cause) {
      if (cause.code !== "ENOENT") throw cause;
      execFileSync("curl", ["--fail", "--location", "--proto", "=https", "--proto-redir", "=https", "--tlsv1.2", "--retry", "2", "--output", boostArchive, boost.archiveUrl], {stdio:"inherit"});
    }
    assert.equal(await hash(boostArchive), boost.archiveSha256, "Official Boost checksum mismatch");
    execFileSync(tar, ["-xjf",boostArchive,"-C",stage,`${boost.archiveRoot}/boost`,`${boost.archiveRoot}/${boost.license}`], {stdio:"inherit"});
    const compiler = resolve(sdk,"bin",compilerName), extracted = resolve(stage,boost.archiveRoot);
    execFileSync(compiler, [...flags,"-fsyntax-only","-x","c++","-"], {
      input:"#include <expected>\n#include <memory_resource>\n#include <bit>\nstatic_assert(__cplusplus >= 202302L);\nstd::expected<int,int> value(1);\nstd::pmr::unsynchronized_pool_resource pool;\n", stdio:["pipe","inherit","inherit"]});
    const source = boost.headers.map(path => `#include <${path}>`).join("\n")+"\n";
    const flat = execFileSync(compiler, [...flags,"-isystem",extracted,"-M","-MT","boost","-x","c++","-"], {input:source,encoding:"utf8",maxBuffer:8*1024*1024}).replace(/\\\r?\n/g,"");
    const closure = new Set((flat.slice(flat.indexOf(":")+1).match(/(?:\\.|[^\s])+/g)??[])
      .map(path=>resolve(path.replace(/\\([\s#\\])/g,"$1").replace(/\$\$/g,"$")))
      .filter(path=>path.startsWith(`${resolve(extracted,"boost")}${sep}`)));
    for (const header of boost.headers) assert(closure.has(resolve(extracted,header)), `Missing WASM Boost header: ${header}`);
    for (const path of closure) {
      const target = resolve(stage,"boost/include",relative(extracted,path));
      await mkdir(dirname(target),{recursive:true}); await copyFile(path,target);
    }
    await copyFile(resolve(extracted,boost.license),resolve(stage,"boost",boost.license));
    await rm(extracted,{recursive:true,force:true});
    await writeFile(resolve(stage,"prepared.json"),JSON.stringify({schema:1,pin,boost,flags,linkFlags,files:await collect(stage)},null,2)+"\n");
    await rm(preparedRoot,{recursive:true,force:true}); await rename(stage,preparedRoot); stage=undefined;
    console.log(`Prepared WASI SDK ${pin.version} and ${closure.size} target Boost headers: ${preparedRoot}`);
  } finally {
    if(stage) await rm(stage,{recursive:true,force:true});
    await rm(lock,{recursive:true,force:true});
  }
} else {
  assert.equal(mode,"build");
  const setupLock = resolve(dependencies,".wasm-setup-lock");
  await mkdir(setupLock).catch(() => { throw new Error("WASM dependency setup/build is already running"); });
  await mkdir(output,{recursive:true});
  const lock=resolve(output,".build-lock"), stage=resolve(output,".link");
  let ownsOutput=false;
  try {
    await mkdir(lock).catch(() => { throw new Error("A WASM build already owns this output"); }); ownsOutput=true;
    await rm(stage,{recursive:true,force:true}); await mkdir(stage);
    const prepared = await readPrepared();
    const fingerprint = async path => {
      const current=await collect(preparedRoot);
      assert.deepEqual(current.filter(file=>file.path!=="prepared.json"),prepared.files,"Prepared WASM dependency bytes changed; run argc engine-wasm-setup");
      const files=[];
      for(const directory of ["engine/src","engine/vendor","engine/wasm"])
        for(const file of await collect(resolve(directory),root)) files.push(file);
      for(const path of ["Argcfile.sh","engine/build-wasm.sh","engine/dependencies.json"])
        files.push({path,sha256:await hash(path)});
      files.push(...current.map(file=>({...file,path:relative(root,resolve(preparedRoot,file.path))})));
      files.sort((a,b)=>a.path.localeCompare(b.path));
      const configuration={target:pin.target,abi:1,flags,linkFlags,compiler,node:process.versions.node};
      const sha256=createHash("sha256").update(JSON.stringify({configuration,files})).digest("hex");
      const result={sha256,configuration,files}; await writeFile(path,JSON.stringify(result,null,2)+"\n"); return result;
    };
    const before=await fingerprint(resolve(stage,"build-inputs.before.json"));
    let previous, previousBytes;
    try {
      previous=JSON.parse(await readFile(resolve(output,"artifact.json"),"utf8"));
      previousBytes=await readFile(resolve(output,"serakki-engine.wasm"));
    } catch(cause) { if(cause.code!=="ENOENT" && !(cause instanceof SyntaxError)) throw cause; }
    if(previous?.schema===1 && previous.platform==="wasm32" && previous.abi===1 &&
       previous.wireFormat==="serakki-binary-2" && previous.buildInputSha256===before.sha256 &&
       previousBytes && createHash("sha256").update(previousBytes).digest("hex")===previous.sha256) {
      const admitted=await admitModule(previousBytes);
      assert.deepEqual(admitted,{imports:previous.imports,exports:previous.exports},"WASM receipt differs from actual module");
      const after=await fingerprint(resolve(stage,"build-inputs.after.json"));
      assert.equal(after.sha256,before.sha256,"WASM inputs changed during verified artifact reuse");
      for(const name of ["build-inputs.before.json","build-inputs.after.json"])
        await rename(resolve(stage,name),resolve(output,name));
      console.log(`Verified unchanged source-bound WASM ${previous.sha256}`);
    } else {
    const sources=before.files.filter(file=>/^(?:engine\/src|engine\/wasm)\/.*\.cpp$/.test(file.path)).map(file=>file.path);
    const objects=[], dependencyFiles=[];
    for(const source of sources) {
      const object=resolve(stage,source.replaceAll("/",".")+".o"), dependency=object+".d";
      console.log(`[wasm] ${source}`);
      execFileSync(compiler,[...flags,...include,"-MD","-MF",dependency,"-c",resolve(source),"-o",object],{stdio:"inherit"});
      objects.push(object); dependencyFiles.push(dependency);
    }
    const admitted=new Set(before.files.map(file=>resolve(root,file.path)));
    for(const path of dependencyFiles) {
      const flat=(await readFile(path,"utf8")).replace(/\\\r?\n/g,"");
      for(const token of flat.slice(flat.indexOf(":")+1).match(/(?:\\.|[^\s])+/g)??[]) {
        const dependency=resolve(token.replace(/\\(.)/gs,"$1").replace(/\$\$/g,"$"));
        assert(admitted.has(dependency),`Unbound WASM compiler dependency: ${dependency}`);
      }
    }
    const image=resolve(stage,"serakki-engine.wasm");
    // The standard-EH backend selector applies when generating object code;
    // linking already-generated objects admits only the shared driver flags.
    const linkDriverFlags=flags.filter(flag=>flag!=="-mllvm" && flag!=="-wasm-use-legacy-eh=false");
    execFileSync(compiler,[...linkDriverFlags,...linkFlags,...objects,"-o",image],{stdio:"inherit"});
    const bytes=await readFile(image), admittedModule=await admitModule(bytes);
    const after=await fingerprint(resolve(stage,"build-inputs.after.json"));
    assert.equal(after.sha256,before.sha256,"WASM inputs changed during build; candidate was not published");
    const receipt={schema:1,platform:"wasm32",abi:1,wireFormat:"serakki-binary-2",sha256:createHash("sha256").update(bytes).digest("hex"),buildInputSha256:after.sha256,...admittedModule};
    await writeFile(resolve(stage,"artifact.json"),JSON.stringify(receipt,null,2)+"\n");
    for(const name of ["serakki-engine.wasm","artifact.json","build-inputs.before.json","build-inputs.after.json"])
      await rename(resolve(stage,name),resolve(output,name));
    console.log(JSON.stringify(receipt));
    }
  } finally {
    if(ownsOutput) { await rm(stage,{recursive:true,force:true}); await rm(lock,{recursive:true,force:true}); }
    await rm(setupLock,{recursive:true,force:true});
  }
}
JS
)
