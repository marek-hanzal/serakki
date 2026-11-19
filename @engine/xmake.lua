set_xmakever("3.1.2")
set_project("serakki-engine")
set_languages("cxx23")
set_allowedplats("macosx", "windows")
set_allowedarchs("macosx|arm64", "windows|x64")
if is_plat("windows") then
    set_toolchains("llvm")
    set_runtimes("MT")
    -- Only portable Boost headers cross into Windows; their package builds on the Mac host.
    add_requires("boost 1.92.0", {host = true, configs = {toolchains = "xcode", header_only = true, filesystem = false}})
else
    set_toolchains("xcode", {target_minver = "14.0"})
    add_requires("boost 1.92.0", {configs = {cmake = false, filesystem = false}})
end
add_rules("mode.release", "mode.debug")
set_policy("build.release.strip", false)
add_cxxflags("-ffp-contract=off", "-fno-omit-frame-pointer")

target("engine")
    set_kind("static")
    add_files("src/**.cpp")
    add_includedirs("src", {public = true})
    add_packages("boost", {public = true})

target("engine-tests")
    set_kind("binary")
    set_default(false)
    add_deps("engine")
    add_files("test/**.cpp")
    add_tests("ownership")
