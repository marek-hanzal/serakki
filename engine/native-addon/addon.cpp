#define NAPI_VERSION 8
#include <node_api.h>

#include "game_error/error/failure.hpp"
#include "session/service/engine.hpp"
#include "wire/service/binary_reply.hpp"
#include "wire/service/wire_bytes.hpp"
#include "wire/service/wire_input.hpp"

#include <array>
#include <chrono>
#include <cstring>
#include <exception>
#include <memory>
#include <new>
#include <optional>
#include <stdexcept>
#include <string>

namespace {
    using serakki::Engine;
    using serakki::Failure;
    using serakki::FailureWireCode;
    using serakki::WireBytes;
    using serakki::WireInput;

    // A different native layout must never unwrap an original-engine receiver.
    constexpr napi_type_tag native_tag{0xa1d35a6604b74be1ULL, 0x9eff0ea136314721ULL};

    struct NativeSession {
        std::unique_ptr<Engine> engine;
        WireBytes bytes;
        serakki::BinaryReplyWriter binary{bytes};

        Engine &require_engine() const {
            if (!engine)
                throw std::runtime_error("Engine has been released.");
            return *engine;
        }
    };

    struct PendingJavaScript final : std::exception {
        [[nodiscard]] const char *what() const noexcept override {
            return "JavaScript already owns the pending exception.";
        }
    };

    void require_status(napi_env env, napi_status status) {
        if (status == napi_ok)
            return;
        bool pending = status == napi_pending_exception;
        if (!pending)
            static_cast<void>(napi_is_exception_pending(env, &pending));
        if (pending)
            throw PendingJavaScript{};
        throw std::runtime_error("Node byte boundary failed.");
    }

    // Both host and domain errors own an empty message and a numeric data property.
    napi_status error_value(napi_env env, std::uint32_t code, bool type,
                            napi_value *error) noexcept {
        napi_value message = nullptr, number = nullptr;
        auto status = napi_create_string_utf8(env, "", 0, &message);
        if (status != napi_ok)
            return status;
        status = type ? napi_create_type_error(env, nullptr, message, error)
                      : napi_create_error(env, nullptr, message, error);
        if (status != napi_ok)
            return status;
        status = napi_create_uint32(env, code, &number);
        if (status != napi_ok)
            return status;
        const napi_property_descriptor
            property{"code", nullptr, nullptr, nullptr, nullptr, number, napi_default, nullptr};
        return napi_define_properties(env, *error, 1, &property);
    }

    [[noreturn]] void reject_type(napi_env env, FailureWireCode code) {
        napi_value error = nullptr;
        require_status(env, error_value(env, static_cast<std::uint32_t>(code), true, &error));
        require_status(env, napi_throw(env, error));
        throw PendingJavaScript{};
    }

    napi_value copy_reply(napi_env env, WireBytes &output);

    void reject_host(napi_env env, FailureWireCode code) noexcept {
        bool pending = false;
        const auto status = napi_is_exception_pending(env, &pending);
        if (status == napi_pending_exception || pending)
            return;
        napi_value error = nullptr;
        if (error_value(env, static_cast<std::uint32_t>(code), false, &error) == napi_ok)
            static_cast<void>(napi_throw(env, error));
    }

    template <typename Operation> napi_value protect(napi_env env, Operation operation) noexcept {
        try {
            return operation();
        } catch (const PendingJavaScript &) {
            return nullptr;
        } catch (const Failure &failure) {
            try {
                WireBytes bytes;
                serakki::BinaryReplyWriter writer(bytes);
                writer.begin_value();
                writer.failure(failure);
                napi_value error = nullptr;
                require_status(env, error_value(env, failure.wire_code(), false, &error));
                // A data descriptor bypasses inherited setters. The direct code
                // equals the code in the independently owned binary Failure value.
                const napi_property_descriptor property{"nativeError",
                                                        nullptr,
                                                        nullptr,
                                                        nullptr,
                                                        nullptr,
                                                        copy_reply(env, bytes),
                                                        napi_default,
                                                        nullptr};
                require_status(env, napi_define_properties(env, error, 1, &property));
                require_status(env, napi_throw(env, error));
            } catch (const PendingJavaScript &) {
                return nullptr;
            } catch (const std::bad_alloc &) {
                reject_host(env, FailureWireCode::native_resource_failure);
            } catch (...) {
                reject_host(env, FailureWireCode::native_engine_failure);
            }
        } catch (const std::bad_alloc &) {
            reject_host(env, FailureWireCode::native_resource_failure);
        } catch (const std::exception &) {
            reject_host(env, FailureWireCode::native_engine_failure);
        } catch (...) {
            reject_host(env, FailureWireCode::native_engine_failure);
        }
        return nullptr;
    }

    struct Arguments {
        explicit Arguments(napi_env env, napi_callback_info info) {
            count = values.size();
            require_status(env,
                           napi_get_cb_info(env, info, &count, values.data(), &receiver, nullptr));
        }

        // A second entry distinguishes exactly one argument from any larger count.
        std::array<napi_value, 2> values{};
        std::size_t count = 0;
        napi_value receiver = nullptr;
    };

    std::string_view input_bytes(napi_env env, const Arguments &arguments) {
        if (arguments.count != 1)
            reject_type(env, FailureWireCode::invalid_native_arguments);
        bool typed = false;
        require_status(env, napi_is_typedarray(env, arguments.values[0], &typed));
        if (!typed)
            reject_type(env, FailureWireCode::invalid_native_arguments);
        napi_typedarray_type type;
        std::size_t length = 0, offset = 0;
        void *view_data = nullptr;
        napi_value backing = nullptr;
        require_status(env,
                       napi_get_typedarray_info(env,
                                                arguments.values[0],
                                                &type,
                                                &length,
                                                &view_data,
                                                &backing,
                                                &offset));
        if (type != napi_uint8_array)
            reject_type(env, FailureWireCode::invalid_native_arguments);
        bool ordinary = false;
        require_status(env, napi_is_arraybuffer(env, backing, &ordinary));
        if (!ordinary)
            reject_type(env, FailureWireCode::invalid_native_arguments);
        bool detached = false;
        require_status(env, napi_is_detached_arraybuffer(env, backing, &detached));
        if (detached)
            reject_type(env, FailureWireCode::invalid_native_arguments);
        void *backing_data = nullptr;
        std::size_t backing_length = 0;
        require_status(env,
                       napi_get_arraybuffer_info(env, backing, &backing_data, &backing_length));
        if (offset > backing_length || length > backing_length - offset ||
            (length != 0 && (!view_data || !backing_data)))
            reject_type(env, FailureWireCode::invalid_native_arguments);
        if (length == 0)
            return {};
        const auto *first = static_cast<const char *>(backing_data) + offset;
        if (view_data != first)
            reject_type(env, FailureWireCode::invalid_native_arguments);
        return {first, length};
    }

    NativeSession &session(napi_env env, napi_value receiver) {
        bool tagged = false;
        const auto status = napi_check_object_type_tag(env, receiver, &native_tag, &tagged);
        if (status != napi_ok) {
            bool pending = status == napi_pending_exception;
            if (!pending)
                static_cast<void>(napi_is_exception_pending(env, &pending));
            if (pending)
                throw PendingJavaScript{};
        }
        if (status != napi_ok || !tagged)
            reject_type(env, FailureWireCode::invalid_native_receiver);
        void *owned = nullptr;
        require_status(env, napi_unwrap(env, receiver, &owned));
        if (!owned)
            reject_type(env, FailureWireCode::invalid_native_receiver);
        return *static_cast<NativeSession *>(owned);
    }

    napi_value copy_reply(napi_env env, WireBytes &output) {
        const auto view = output.view();
        void *destination = nullptr;
        napi_value backing = nullptr, result = nullptr;
        require_status(env, napi_create_arraybuffer(env, view.size(), &destination, &backing));
        if (!view.empty())
            std::memcpy(destination, view.data(), view.size());
        require_status(
            env,
            napi_create_typedarray(env, napi_uint8_array, view.size(), backing, 0, &result));
        // Completion describes a response that actually acquired independent JS
        // ownership. No returned view borrows later producer capacity or World data.
        output.complete();
        return result;
    }

    void NAPI_CDECL destroy_session(napi_env, void *owned, void *) noexcept {
        delete static_cast<NativeSession *>(owned);
    }

    napi_value NAPI_CDECL construct(napi_env env, napi_callback_info info) noexcept {
        return protect(env, [&] {
            const Arguments arguments(env, info);
            napi_value target = nullptr;
            require_status(env, napi_get_new_target(env, info, &target));
            if (!target)
                reject_type(env, FailureWireCode::invalid_native_arguments);
            const WireInput input(input_bytes(env, arguments));
            auto owned = std::make_unique<NativeSession>();
            owned->engine = Engine::create(input.root());
            require_status(env, napi_type_tag_object(env, arguments.receiver, &native_tag));
            require_status(
                env,
                napi_wrap(env, arguments.receiver, owned.get(), destroy_session, nullptr, nullptr));
            [[maybe_unused]] auto *const attached = owned.release();
            return arguments.receiver;
        });
    }

    napi_value NAPI_CDECL command(napi_env env, napi_callback_info info) noexcept {
        return protect(env, [&] {
            const Arguments arguments(env, info);
            const WireInput input(input_bytes(env, arguments));
            const auto request = input.root();
            auto &native = session(env, arguments.receiver);
            auto &engine = native.require_engine();
            const auto flag = request.find("measure");
            const bool measure = flag && flag->is_boolean() && flag->boolean();
            std::optional<double> core_ms;
            if (measure) {
                const auto started = std::chrono::steady_clock::now();
                engine.execute(request);
                core_ms = std::chrono::duration<double, std::milli>(
                              std::chrono::steady_clock::now() - started)
                              .count();
            } else {
                engine.execute(request);
            }
            native.bytes.clear();
            engine.append_binary_response(native.binary, core_ms);
            return copy_reply(env, native.bytes);
        });
    }

    napi_value NAPI_CDECL snapshot(napi_env env, napi_callback_info info) noexcept {
        return protect(env, [&] {
            const Arguments arguments(env, info);
            auto &native = session(env, arguments.receiver);
            const auto &engine = native.require_engine();
            native.bytes.clear();
            engine.append_snapshot(native.binary);
            return copy_reply(env, native.bytes);
        });
    }

    napi_value NAPI_CDECL query(napi_env env, napi_callback_info info) noexcept {
        return protect(env, [&] {
            const Arguments arguments(env, info);
            const WireInput input(input_bytes(env, arguments));
            const auto request = input.root();
            auto &native = session(env, arguments.receiver);
            native.bytes.clear();
            native.require_engine().append_query(request, native.binary);
            return copy_reply(env, native.bytes);
        });
    }

    napi_value NAPI_CDECL control(napi_env env, napi_callback_info info) noexcept {
        return protect(env, [&] {
            const Arguments arguments(env, info);
            const WireInput input(input_bytes(env, arguments));
            const auto request = input.root();
            auto &native = session(env, arguments.receiver);
            native.bytes.clear();
            native.require_engine().append_control(request, native.binary);
            return copy_reply(env, native.bytes);
        });
    }

    napi_value NAPI_CDECL diagnostics(napi_env env, napi_callback_info info) noexcept {
        return protect(env, [&] {
            const Arguments arguments(env, info);
            auto &native = session(env, arguments.receiver);
            native.bytes.clear();
            native.require_engine().append_diagnostics(native.binary);
            return copy_reply(env, native.bytes);
        });
    }

    napi_value NAPI_CDECL free_session(napi_env env, napi_callback_info info) noexcept {
        return protect(env, [&] {
            const Arguments arguments(env, info);
            auto &native = session(env, arguments.receiver);
            native.engine.reset();
            native.bytes.release();
            napi_value result = nullptr;
            require_status(env, napi_get_undefined(env, &result));
            return result;
        });
    }

    napi_value NAPI_CDECL inspect_world(napi_env env, napi_callback_info info) noexcept {
        return protect(env, [&] {
            const Arguments arguments(env, info);
            auto &native = session(env, arguments.receiver);
            native.bytes.clear();
            native.require_engine().append_world_inspection(native.binary);
            return copy_reply(env, native.bytes);
        });
    }

    napi_value register_addon(napi_env env, napi_value exports) noexcept {
        return protect(env, [&] {
            constexpr std::array<napi_property_descriptor, 7> methods{{
                {"command",
                 nullptr,
                 command,
                 nullptr,
                 nullptr,
                 nullptr,
                 napi_default_method,
                 nullptr},
                {"query", nullptr, query, nullptr, nullptr, nullptr, napi_default_method, nullptr},
                {"control",
                 nullptr,
                 control,
                 nullptr,
                 nullptr,
                 nullptr,
                 napi_default_method,
                 nullptr},
                {"snapshot",
                 nullptr,
                 snapshot,
                 nullptr,
                 nullptr,
                 nullptr,
                 napi_default_method,
                 nullptr},
                {"diagnostics",
                 nullptr,
                 diagnostics,
                 nullptr,
                 nullptr,
                 nullptr,
                 napi_default_method,
                 nullptr},
                {"free",
                 nullptr,
                 free_session,
                 nullptr,
                 nullptr,
                 nullptr,
                 napi_default_method,
                 nullptr},
                {"inspectWorld",
                 nullptr,
                 inspect_world,
                 nullptr,
                 nullptr,
                 nullptr,
                 napi_default_method,
                 nullptr},
            }};
            napi_value constructor = nullptr;
            require_status(env,
                           napi_define_class(env,
                                             "NativeEngine",
                                             NAPI_AUTO_LENGTH,
                                             construct,
                                             nullptr,
                                             methods.size(),
                                             methods.data(),
                                             &constructor));
            require_status(env, napi_set_named_property(env, exports, "NativeEngine", constructor));
            napi_value format = nullptr;
            require_status(
                env,
                napi_create_string_utf8(env, "serakki-binary-2", NAPI_AUTO_LENGTH, &format));
            require_status(env, napi_set_named_property(env, exports, "wireFormat", format));
            return exports;
        });
    }
} // namespace

NAPI_MODULE(serakki_engine, register_addon)
