set_xmakever("3.1.2")
set_project("serakki-engine-neon")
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
add_cxxflags("-ffp-contract=off", "-fno-omit-frame-pointer")
add_cxxflags("-Wall", "-Wextra", "-Wpedantic")

if is_mode("release") then
    add_cxxflags("-O3", "-fno-rtti", "-flto=thin")
    add_shflags("-flto=thin")
    add_ldflags("-flto=thin")
end

add_requires("node-api-headers 1.9.0")

target("engine-neon")
    set_kind("static")
    add_files("src/**.cpp")
    remove_files("src/napi/**.cpp")
    add_includedirs("src", {public = true})

target("serakki-engine-neon")
    add_deps("engine-neon")
    add_files("src/napi/addon.cpp")
    add_packages("node-api-headers")
    if is_plat("macosx") then
        add_rules("nodejs.module")
    else
        set_kind("shared")
        set_filename("serakki-engine-neon.node")
    end

target("engine-neon-tests")
    set_kind("binary")
    set_default(false)
    add_deps("engine-neon")
    add_files("test/**.cpp")
    add_tests("unit")
