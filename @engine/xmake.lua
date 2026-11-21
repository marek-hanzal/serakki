set_xmakever("3.1.2")
set_project("serakki-engine")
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
target("engine")
    set_kind("static")
    add_files("src/**.cpp")
    add_includedirs("src", {public = true})
    add_cxxflags("-ffp-contract=off", "-fno-omit-frame-pointer", "-Wall", "-Wextra", "-Wpedantic", {public = true})
    local native_windows = is_plat("windows") and is_host("windows")
    if native_windows then
        add_shflags("-fuse-ld=lld", {public = true, force = true})
        add_ldflags("-fuse-ld=lld", {public = true, force = true})
    end
    if is_mode("release") then
        add_cxxflags("-O3", "-fno-rtti", "-flto=thin", {public = true})
        -- The standalone linker flag probe does not carry the lld selection.
        add_shflags("-flto=thin", {public = true, force = native_windows})
        add_ldflags("-flto=thin", {public = true, force = native_windows})
    end

target("engine-tests")
    set_kind("binary")
    set_default(false)
    add_deps("engine")
    add_files("test/**.cpp")
    add_tests("unit")
