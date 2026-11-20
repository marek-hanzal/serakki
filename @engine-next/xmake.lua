set_xmakever("3.1.2")
set_project("serakki-engine-next")
set_languages("cxx23")
set_allowedplats("macosx", "windows")
set_allowedarchs("macosx|arm64", "windows|x64")

-- Internal invariant checks: asserts, the world inspector after every command and
-- rollback verification. Tests, parity and fuzzing build with it; release never does.
option("checked")
    set_default(false)
    set_showmenu(true)
    set_description("Enable internal invariant checks (SK_CHECKED).")
option_end()

if is_plat("windows") then
    set_toolchains("llvm")
    set_runtimes("MT")
    add_requires("boost 1.92.0", {host = true, configs = {toolchains = "xcode", header_only = true, filesystem = false}})
else
    set_toolchains("xcode", {target_minver = "14.0"})
    add_requires("boost 1.92.0", {configs = {cmake = false, filesystem = false}})
end
add_rules("mode.release", "mode.debug")
set_policy("build.release.strip", false)
-- Kernel model: no exceptions or RTTI; gameplay arithmetic never contracts.
add_cxxflags("-ffp-contract=off", "-fno-omit-frame-pointer", "-fno-exceptions", "-fno-rtti")
add_defines("BOOST_NO_EXCEPTIONS", "BOOST_NO_RTTI", "BOOST_NO_TYPEID")
if has_config("checked") then
    add_defines("SK_CHECKED")
end

target("engine-next")
    set_kind("static")
    add_files("src/**.cpp")
    add_includedirs("src", {public = true})
    add_packages("boost", {public = true})

target("engine-next-tests")
    set_kind("binary")
    set_default(false)
    add_deps("engine-next")
    add_files("test/**.cpp")
    add_includedirs("test")
    add_tests("kernel")

target("protocol-export")
    set_kind("binary")
    set_default(false)
    add_deps("engine-next")
    add_files("bin/protocol_export.cpp")
