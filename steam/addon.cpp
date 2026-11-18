#define NAPI_VERSION 8
#include <node_api.h>
#include <steam/steam_api.h>
#include <steam/steam_api_flat.h>
#include <cstring>
#include <memory>
#include <stdexcept>
#include <string>
#ifdef _WIN32
#include <windows.h>
#else
#include <dlfcn.h>
extern "C" void* serakki_overlay_attach(void*);
extern "C" void serakki_overlay_detach(void*);
#endif

namespace {
struct Steam {
    void* library = nullptr;
    bool initialized = false;
    HSteamPipe pipe = 0;
#define STEAM_SYMBOL(name) decltype(&name) name = nullptr
    STEAM_SYMBOL(SteamAPI_InitFlat);
    STEAM_SYMBOL(SteamAPI_Shutdown);
    STEAM_SYMBOL(SteamAPI_ManualDispatch_Init);
    STEAM_SYMBOL(SteamAPI_GetHSteamPipe);
    STEAM_SYMBOL(SteamAPI_ManualDispatch_RunFrame);
    STEAM_SYMBOL(SteamAPI_ManualDispatch_GetNextCallback);
    STEAM_SYMBOL(SteamAPI_ManualDispatch_FreeLastCallback);
    STEAM_SYMBOL(SteamAPI_IsSteamRunning);
    STEAM_SYMBOL(SteamAPI_SteamUser_v023);
    STEAM_SYMBOL(SteamAPI_SteamFriends_v018);
    STEAM_SYMBOL(SteamAPI_SteamUtils_v011);
    STEAM_SYMBOL(SteamAPI_ISteamUser_GetSteamID);
    STEAM_SYMBOL(SteamAPI_ISteamFriends_GetPersonaName);
    STEAM_SYMBOL(SteamAPI_ISteamUtils_IsOverlayEnabled);
    STEAM_SYMBOL(SteamAPI_ISteamUtils_BOverlayNeedsPresent);
    STEAM_SYMBOL(SteamAPI_ISteamFriends_ActivateGameOverlay);
    STEAM_SYMBOL(SteamAPI_ISteamFriends_ActivateGameOverlayToStore);
    STEAM_SYMBOL(SteamAPI_ISteamFriends_ActivateGameOverlayToWebPage);
#undef STEAM_SYMBOL
    void shutdown() {
        if (!initialized) return;
        initialized = false;
        pipe = 0;
        SteamAPI_Shutdown();
    }
    ~Steam() {
        shutdown();
        if (!library) return;
#ifdef _WIN32
        FreeLibrary(static_cast<HMODULE>(library));
#else
        dlclose(library);
#endif
    }
};
struct State { std::shared_ptr<Steam> steam; };

void check(napi_status status) {
    if (status != napi_ok) throw std::runtime_error("Steam Node-API operation failed.");
}
napi_value string(napi_env env, const char* value) {
    napi_value result;
    check(napi_create_string_utf8(env, value, NAPI_AUTO_LENGTH, &result));
    return result;
}
std::string string(napi_env env, napi_value value) {
    size_t size = 0;
    check(napi_get_value_string_utf8(env, value, nullptr, 0, &size));
    std::string result(size + 1, '\0');
    check(napi_get_value_string_utf8(env, value, result.data(), result.size(), &size));
    result.resize(size);
    return result;
}
napi_value boolean(napi_env env, bool value) {
    napi_value result;
    check(napi_get_boolean(env, value, &result));
    return result;
}

// Every SDK pointer stays in this main-process addon. JS owns only copied values.
template <auto Operation>
napi_value invoke(napi_env env, napi_callback_info info) {
    try {
        void* data;
        check(napi_get_instance_data(env, &data));
        auto* state = static_cast<State*>(data);
        napi_value args[2]{};
        size_t count = 2;
        check(napi_get_cb_info(env, info, &count, args, nullptr, nullptr));
        return Operation(env, *state, args, count);
    } catch (const std::exception& error) {
        bool pending = false;
        napi_is_exception_pending(env, &pending);
        if (!pending) napi_throw_error(env, nullptr, error.what());
        return nullptr;
    }
}
Steam& current(State& state) {
    if (!state.steam || !state.steam->initialized) throw std::runtime_error("Steam is closed.");
    return *state.steam;
}
napi_value open(napi_env env, State& state, napi_value* args, size_t count) {
    if (count != 1 || state.steam) throw std::runtime_error("Expected one unopened Steam library.");
    auto steam = std::make_unique<Steam>();
    const auto path = string(env, args[0]);
#ifdef _WIN32
    const int size = MultiByteToWideChar(CP_UTF8, MB_ERR_INVALID_CHARS, path.c_str(), -1, nullptr, 0);
    if (!size) throw std::runtime_error("Invalid Steam library path.");
    std::wstring wide(static_cast<size_t>(size), L'\0');
    MultiByteToWideChar(CP_UTF8, MB_ERR_INVALID_CHARS, path.c_str(), -1, wide.data(), size);
    steam->library = LoadLibraryExW(wide.c_str(), nullptr, LOAD_WITH_ALTERED_SEARCH_PATH);
    const auto symbol = [&](const char* name) -> void* { return reinterpret_cast<void*>(GetProcAddress(static_cast<HMODULE>(steam->library), name)); };
#else
    steam->library = dlopen(path.c_str(), RTLD_NOW | RTLD_LOCAL);
    const auto symbol = [&](const char* name) { return dlsym(steam->library, name); };
#endif
    if (!steam->library) throw std::runtime_error("Could not load the Steam library.");
#define LOAD(name) steam->name = reinterpret_cast<decltype(steam->name)>(symbol(#name)); if (!steam->name) throw std::runtime_error("Missing Steam symbol: " #name)
    LOAD(SteamAPI_InitFlat); LOAD(SteamAPI_Shutdown);
    LOAD(SteamAPI_ManualDispatch_Init); LOAD(SteamAPI_GetHSteamPipe);
    LOAD(SteamAPI_ManualDispatch_RunFrame); LOAD(SteamAPI_ManualDispatch_GetNextCallback); LOAD(SteamAPI_ManualDispatch_FreeLastCallback);
    LOAD(SteamAPI_IsSteamRunning); LOAD(SteamAPI_SteamUser_v023); LOAD(SteamAPI_SteamFriends_v018); LOAD(SteamAPI_SteamUtils_v011);
    LOAD(SteamAPI_ISteamUser_GetSteamID); LOAD(SteamAPI_ISteamFriends_GetPersonaName);
    LOAD(SteamAPI_ISteamUtils_IsOverlayEnabled); LOAD(SteamAPI_ISteamUtils_BOverlayNeedsPresent);
    LOAD(SteamAPI_ISteamFriends_ActivateGameOverlay); LOAD(SteamAPI_ISteamFriends_ActivateGameOverlayToStore); LOAD(SteamAPI_ISteamFriends_ActivateGameOverlayToWebPage);
#undef LOAD
    state.steam = std::move(steam);
    return nullptr;
}
napi_value init(napi_env, State& state, napi_value*, size_t) {
    if (!state.steam || state.steam->initialized) throw std::runtime_error("Steam was already initialized or closed.");
    auto& steam = *state.steam;
    SteamErrMsg error{};
    if (steam.SteamAPI_InitFlat(&error) != k_ESteamAPIInitResult_OK) throw std::runtime_error(error[0] ? error : "Steam initialization failed.");
    steam.initialized = true;
    steam.SteamAPI_ManualDispatch_Init();
    steam.pipe = steam.SteamAPI_GetHSteamPipe();
    if (steam.pipe <= 0) { steam.shutdown(); throw std::runtime_error("Invalid Steam pipe."); }
    return nullptr;
}
napi_value stop_steam(napi_env, State& state, napi_value*, size_t) {
    if (state.steam) state.steam->shutdown();
    return nullptr;
}
napi_value close_steam(napi_env, State& state, napi_value*, size_t) {
    if (state.steam) state.steam->shutdown();
    state.steam.reset();
    return nullptr;
}
napi_value identity(napi_env env, State& state, napi_value*, size_t) {
    auto& steam = current(state);
    if (!steam.SteamAPI_IsSteamRunning()) return nullptr;
    auto* user = steam.SteamAPI_SteamUser_v023();
    auto* friends = steam.SteamAPI_SteamFriends_v018();
    if (!user || !friends) throw std::runtime_error("Steam identity interfaces are unavailable.");
    const auto id = steam.SteamAPI_ISteamUser_GetSteamID(user);
    const auto* name = steam.SteamAPI_ISteamFriends_GetPersonaName(friends);
    if (!id || !name) throw std::runtime_error("Steam returned an invalid identity.");
    napi_value result, value;
    check(napi_create_object(env, &result));
    check(napi_create_bigint_uint64(env, id, &value));
    check(napi_set_named_property(env, result, "id", value));
    check(napi_set_named_property(env, result, "name", string(env, name)));
    return result;
}
napi_value enabled(napi_env env, State& state, napi_value*, size_t) {
    auto& steam = current(state);
    auto* utils = steam.SteamAPI_SteamUtils_v011();
    return boolean(env, steam.SteamAPI_IsSteamRunning() && utils && steam.SteamAPI_ISteamUtils_IsOverlayEnabled(utils));
}
napi_value present(napi_env env, State& state, napi_value*, size_t) {
    auto& steam = current(state);
    auto* utils = steam.SteamAPI_SteamUtils_v011();
    return boolean(env, utils && steam.SteamAPI_ISteamUtils_BOverlayNeedsPresent(utils));
}
napi_value activate(napi_env env, State& state, napi_value* args, size_t count) {
    if (count != 2) throw std::runtime_error("Expected overlay destination and App ID.");
    auto& steam = current(state);
    auto* friends = steam.SteamAPI_SteamFriends_v018();
    if (!friends) throw std::runtime_error("Steam friends interface is unavailable.");
    const auto destination = string(env, args[0]);
    uint32_t app_id;
    check(napi_get_value_uint32(env, args[1], &app_id));
    if (destination == "friends") steam.SteamAPI_ISteamFriends_ActivateGameOverlay(friends, "Friends");
    else if (destination == "store") steam.SteamAPI_ISteamFriends_ActivateGameOverlayToStore(friends, app_id, k_EOverlayToStoreFlag_None);
    else if (destination == "community") steam.SteamAPI_ISteamFriends_ActivateGameOverlayToWebPage(friends, ("https://steamcommunity.com/app/" + std::to_string(app_id)).c_str(), k_EActivateGameOverlayToWebPageMode_Default);
    else throw std::runtime_error("Unknown Steam overlay destination.");
    return nullptr;
}
napi_value dispatch(napi_env env, State& state, napi_value* args, size_t count) {
    if (count != 1) throw std::runtime_error("Expected an overlay callback.");
    const auto retained = state.steam;
    auto& steam = current(state);
    steam.SteamAPI_ManualDispatch_RunFrame(steam.pipe);
    CallbackMsg_t message{};
    while (steam.SteamAPI_ManualDispatch_GetNextCallback(steam.pipe, &message)) {
        const bool overlay = message.m_iCallback == GameOverlayActivated_t::k_iCallback;
        const bool valid = !overlay || (message.m_pubParam && message.m_cubParam >= static_cast<int>(sizeof(GameOverlayActivated_t)) && message.m_pubParam[0] <= 1);
        const bool active = overlay && valid && message.m_pubParam[0] == 1;
        // Free the borrowed payload before JS can throw, close the scope or reenter Steam.
        steam.SteamAPI_ManualDispatch_FreeLastCallback(steam.pipe);
        if (!valid) throw std::runtime_error("Invalid Steam overlay callback.");
        if (!overlay) continue;
        napi_value receiver, result, value = boolean(env, active);
        check(napi_get_undefined(env, &receiver));
        check(napi_call_function(env, receiver, args[0], 1, &value, &result));
        if (!state.steam || state.steam.get() != &steam || !steam.initialized) break;
    }
    return nullptr;
}
#ifndef _WIN32
struct Surface {
    void* view = nullptr;
    void detach() {
        if (view) { serakki_overlay_detach(view); view = nullptr; }
    }
    ~Surface() { detach(); }
};
napi_value attach(napi_env env, State&, napi_value* args, size_t count) {
    if (count != 1) throw std::runtime_error("Expected the Electron native window handle.");
    void* buffer;
    size_t size;
    check(napi_get_buffer_info(env, args[0], &buffer, &size));
    if (size != sizeof(void*)) throw std::runtime_error("Invalid native window handle.");
    void* parent;
    std::memcpy(&parent, buffer, sizeof(parent));
    auto surface = std::make_unique<Surface>();
    surface->view = serakki_overlay_attach(parent);
    if (!surface->view) throw std::runtime_error("Metal overlay surface initialization failed.");
    napi_value result;
    check(napi_create_function(env, "detachFn", NAPI_AUTO_LENGTH, [](napi_env e, napi_callback_info info) -> napi_value {
        void* data;
        napi_get_cb_info(e, info, nullptr, nullptr, nullptr, &data);
        static_cast<Surface*>(data)->detach();
        return nullptr;
    }, surface.get(), &result));
    check(napi_add_finalizer(env, result, surface.get(), [](napi_env, void* data, void*) {
        delete static_cast<Surface*>(data);
    }, nullptr, nullptr));
    surface.release();
    return result;
}
#endif
}

NAPI_MODULE_INIT() {
    auto state = std::make_unique<State>();
    check(napi_set_instance_data(env, state.get(), [](napi_env, void* data, void*) { delete static_cast<State*>(data); }, nullptr));
    state.release();
#define EXPORT(name, operation) { name, nullptr, invoke<operation>, nullptr, nullptr, nullptr, napi_default, nullptr }
    const napi_property_descriptor properties[] = {
        EXPORT("openFn", open), EXPORT("initFn", init), EXPORT("shutdownFn", stop_steam), EXPORT("closeFn", close_steam),
        EXPORT("identityFn", identity), EXPORT("enabledFn", enabled), EXPORT("presentFn", present),
        EXPORT("activateFn", activate), EXPORT("dispatchFn", dispatch),
#ifndef _WIN32
        EXPORT("attachFn", attach),
#endif
    };
#undef EXPORT
    check(napi_define_properties(env, exports, sizeof(properties) / sizeof(properties[0]), properties));
    return exports;
}
