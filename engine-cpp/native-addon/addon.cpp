#define NAPI_VERSION 8
#include <node_api.h>

#include "game_json/service/json_output.hpp"
#include "game_runtime/error/engine_error.hpp"
#include "game_worker/service/engine.hpp"

#include <array>
#include <chrono>
#include <cmath>
#include <limits>
#include <memory>
#include <stdexcept>
#include <string>
#include <string_view>
#include <utility>

namespace {

using serakki::Engine;
using serakki::EngineError;
using serakki::JsonOutput;
using Json = nlohmann::ordered_json;

constexpr napi_type_tag engine_tag{0x3d091eec96824a5bULL, 0x988d6f2ddbc527c1ULL};

struct NativeInstance {
    std::unique_ptr<Engine> engine;
    JsonOutput output;
    Engine &live() {
        if (!engine)
            throw std::runtime_error("Engine has been released");
        return *engine;
    }
};
struct AddonState {
    napi_ref constructor = nullptr;
    // A factory ticket never owns an Engine through an untrusted external pointer.
    // The synchronous native constructor consumes this environment-owned value.
    std::unique_ptr<Engine> pending_factory;
};
class PendingException final : public std::exception {
  public:
    [[nodiscard]] const char *what() const noexcept override {
        return "A JavaScript exception is pending";
    }
};

void checked(napi_env env, napi_status status) {
    if (status == napi_ok)
        return;
    bool pending = status == napi_pending_exception;
    if (!pending)
        static_cast<void>(napi_is_exception_pending(env, &pending));
    if (pending)
        throw PendingException{};
    const napi_extended_error_info *info = nullptr;
    static_cast<void>(napi_get_last_error_info(env, &info));
    throw std::runtime_error(info && info->error_message ? info->error_message
                                                         : "Node-API call failed");
}
[[noreturn]] void type_error(napi_env env, const char *message) {
    checked(env, napi_throw_type_error(env, nullptr, message));
    throw PendingException{};
}
template <typename Operation> napi_value boundary(napi_env env, Operation operation) noexcept {
    try {
        return operation();
    } catch (const PendingException &) {
        return nullptr;
    } catch (const EngineError &error) {
        try {
            JsonOutput output;
            output.value(error.wire());
            // The constructor-error API accepts a C string, unlike normal NAPI
            // output with an explicit byte length. This cold owner supplies it.
            const std::string source(output.view());
            static_cast<void>(napi_throw_error(env, nullptr, source.c_str()));
        } catch (...) {
            static_cast<void>(napi_throw_error(env, nullptr, error.what()));
        }
    } catch (const std::exception &error) {
        static_cast<void>(napi_throw_error(env, nullptr, error.what()));
    } catch (...) {
        static_cast<void>(napi_throw_error(env, nullptr, "Unknown native C++ engine failure"));
    }
    return nullptr;
}

struct Call {
    explicit Call(napi_env env, napi_callback_info info) {
        count = arguments.size();
        checked(env, napi_get_cb_info(env, info, &count, arguments.data(), &receiver, nullptr));
    }
    std::array<napi_value, 3> arguments{};
    std::size_t count = 0;
    napi_value receiver = nullptr;
};
std::string string_argument(napi_env env, const Call &call, std::size_t index) {
    if (index >= call.count || index >= call.arguments.size())
        type_error(env, "NativeEngine requires a primitive string argument");
    napi_valuetype type;
    checked(env, napi_typeof(env, call.arguments[index], &type));
    if (type != napi_string)
        type_error(env, "NativeEngine requires a primitive string argument");
    std::size_t size = 0;
    checked(env, napi_get_value_string_utf8(env, call.arguments[index], nullptr, 0, &size));
    if (size == std::numeric_limits<std::size_t>::max())
        throw std::length_error("NativeEngine string is too large");
    std::string result(size, '\0');
    std::size_t written = 0;
    checked(env, napi_get_value_string_utf8(env, call.arguments[index], result.data(), size + 1,
                                            &written));
    if (written != size)
        throw std::logic_error("Node-API string length changed during admission");
    return result;
}
napi_value js_string(napi_env env, std::string_view source) {
    napi_value result;
    checked(env, napi_create_string_utf8(env, source.data(), source.size(), &result));
    return result;
}
napi_value finish_output(napi_env env, JsonOutput &output) {
    const auto result = js_string(env, output.view());
    output.complete();
    return result;
}
AddonState &addon(napi_env env) {
    void *data = nullptr;
    checked(env, napi_get_instance_data(env, &data));
    if (!data)
        throw std::logic_error("NativeEngine environment has been released");
    return *static_cast<AddonState *>(data);
}
NativeInstance &instance(napi_env env, napi_value receiver) {
    bool valid = false;
    const auto tagged = napi_check_object_type_tag(env, receiver, &engine_tag, &valid);
    if (tagged != napi_ok || !valid)
        type_error(env, "Invalid NativeEngine receiver");
    void *data = nullptr;
    checked(env, napi_unwrap(env, receiver, &data));
    if (!data)
        type_error(env, "Invalid NativeEngine receiver");
    return *static_cast<NativeInstance *>(data);
}

struct Options {
    serakki::ProfileLevel profile = serakki::ProfileLevel::off;
    std::size_t trace_capacity = 0;
};
Options options(napi_env env, const Call &call, std::size_t index) {
    if (index >= call.count)
        return {};
    napi_valuetype type;
    checked(env, napi_typeof(env, call.arguments[index], &type));
    if (type == napi_undefined)
        return {};
    const auto source = string_argument(env, call, index);
    Json value;
    try {
        value = Json::parse(source);
    } catch (const Json::exception &) {
        throw EngineError(serakki::ErrorCode::invalid_message,
                          "Diagnostics options must be valid JSON.");
    }
    auto invalid = []() -> void {
        throw EngineError(serakki::ErrorCode::invalid_message,
                          "Diagnostics options require profile off/aggregate/trace and a safe "
                          "nonnegative traceCapacity.");
    };
    if (!value.is_object())
        invalid();
    Options result;
    for (const auto &[key, setting] : value.items()) {
        if (key == "profile") {
            if (!setting.is_string())
                invalid();
            if (setting == "off")
                result.profile = serakki::ProfileLevel::off;
            else if (setting == "aggregate")
                result.profile = serakki::ProfileLevel::aggregate;
            else if (setting == "trace")
                result.profile = serakki::ProfileLevel::trace;
            else
                invalid();
        } else if (key == "traceCapacity") {
            if (!setting.is_number())
                invalid();
            const auto count = setting.get<double>();
            constexpr auto maximum_capacity =
                std::numeric_limits<std::size_t>::max() / sizeof(serakki::ProfileRecord);
            if (!std::isfinite(count) || count < 0 || count > 9'007'199'254'740'991.0 ||
                std::floor(count) != count || count > static_cast<double>(maximum_capacity))
                invalid();
            result.trace_capacity = static_cast<std::size_t>(count);
        } else
            invalid();
    }
    return result;
}

void NAPI_CDECL finalize_instance(napi_env, void *data, void *) noexcept {
    delete static_cast<NativeInstance *>(data);
}
void NAPI_CDECL finalize_addon(napi_env env, void *data, void *) noexcept {
    auto *state = static_cast<AddonState *>(data);
    if (state->constructor)
        static_cast<void>(napi_delete_reference(env, state->constructor));
    delete state;
}

napi_value NAPI_CDECL construct(napi_env env, napi_callback_info info) noexcept {
    return boundary(env, [&] {
        const Call call{env, info};
        napi_value target = nullptr;
        checked(env, napi_get_new_target(env, info, &target));
        if (!target)
            type_error(env, "NativeEngine must be constructed with new");
        auto &state = addon(env);
        auto native = std::make_unique<NativeInstance>();
        napi_valuetype type = napi_undefined;
        if (call.count != 0)
            checked(env, napi_typeof(env, call.arguments[0], &type));
        if (type == napi_external) {
            void *ticket = nullptr;
            checked(env, napi_get_value_external(env, call.arguments[0], &ticket));
            // Compare before touching any external pointer. Only the active native
            // factory can transfer its own Engine; foreign externals remain inputs.
            if (!state.pending_factory || ticket != state.pending_factory.get())
                type_error(env, "NativeEngine requires a primitive string argument");
            native->engine = std::move(state.pending_factory);
        } else {
            const auto source = string_argument(env, call, 0);
            const auto diagnostics = options(env, call, 1);
            native->engine = Engine::from_bootstrap_json(source, diagnostics.profile,
                                                         diagnostics.trace_capacity);
        }
        checked(env, napi_type_tag_object(env, call.receiver, &engine_tag));
        checked(env,
                napi_wrap(env, call.receiver, native.get(), finalize_instance, nullptr, nullptr));
        [[maybe_unused]] auto *const attached_native = native.release();
        return call.receiver;
    });
}
napi_value NAPI_CDECL from_session(napi_env env, napi_callback_info info) noexcept {
    return boundary(env, [&] {
        const Call call{env, info};
        const auto source = string_argument(env, call, 0);
        const auto identities = string_argument(env, call, 1);
        const auto diagnostics = options(env, call, 2);
        auto &state = addon(env);
        if (state.pending_factory)
            throw std::logic_error("NativeEngine factory calls cannot overlap");
        state.pending_factory = Engine::from_session_json(source, identities, diagnostics.profile,
                                                          diagnostics.trace_capacity);
        try {
            napi_value constructor, ticket, result;
            checked(env, napi_get_reference_value(env, state.constructor, &constructor));
            checked(env, napi_create_external(env, state.pending_factory.get(), nullptr, nullptr,
                                              &ticket));
            checked(env, napi_new_instance(env, constructor, 1, &ticket, &result));
            state.pending_factory.reset();
            return result;
        } catch (...) {
            state.pending_factory.reset();
            throw;
        }
    });
}
napi_value NAPI_CDECL bootstrap_json(napi_env env, napi_callback_info info) noexcept {
    return boundary(env, [&] {
        const Call call{env, info};
        auto &native = instance(env, call.receiver);
        const auto applied = native.live().take_bootstrap();
        native.output.begin();
        serakki::append_applied(native.output, applied);
        return finish_output(env, native.output);
    });
}
napi_value NAPI_CDECL apply_json(napi_env env, napi_callback_info info) noexcept {
    return boundary(env, [&] {
        const Call call{env, info};
        const auto source = string_argument(env, call, 0);
        auto &native = instance(env, call.receiver);
        const auto applied = native.live().apply(source);
        native.output.begin();
        serakki::append_applied(native.output, applied);
        return finish_output(env, native.output);
    });
}
napi_value NAPI_CDECL apply_measured_json(napi_env env, napi_callback_info info) noexcept {
    return boundary(env, [&] {
        const Call call{env, info};
        const auto source = string_argument(env, call, 0);
        auto &native = instance(env, call.receiver);
        auto &engine = native.live();
        const auto start = std::chrono::steady_clock::now();
        const auto applied = engine.apply(source);
        const auto core_ms =
            std::chrono::duration<double, std::milli>(std::chrono::steady_clock::now() - start)
                .count();
        native.output.begin();
        native.output.raw("{\"coreMs\":");
        native.output.number(core_ms);
        native.output.raw(",\"applied\":");
        serakki::append_applied(native.output, applied);
        native.output.character('}');
        return finish_output(env, native.output);
    });
}
napi_value NAPI_CDECL apply_recorded_json(napi_env env, napi_callback_info info) noexcept {
    return boundary(env, [&] {
        const Call call{env, info};
        const auto source = string_argument(env, call, 0);
        const auto identity_source = string_argument(env, call, 1);
        auto &native = instance(env, call.receiver);
        auto &engine = native.live();
        const auto identities = engine.read_identities(identity_source);
        const auto applied = engine.apply_recorded(source, identities);
        native.output.begin();
        serakki::append_applied(native.output, applied);
        return finish_output(env, native.output);
    });
}
napi_value NAPI_CDECL apply_recorded_measured_json(napi_env env, napi_callback_info info) noexcept {
    return boundary(env, [&] {
        const Call call{env, info};
        const auto source = string_argument(env, call, 0);
        const auto identity_source = string_argument(env, call, 1);
        auto &native = instance(env, call.receiver);
        auto &engine = native.live();
        const auto identities = engine.read_identities(identity_source);
        const auto start = std::chrono::steady_clock::now();
        const auto applied = engine.apply_recorded(source, identities);
        const auto recorded_ms =
            std::chrono::duration<double, std::milli>(std::chrono::steady_clock::now() - start)
                .count();
        native.output.begin();
        serakki::append_applied(native.output, applied);
        const auto encoded = js_string(env, native.output.view());
        napi_value result, elapsed;
        checked(env, napi_create_object(env, &result));
        checked(env, napi_create_double(env, recorded_ms, &elapsed));
        checked(env, napi_set_named_property(env, result, "source", encoded));
        checked(env, napi_set_named_property(env, result, "recordedApplyMs", elapsed));
        native.output.complete();
        return result;
    });
}
napi_value NAPI_CDECL checkpoint_json(napi_env env, napi_callback_info info) noexcept {
    return boundary(env, [&] {
        const Call call{env, info};
        auto &native = instance(env, call.receiver);
        auto &engine = native.live();
        native.output.begin();
        engine.append_checkpoint(native.output);
        return finish_output(env, native.output);
    });
}
napi_value NAPI_CDECL diagnostics_json(napi_env env, napi_callback_info info) noexcept {
    return boundary(env, [&] {
        const Call call{env, info};
        auto &native = instance(env, call.receiver);
        const auto last = native.output.last_completed();
        auto value = native.live().diagnostics();
        value["output"] = {{"lastCompletedBytes", last.bytes},
                           {"lastCompletedCapacity", last.capacity},
                           {"lastCompletedGrowths", last.growths}};
        native.output.begin();
        native.output.value(value);
        return finish_output(env, native.output);
    });
}
napi_value NAPI_CDECL release(napi_env env, napi_callback_info info) noexcept {
    return boundary(env, [&] {
        const Call call{env, info};
        auto &native = instance(env, call.receiver);
        native.engine.reset();
        native.output.release();
        napi_value result;
        checked(env, napi_get_undefined(env, &result));
        return result;
    });
}
napi_value initialize(napi_env env, napi_value exports) noexcept {
    return boundary(env, [&] {
        constexpr napi_property_descriptor methods[]{
            {"fromSession", nullptr, from_session, nullptr, nullptr, nullptr, napi_static, nullptr},
            {"bootstrap_json", nullptr, bootstrap_json, nullptr, nullptr, nullptr,
             napi_default_method, nullptr},
            {"apply_json", nullptr, apply_json, nullptr, nullptr, nullptr, napi_default_method,
             nullptr},
            {"apply_measured_json", nullptr, apply_measured_json, nullptr, nullptr, nullptr,
             napi_default_method, nullptr},
            {"apply_recorded_json", nullptr, apply_recorded_json, nullptr, nullptr, nullptr,
             napi_default_method, nullptr},
            {"apply_recorded_measured_json", nullptr, apply_recorded_measured_json, nullptr,
             nullptr, nullptr, napi_default_method, nullptr},
            {"checkpoint_json", nullptr, checkpoint_json, nullptr, nullptr, nullptr,
             napi_default_method, nullptr},
            {"diagnostics_json", nullptr, diagnostics_json, nullptr, nullptr, nullptr,
             napi_default_method, nullptr},
            {"free", nullptr, release, nullptr, nullptr, nullptr, napi_default_method, nullptr}};
        auto state = std::make_unique<AddonState>();
        napi_value constructor;
        checked(env, napi_define_class(env, "NativeEngine", NAPI_AUTO_LENGTH, construct, nullptr,
                                       std::size(methods), methods, &constructor));
        checked(env, napi_create_reference(env, constructor, 1, &state->constructor));
        const auto attached = napi_set_instance_data(env, state.get(), finalize_addon, nullptr);
        if (attached != napi_ok) {
            static_cast<void>(napi_delete_reference(env, state->constructor));
            checked(env, attached);
        }
        [[maybe_unused]] auto *const attached_state = state.release();
        checked(env, napi_set_named_property(env, exports, "NativeEngine", constructor));
        return exports;
    });
}
} // namespace

NAPI_MODULE(serakki_engine_cpp, initialize)
