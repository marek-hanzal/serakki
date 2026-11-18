includes("../engine/xmake.lua")

target("engine")
    set_targetdir("$(builddir)/lib")
target_end()

target("engine-addon")
    add_rules("serakki.native")
    set_kind(is_plat("windows") and "shared" or "binary")
    set_filename("serakki-engine.node")
    set_targetdir(get_config("artifacts"))
    add_deps("engine")
    add_files("src/addon.cpp")
    if not is_plat("windows") then add_sysincludedirs(get_config("headers")) end
    if is_plat("windows") then
        add_files(path.join(get_config("native_sdk"), "node-gyp/src/win_delay_load_hook.cc"), {cxflags = {"/w", '/DHOST_BINARY="node.exe"'}})
        add_shflags("/pdb:" .. path.join(get_config("artifacts"), "serakki-engine.pdb"), "/DELAYLOAD:node.exe", path.join(get_config("native_sdk"), "electron/node.lib"), {force = true})
        add_syslinks("delayimp")
    else
        add_ldflags("-bundle", "-undefined", "dynamic_lookup", {force = true})
    end
target_end()
