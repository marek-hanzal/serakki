// Node-API host of @engine-next: one NativeEngine owns one engine instance and
// moves whole SKB3 messages across the boundary. A host-level failure becomes a
// JavaScript Error with the numeric `code` and the SKB3 failure message as
// `nativeError`; misuse of the class becomes a TypeError with a numeric code.
#define NAPI_VERSION 8
#include <node_api.h>

#include "protocol/service/engine.hpp"

#include <cstring>
#include <memory>
#include <span>

namespace {
    using serakki::next::Engine;
    using serakki::next::EngineReply;

    // Distinct from the reference engine's tag: one layout never unwraps the other's receiver.
    constexpr napi_type_tag native_tag{0x5f0c2a7e91b34d68ULL, 0x8d1e4b0f6a2c7395ULL};
    constexpr std::uint32_t invalid_arguments = 0x00010002, invalid_receiver = 0x00010003,
                            released_engine = 0x00090001;

    struct NativeSession {
        std::unique_ptr<Engine> engine;
    };

    napi_value error_fn(napi_env env, std::uint32_t code, bool type, std::span<const std::byte> native) {
        napi_value message = nullptr, error = nullptr, number = nullptr;
        napi_create_string_utf8(env, "", 0, &message);
        if (type)
            napi_create_type_error(env, nullptr, message, &error);
        else
            napi_create_error(env, nullptr, message, &error);
        napi_create_uint32(env, code, &number);
        napi_set_named_property(env, error, "code", number);
        if (!native.empty()) {
            void *data = nullptr;
            napi_value buffer = nullptr, array = nullptr;
            napi_create_arraybuffer(env, native.size(), &data, &buffer);
            std::memcpy(data, native.data(), native.size());
            napi_create_typedarray(env, napi_uint8_array, native.size(), buffer, 0, &array);
            napi_set_named_property(env, error, "nativeError", array);
        }
        napi_throw(env, error);
        return nullptr;
    }

    napi_value bytes_fn(napi_env env, std::span<const std::byte> bytes) {
        void *data = nullptr;
        napi_value buffer = nullptr, array = nullptr;
        napi_create_arraybuffer(env, bytes.size(), &data, &buffer);
        if (!bytes.empty())
            std::memcpy(data, bytes.data(), bytes.size());
        napi_create_typedarray(env, napi_uint8_array, bytes.size(), buffer, 0, &array);
        return array;
    }

    napi_value reply_fn(napi_env env, EngineReply reply) {
        return reply.failure == 0 ? bytes_fn(env, reply.bytes) : error_fn(env, reply.failure, false, reply.bytes);
    }

    // The receiver's session, or null after throwing.
    NativeSession *session_fn(napi_env env, napi_value receiver) {
        bool tagged = false;
        void *session = nullptr;
        if (napi_check_object_type_tag(env, receiver, &native_tag, &tagged) != napi_ok || !tagged ||
            napi_unwrap(env, receiver, &session) != napi_ok) {
            error_fn(env, invalid_receiver, true, {});
            return nullptr;
        }
        return static_cast<NativeSession *>(session);
    }

    // The single Uint8Array argument as a byte view, or an empty optional after throwing.
    bool input_fn(napi_env env, napi_value value, std::span<const std::byte> &input) {
        bool typed = false;
        napi_is_typedarray(env, value, &typed);
        napi_typedarray_type kind{};
        size_t length = 0;
        void *data = nullptr;
        if (!typed || napi_get_typedarray_info(env, value, &kind, &length, &data, nullptr, nullptr) != napi_ok ||
            kind != napi_uint8_array) {
            error_fn(env, invalid_arguments, true, {});
            return false;
        }
        input = {static_cast<const std::byte *>(data), length};
        return true;
    }

    struct Call {
        napi_value receiver = nullptr;
        NativeSession *session = nullptr;
        std::span<const std::byte> input;
    };

    // Unpacks a method call; `bytes` methods take one Uint8Array, the others none.
    bool call_fn(napi_env env, napi_callback_info info, bool bytes, Call &call) {
        size_t count = 1;
        napi_value argument = nullptr;
        napi_get_cb_info(env, info, &count, &argument, &call.receiver, nullptr);
        call.session = session_fn(env, call.receiver);
        if (!call.session)
            return false;
        if (!call.session->engine) {
            error_fn(env, released_engine, false, {});
            return false;
        }
        if (bytes && (count != 1 || !input_fn(env, argument, call.input)))
            return count == 1 ? false : (error_fn(env, invalid_arguments, true, {}), false);
        return true;
    }

    template <EngineReply (Engine::*Method)(std::span<const std::byte>)>
    napi_value request_fn(napi_env env, napi_callback_info info) {
        Call call;
        return call_fn(env, info, true, call) ? reply_fn(env, ((*call.session->engine).*Method)(call.input)) : nullptr;
    }

    template <EngineReply (Engine::*Method)()> napi_value read_fn(napi_env env, napi_callback_info info) {
        Call call;
        return call_fn(env, info, false, call) ? reply_fn(env, ((*call.session->engine).*Method)()) : nullptr;
    }

    napi_value free_fn(napi_env env, napi_callback_info info) {
        napi_value receiver = nullptr, result = nullptr;
        size_t count = 0;
        napi_get_cb_info(env, info, &count, nullptr, &receiver, nullptr);
        if (auto *session = session_fn(env, receiver))
            session->engine.reset();
        napi_get_undefined(env, &result);
        return result;
    }

    napi_value construct_fn(napi_env env, napi_callback_info info) {
        size_t count = 1;
        napi_value argument = nullptr, receiver = nullptr, target = nullptr;
        napi_get_cb_info(env, info, &count, &argument, &receiver, nullptr);
        napi_get_new_target(env, info, &target);
        std::span<const std::byte> input;
        if (target == nullptr || count != 1) {
            error_fn(env, invalid_arguments, true, {});
            return nullptr;
        }
        if (!input_fn(env, argument, input))
            return nullptr;
        serakki::next::Writer refusal_output;
        EngineReply refusal;
        auto engine = Engine::create(input, refusal_output, refusal);
        if (!engine)
            return error_fn(env, refusal.failure, false, refusal.bytes);
        auto session = std::make_unique<NativeSession>();
        session->engine = std::move(engine);
        if (napi_wrap(
                env,
                receiver,
                session.get(),
                [](napi_env, void *owned, void *) { delete static_cast<NativeSession *>(owned); },
                nullptr,
                nullptr
            ) != napi_ok ||
            napi_type_tag_object(env, receiver, &native_tag) != napi_ok)
            return error_fn(env, released_engine, false, {});
        session.release();
        return receiver;
    }

    napi_value register_fn(napi_env env, napi_value exports) {
        const napi_property_descriptor methods[]{
            {"command", nullptr, request_fn<&Engine::command>, nullptr, nullptr, nullptr, napi_default_method, nullptr},
            {"query", nullptr, request_fn<&Engine::query>, nullptr, nullptr, nullptr, napi_default_method, nullptr},
            {"control", nullptr, request_fn<&Engine::control>, nullptr, nullptr, nullptr, napi_default_method, nullptr},
            {"snapshot", nullptr, read_fn<&Engine::snapshot>, nullptr, nullptr, nullptr, napi_default_method, nullptr},
            {"inspectWorld", nullptr, read_fn<&Engine::inspect>, nullptr, nullptr, nullptr, napi_default_method, nullptr},
            {"free", nullptr, free_fn, nullptr, nullptr, nullptr, napi_default_method, nullptr},
        };
        napi_value constructor = nullptr, format = nullptr;
        napi_define_class(
            env, "NativeEngine", NAPI_AUTO_LENGTH, construct_fn, nullptr, std::size(methods), methods, &constructor
        );
        napi_set_named_property(env, exports, "NativeEngine", constructor);
        const auto wire = Engine::wire_format();
        napi_create_string_utf8(env, wire.data(), wire.size(), &format);
        napi_set_named_property(env, exports, "wireFormat", format);
        return exports;
    }
} // namespace

NAPI_MODULE(serakki_engine_next, register_fn)
