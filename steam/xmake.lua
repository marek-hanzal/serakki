includes("../engine/xmake.lua")

target("steam")
    add_rules("serakki.native")
    set_kind(is_plat("windows") and "shared" or "binary")
    set_filename("serakki-steam.node")
    set_targetdir(get_config("artifacts"))
    add_files("addon.cpp")
    add_sysincludedirs("../.steam/sdk/public")
    add_sysincludedirs(get_config("headers"))
    if is_plat("windows") then
        add_files(path.join(get_config("native_sdk"), "node-gyp/src/win_delay_load_hook.cc"), {cxflags = {"/w", '/DHOST_BINARY="node.exe"'}})
        add_shflags("/DELAYLOAD:node.exe", path.join(get_config("native_sdk"), "electron/node.lib"), {force = true})
        add_syslinks("delayimp")
    else
        add_files("overlay.m", {mflags = {"-fobjc-arc", "-mmacosx-version-min=14.0"}})
        add_mflags("-isysroot", get_config("native_sdk"), {force = true})
        add_frameworks("Cocoa", "MetalKit", "Metal")
        add_ldflags("-bundle", "-undefined", "dynamic_lookup", {force = true})
    end
target_end()
