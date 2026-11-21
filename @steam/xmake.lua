set_xmakever("3.1.2")
set_project("serakki-steam")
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

target("serakki-steam")
    add_files("src/steam.cpp")
    add_sysincludedirs("$(env STEAM_SDK_PATH)/public")
    add_packages("node-api-headers")
    if is_plat("windows") then
        set_kind("shared")
        set_filename("serakki-steam.node")
        add_files(".out/windows-node/win_delay_load_hook.cc")
        add_defines("BUILDING_NODE_EXTENSION", 'HOST_BINARY="node.exe"')
        add_linkdirs(".out/windows-node")
        add_links("node")
        add_syslinks("delayimp")
        add_shflags("-Wl,/DELAYLOAD:node.exe", {force = true})
        if is_host("windows") then
            add_shflags("-fuse-ld=lld", {force = true})
        end
    else
        add_rules("nodejs.module")
        add_files("src/overlay.m")
        add_mflags("-fobjc-arc")
        add_frameworks("Cocoa", "MetalKit", "Metal")
    end
