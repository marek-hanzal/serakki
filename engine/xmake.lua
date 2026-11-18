set_xmakever("3.1.2")
set_policy("build.ccache", false)
set_strip("none")

for _, name in ipairs({"llvm", "native_sdk", "headers", "artifacts"}) do
    option(name)
        set_showmenu(true)
    option_end()
end
option("lto")
    set_default("thin")
    set_values("thin", "off")
option_end()

local engine = os.scriptdir()
local llvm = get_config("llvm")
local sdk = get_config("native_sdk")
local artifacts = get_config("artifacts")
local windows = is_plat("windows")
local suffix = is_host("windows") and ".exe" or ""

toolchain("serakki")
    set_kind("standalone")
    on_check(function() return true end)
    on_load(function() end)
    set_toolset("cc", (windows and "cl@" or "clang@") .. path.join(llvm, "bin", windows and "clang-cl" .. suffix or "clang"))
    set_toolset("cxx", (windows and "cl@" or "clangxx@") .. path.join(llvm, "bin", windows and "clang-cl" .. suffix or "clang++"))
    set_toolset("ld", (windows and "link@" or "clangxx@") .. path.join(llvm, "bin", windows and "lld-link" .. suffix or "clang++"))
    set_toolset("sh", (windows and "link@" or "clangxx@") .. path.join(llvm, "bin", windows and "lld-link" .. suffix or "clang++"))
    set_toolset("mm", "clang@" .. path.join(llvm, "bin", "clang" .. suffix))
    set_toolset("ar", "llvm_ar@" .. path.join(llvm, "bin", "llvm-ar" .. suffix))
toolchain_end()
local headers = get_config("headers")
local lto = get_config("lto")
local sanitize = is_mode("sanitize")
rule("serakki.native")
    on_load(function(target)
        target:set("strip", "none")
        target:set("toolchains", "serakki")
        target:add("includedirs", path.join(engine, "src"))
        
        if windows then
            target:add("cxflags", "--target=x86_64-pc-windows-msvc", "/EHsc", "/MT", "/O2", "/Oi", "/Ob3", "/DNDEBUG", "/D_ITERATOR_DEBUG_LEVEL=0", "/D_WIN32_WINNT=0x0a00", "/DWINVER=0x0a00", "/Z7", "/Zc:__cplusplus", "/X", "/clang:-std=c++23", "/clang:-fms-compatibility-version=19.44", "/clang:-O3", "/clang:-ffp-contract=off", "/clang:-fno-omit-frame-pointer", {force = true})
            target:add("cxflags", "/W4", "/WX", "/clang:-Wconversion", "/clang:-Wsign-conversion", "/clang:-Wshadow", {force = true})
            for _, directory in ipairs({path.join(sdk, "sysroot/crt/include"), path.join(sdk, "boost/include"), path.join(llvm, "lib/clang/23/include"), headers}) do
                target:add("cxflags", "/imsvc" .. directory, {force = true})
            end
            for _, name in ipairs({"ucrt", "shared", "um", "winrt", "cppwinrt"}) do
                target:add("cxflags", "/imsvc" .. path.join(sdk, "sysroot/sdk/include", name), {force = true})
            end
            target:add("linkdirs", path.join(sdk, "sysroot/crt/lib/x86_64"), path.join(sdk, "sysroot/sdk/lib/um/x86_64"), path.join(sdk, "sysroot/sdk/lib/ucrt/x86_64"))
            target:add("shflags", "/machine:x64", "/Brepro", "/incremental:no", "/opt:ref", "/opt:icf", "/debug:full", "/nxcompat", "/dynamicbase", "/highentropyva", {force = true})
            target:add("syslinks", "libcpmt", "libcmt", "libvcruntime", "libucrt", "oldnames", "kernel32")
            if lto == "thin" then target:add("cxflags", "/clang:-flto=thin", {force = true}) end
        else
            target:add("cxflags", "-std=c++23", "-arch", "arm64", "-mmacosx-version-min=14.0", "-g", "-fPIC", "-fno-omit-frame-pointer", "-ffp-contract=off", "-nostdinc++", {force = true})
            target:add("cxflags", "-isysroot", sdk, {force = true})
            target:add("sysincludedirs", path.join(sdk, "usr/include/c++/v1"), path.join(engine, ".out/dependencies/boost-1.92.0/include"))
            target:add("cxflags", "-Wall", "-Wextra", "-Wpedantic", "-Werror", "-Wconversion", "-Wsign-conversion", "-Wshadow", "-Wnon-virtual-dtor", "-Wold-style-cast", "-Woverloaded-virtual", "-Wnull-dereference", {force = true})
            target:add("ldflags", "-arch", "arm64", "-mmacosx-version-min=14.0", "-isysroot", sdk, "-nostdinc++", {force = true})
            if sanitize then
                target:add("cxflags", "-O1", "-fsanitize=address,undefined", "-fno-sanitize-recover=all", {force = true})
                target:add("ldflags", "-fsanitize=address,undefined", {force = true})
            else
                target:add("cxflags", "-O3", "-DNDEBUG", {force = true})
            end
            if lto == "thin" then
                target:add("cxflags", "-flto=thin", {force = true})
                target:add("ldflags", "-flto=thin", "-Wl,-object_path_lto," .. path.join(artifacts, "lto"), {force = true})
            end
        end
    end)
rule_end()

target("engine")
    add_rules("serakki.native")
    set_kind("static")
    set_basename("serakki-engine")
    set_targetdir(artifacts)
    add_files(path.join(engine, "src/**.cpp"))
target_end()

if not windows then
    target("engine-tests")
        add_rules("serakki.native")
        set_kind("binary")
        set_default(false)
        set_targetdir(artifacts)
        add_deps("engine")
        add_files(path.join(engine, "test/**.cpp"))
    target_end()
end
