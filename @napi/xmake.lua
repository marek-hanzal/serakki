set_xmakever("3.1.2")
includes("../@engine")
if is_plat("macosx") then
    includes("../@engine-next")
end
set_project("serakki-napi")
set_languages("cxx23")
set_allowedplats("macosx", "windows")
set_allowedarchs("macosx|arm64", "windows|x64")
if is_plat("windows") then
    set_toolchains("llvm")
    set_runtimes("MT")
else
    set_toolchains("xcode", {target_minver = "14.0"})
end
add_rules("mode.release", "mode.debug")
set_policy("build.release.strip", false)
add_requires("node-api-headers 1.9.0")

target("serakki-engine")
    add_deps("engine")
    add_files("src/napi.cpp")
    add_packages("node-api-headers")
    if is_plat("windows") then
        -- Node-API exports its entrypoints; nodejs.module passes MSVC linker flags to clang++.
        set_kind("shared")
        set_filename("serakki-engine.node")
        add_files(".out/windows-node/win_delay_load_hook.cc")
        add_defines("BUILDING_NODE_EXTENSION", 'HOST_BINARY="node.exe"')
        add_linkdirs(".out/windows-node")
        add_links("node")
        add_syslinks("delayimp")
        add_shflags("-Wl,/DELAYLOAD:node.exe", {force = true})
    else
        add_rules("nodejs.module")
    end

if is_plat("macosx") then
    target("serakki-engine-next")
        set_default(false)
        add_deps("engine-next")
        add_files("src/napi_next.cpp")
        add_packages("node-api-headers")
        add_rules("nodejs.module")
end
