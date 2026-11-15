#define NAPI_VERSION 8
#include "game_json/service/json_output.hpp"
#include "game_worker/service/engine.hpp"
#include <array>
#include <chrono>
#include <cstring>
#include <memory>
#include <node_api.h>
#include <stdexcept>

namespace {
using serakki::Engine;
using serakki::EngineError;
using serakki::JsonOutput;
constexpr napi_type_tag engine_tag{0x3d091eec96824a5bULL, 0x988d6f2ddbc527c1ULL};
struct NativeInstance {
    std::unique_ptr<Engine> engine;
    JsonOutput output;
    Engine &live() {
        if (!engine)
            throw std::runtime_error("Engine has been released.");
        return *engine;
    }
};
class PendingException final : public std::exception {
  public:
    const char *what() const noexcept override { return "JavaScript exception pending."; }
};
void checked(napi_env env, napi_status status) {
    if (status == napi_ok)
        return;
    bool pending = status == napi_pending_exception;
    if (!pending)
        static_cast<void>(napi_is_exception_pending(env, &pending));
    if (pending)
        throw PendingException{};
    throw std::runtime_error("Native byte boundary failed.");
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
            const auto wire = error.wire().dump();
            static_cast<void>(napi_throw_error(env, nullptr, wire.c_str()));
        } catch (...) {
            static_cast<void>(napi_throw_error(env, nullptr, "Native command failed."));
        }
    } catch (const std::exception &) {
        static_cast<void>(
            napi_throw_error(env, nullptr, "Native engine rejected input or exhausted resources."));
    } catch (...) {
        static_cast<void>(napi_throw_error(env, nullptr, "Unexpected native engine failure."));
    }
    return nullptr;
}
struct Call {
    Call(napi_env env, napi_callback_info info) {
        count = arguments.size();
        checked(env, napi_get_cb_info(env, info, &count, arguments.data(), &receiver, nullptr));
    }
    std::array<napi_value, 2> arguments{};
    std::size_t count = 0;
    napi_value receiver = nullptr;
};
std::string_view bytes(napi_env env, const Call &call) {
    if (call.count != 1)
        type_error(env, "NativeEngine requires one Uint8Array.");
    bool typed = false;
    checked(env, napi_is_typedarray(env, call.arguments[0], &typed));
    if (!typed)
        type_error(env, "NativeEngine requires Uint8Array.");
    napi_typedarray_type type;
    std::size_t size = 0, offset = 0;
    void *data = nullptr;
    napi_value buffer;
    checked(env, napi_get_typedarray_info(env, call.arguments[0], &type, &size, &data, &buffer,
                                          &offset));
    if (type != napi_uint8_array)
        type_error(env, "NativeEngine requires Uint8Array.");
    bool ordinary_buffer = false;
    checked(env, napi_is_arraybuffer(env, buffer, &ordinary_buffer));
    if (!ordinary_buffer)
        type_error(env, "NativeEngine input requires an ordinary ArrayBuffer.");
    bool detached = false;
    checked(env, napi_is_detached_arraybuffer(env, buffer, &detached));
    if (detached || (!data && size))
        type_error(env, "NativeEngine input buffer is detached.");
    return {size ? static_cast<const char *>(data) : "", size};
}
NativeInstance &instance(napi_env env, napi_value receiver) {
    bool valid = false;
    const auto status = napi_check_object_type_tag(env, receiver, &engine_tag, &valid);
    if (status != napi_ok || !valid)
        type_error(env, "Invalid NativeEngine receiver.");
    void *data = nullptr;
    checked(env, napi_unwrap(env, receiver, &data));
    if (!data)
        type_error(env, "Invalid NativeEngine receiver.");
    return *static_cast<NativeInstance *>(data);
}
napi_value finish_output(napi_env env, JsonOutput &output) {
    // NAPI owns the consumer copy. Producer capacity can be reused immediately
    // after this callback, and every previously returned byte view stays stable.
    napi_value buffer, result;
    void *data = nullptr;
    const auto source = output.view();
    checked(env, napi_create_arraybuffer(env, source.size(), &data, &buffer));
    if (!source.empty())
        std::memcpy(data, source.data(), source.size());
    checked(env, napi_create_typedarray(env, napi_uint8_array, source.size(), buffer, 0, &result));
    output.complete();
    return result;
}
void NAPI_CDECL finalize(napi_env, void *data, void *) noexcept {
    delete static_cast<NativeInstance *>(data);
}
napi_value NAPI_CDECL construct(napi_env env, napi_callback_info info) noexcept {
    return boundary(env, [&] {
        const Call call(env, info);
        napi_value target = nullptr;
        checked(env, napi_get_new_target(env, info, &target));
        if (!target)
            type_error(env, "NativeEngine must be constructed with new.");
        const auto input = serakki::read_numeric_json(bytes(env, call));
        auto native = std::make_unique<NativeInstance>();
        native->engine = Engine::create(input);
        checked(env, napi_type_tag_object(env, call.receiver, &engine_tag));
        checked(env, napi_wrap(env, call.receiver, native.get(), finalize, nullptr, nullptr));
        [[maybe_unused]] auto *const attached_native = native.release();
        return call.receiver;
    });
}
napi_value NAPI_CDECL command(napi_env env, napi_callback_info info) noexcept {
    return boundary(env, [&] {
        const Call call(env, info);
        const auto request = serakki::read_numeric_json(bytes(env, call));
        auto &native = instance(env, call.receiver);
        auto &engine = native.live();
        const auto measure =
            request.is_object() && request.contains("measure") && request.at("measure") == true;
        std::optional<double> core_ms;
        const auto start =
            measure ? std::chrono::steady_clock::now() : std::chrono::steady_clock::time_point{};
        const auto result = engine.command(request);
        if (measure)
            core_ms =
                std::chrono::duration<double, std::milli>(std::chrono::steady_clock::now() - start)
                    .count();
        native.output.begin();
        serakki::append_applied(native.output, result, core_ms);
        return finish_output(env, native.output);
    });
}
napi_value NAPI_CDECL snapshot(napi_env env, napi_callback_info info) noexcept {
    return boundary(env, [&] {
        const Call call(env, info);
        auto &native = instance(env, call.receiver);
        auto &engine = native.live();
        native.output.begin();
        engine.append_snapshot(native.output);
        return finish_output(env, native.output);
    });
}
napi_value NAPI_CDECL diagnostics(napi_env env, napi_callback_info info) noexcept {
    return boundary(env, [&] {
        const Call call(env, info);
        auto &native = instance(env, call.receiver);
        const auto last = native.output.last_completed();
        auto result = native.live().diagnostics();
        result["output"] = {{"lastCompletedBytes", last.bytes},
                            {"lastCompletedCapacity", last.capacity},
                            {"lastCompletedGrowths", last.growths}};
        native.output.begin();
        native.output.value(result);
        return finish_output(env, native.output);
    });
}
napi_value NAPI_CDECL release(napi_env env, napi_callback_info info) noexcept {
    return boundary(env, [&] {
        const Call call(env, info);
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
            {"command", nullptr, command, nullptr, nullptr, nullptr, napi_default_method, nullptr},
            {"snapshot", nullptr, snapshot, nullptr, nullptr, nullptr, napi_default_method,
             nullptr},
            {"diagnostics", nullptr, diagnostics, nullptr, nullptr, nullptr, napi_default_method,
             nullptr},
            {"free", nullptr, release, nullptr, nullptr, nullptr, napi_default_method, nullptr}};
        napi_value constructor;
        checked(env, napi_define_class(env, "NativeEngine", NAPI_AUTO_LENGTH, construct, nullptr,
                                       std::size(methods), methods, &constructor));
        checked(env, napi_set_named_property(env, exports, "NativeEngine", constructor));
        return exports;
    });
}
} // namespace
NAPI_MODULE(serakki_engine_cpp, initialize)
