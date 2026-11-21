// long-file: 307 lines; Node-API boundary owns SKB2 byte copies, JS receiver checks and Session lifetime.
#define NAPI_VERSION 8
#include <node_api.h>

#include "error/failure.hpp"
#include "protocol/skb2_reader.hpp"
#include "protocol/skb2_writer.hpp"
#include "session/session.hpp"

#include <array>
#include <chrono>
#include <cstring>
#include <exception>
#include <memory>
#include <new>
#include <optional>
#include <stdexcept>
#include <string_view>
#include <cstdint>
#include <ratio>
#include <span>

namespace {

using neon::Failure;
using neon::Session;
using neon::Skb2Doc;
using neon::Skb2Writer;
using neon::WireErrorCode;

// Restrict native receiver access to objects constructed by this addon.
constexpr napi_type_tag kEngineTag{0x4e454f4e53455241ULL, 0x4b4b493230323601ULL};

struct NativeHolder {
    std::unique_ptr<Session> session;
    Skb2Doc doc;
    Skb2Writer writer;

    Session &require() const {
        if (!session) throw std::runtime_error("Engine has been released.");
        return *session;
    }
};

struct PendingJs final : std::exception {
    const char *what() const noexcept override { return "Pending JS exception."; }
};

void check_napi(napi_env env, napi_status st) {
    if (st == napi_ok) return;
    bool pending = (st == napi_pending_exception);
    if (!pending) (void)napi_is_exception_pending(env, &pending);
    if (pending) throw PendingJs{};
    throw std::runtime_error("Node-API call failed.");
}

napi_status make_err(napi_env env, std::uint32_t code, bool is_type, napi_value *out) noexcept {
    napi_value msg = nullptr, num = nullptr;
    auto st = napi_create_string_utf8(env, "", 0, &msg);
    if (st != napi_ok) return st;
    st = is_type ? napi_create_type_error(env, nullptr, msg, out)
                 : napi_create_error(env, nullptr, msg, out);
    if (st != napi_ok) return st;
    st = napi_create_uint32(env, code, &num);
    if (st != napi_ok) return st;
    const napi_property_descriptor prop{"code", nullptr, nullptr, nullptr, nullptr, num, napi_default, nullptr};
    return napi_define_properties(env, *out, 1, &prop);
}

[[noreturn]] void throw_type(napi_env env, WireErrorCode code) {
    napi_value err = nullptr;
    check_napi(env, make_err(env, static_cast<std::uint32_t>(code), true, &err));
    check_napi(env, napi_throw(env, err));
    throw PendingJs{};
}

void throw_host(napi_env env, WireErrorCode code) noexcept {
    bool pending = false;
    if (napi_is_exception_pending(env, &pending) != napi_ok || pending) return;
    napi_value err = nullptr;
    if (make_err(env, static_cast<std::uint32_t>(code), false, &err) == napi_ok)
        (void)napi_throw(env, err);
}

napi_value copy_out(napi_env env, const Skb2Writer &w) {
    const auto span = w.bytes();
    void *dst = nullptr;
    napi_value ab = nullptr, ta = nullptr;
    check_napi(env, napi_create_arraybuffer(env, span.size(), &dst, &ab));
    if (!span.empty()) std::memcpy(dst, span.data(), span.size());
    check_napi(env, napi_create_typedarray(env, napi_uint8_array, span.size(), ab, 0, &ta));
    return ta;
}

template <typename Fn>
napi_value guard_napi(napi_env env, Fn &&fn) noexcept {
    try {
        return fn();
    } catch (const PendingJs &) {
        return nullptr;
    } catch (const Failure &f) {
        try {
            Skb2Writer w;
            w.begin_value();
            w.val_failure(f);
            napi_value err = nullptr;
            check_napi(env, make_err(env, static_cast<std::uint32_t>(f.wire_code()), false, &err));
            const napi_property_descriptor prop{
                "nativeError", nullptr, nullptr, nullptr, nullptr, copy_out(env, w), napi_default, nullptr
            };
            check_napi(env, napi_define_properties(env, err, 1, &prop));
            check_napi(env, napi_throw(env, err));
        } catch (const PendingJs &) {
            return nullptr;
        } catch (const std::bad_alloc &) {
            throw_host(env, WireErrorCode::native_resource_failure);
        } catch (...) {
            throw_host(env, WireErrorCode::native_engine_failure);
        }
    } catch (const std::bad_alloc &) {
        throw_host(env, WireErrorCode::native_resource_failure);
    } catch (...) {
        throw_host(env, WireErrorCode::native_engine_failure);
    }
    return nullptr;
}

struct Args {
    std::array<napi_value, 2> vals{};
    std::size_t count = 2;
    napi_value recv = nullptr;

    Args(napi_env env, napi_callback_info info) {
        check_napi(env, napi_get_cb_info(env, info, &count, vals.data(), &recv, nullptr));
    }
};

std::string_view read_bytes(napi_env env, const Args &args) {
    if (args.count != 1) throw_type(env, WireErrorCode::invalid_native_arguments);
    bool is_ta = false;
    check_napi(env, napi_is_typedarray(env, args.vals[0], &is_ta));
    if (!is_ta) throw_type(env, WireErrorCode::invalid_native_arguments);
    napi_typedarray_type type{};
    std::size_t len = 0, off = 0;
    void *view_ptr = nullptr;
    napi_value ab = nullptr;
    check_napi(env, napi_get_typedarray_info(env, args.vals[0], &type, &len, &view_ptr, &ab, &off));
    if (type != napi_uint8_array) throw_type(env, WireErrorCode::invalid_native_arguments);
    bool is_ab = false;
    check_napi(env, napi_is_arraybuffer(env, ab, &is_ab));
    if (!is_ab) throw_type(env, WireErrorCode::invalid_native_arguments);
    bool detached = false;
    check_napi(env, napi_is_detached_arraybuffer(env, ab, &detached));
    if (detached) throw_type(env, WireErrorCode::invalid_native_arguments);
    void *ab_ptr = nullptr;
    std::size_t ab_len = 0;
    check_napi(env, napi_get_arraybuffer_info(env, ab, &ab_ptr, &ab_len));
    if (off > ab_len || len > ab_len - off || (len != 0 && (!view_ptr || !ab_ptr)))
        throw_type(env, WireErrorCode::invalid_native_arguments);
    if (len == 0) return {};
    const char *first = static_cast<const char *>(ab_ptr) + off;
    if (view_ptr != first) throw_type(env, WireErrorCode::invalid_native_arguments);
    return {first, len};
}

NativeHolder &unwrap_holder(napi_env env, napi_value recv) {
    bool tagged = false;
    const auto st = napi_check_object_type_tag(env, recv, &kEngineTag, &tagged);
    if (st != napi_ok) {
        bool pending = (st == napi_pending_exception);
        if (!pending) (void)napi_is_exception_pending(env, &pending);
        if (pending) throw PendingJs{};
        throw_type(env, WireErrorCode::invalid_native_receiver);
    }
    if (!tagged) throw_type(env, WireErrorCode::invalid_native_receiver);
    void *ptr = nullptr;
    check_napi(env, napi_unwrap(env, recv, &ptr));
    if (!ptr) throw_type(env, WireErrorCode::invalid_native_receiver);
    return *static_cast<NativeHolder *>(ptr);
}

void NAPI_CDECL destroy_holder(napi_env, void *ptr, void *) noexcept {
    delete static_cast<NativeHolder *>(ptr);
}

napi_value NAPI_CDECL js_construct(napi_env env, napi_callback_info info) noexcept {
    return guard_napi(env, [&] {
        const Args args(env, info);
        napi_value nt = nullptr;
        check_napi(env, napi_get_new_target(env, info, &nt));
        if (!nt) throw_type(env, WireErrorCode::invalid_native_arguments);
        auto holder = std::make_unique<NativeHolder>();
        holder->doc.parse(read_bytes(env, args));
        holder->session = Session::create(holder->doc.root());
        check_napi(env, napi_type_tag_object(env, args.recv, &kEngineTag));
        check_napi(env, napi_wrap(env, args.recv, holder.get(), destroy_holder, nullptr, nullptr));
        (void)holder.release();
        return args.recv;
    });
}

napi_value NAPI_CDECL js_command(napi_env env, napi_callback_info info) noexcept {
    return guard_napi(env, [&] {
        const Args args(env, info);
        auto &h = unwrap_holder(env, args.recv);
        auto &s = h.require();
        h.doc.parse(read_bytes(env, args));
        const auto root = h.doc.root();
        const auto m = root.find("measure");
        const bool measure = m && m->is_bool() && m->as_bool();
        std::optional<double> core_ms;
        if (measure) {
            const auto t0 = std::chrono::steady_clock::now();
            s.execute_command(root);
            core_ms = std::chrono::duration<double, std::milli>(std::chrono::steady_clock::now() - t0).count();
        } else {
            s.execute_command(root);
        }
        h.writer.clear();
        s.write_command_reply(h.writer, core_ms);
        return copy_out(env, h.writer);
    });
}

napi_value NAPI_CDECL js_snapshot(napi_env env, napi_callback_info info) noexcept {
    return guard_napi(env, [&] {
        const Args args(env, info);
        auto &h = unwrap_holder(env, args.recv);
        h.writer.clear();
        h.require().write_snapshot(h.writer, true);
        return copy_out(env, h.writer);
    });
}

napi_value NAPI_CDECL js_query(napi_env env, napi_callback_info info) noexcept {
    return guard_napi(env, [&] {
        const Args args(env, info);
        auto &h = unwrap_holder(env, args.recv);
        auto &s = h.require();
        h.doc.parse(read_bytes(env, args));
        h.writer.clear();
        s.handle_query(h.doc.root(), h.writer);
        return copy_out(env, h.writer);
    });
}

napi_value NAPI_CDECL js_control(napi_env env, napi_callback_info info) noexcept {
    return guard_napi(env, [&] {
        const Args args(env, info);
        auto &h = unwrap_holder(env, args.recv);
        auto &s = h.require();
        h.doc.parse(read_bytes(env, args));
        h.writer.clear();
        s.handle_control(h.doc.root(), h.writer);
        return copy_out(env, h.writer);
    });
}

napi_value NAPI_CDECL js_free(napi_env env, napi_callback_info info) noexcept {
    return guard_napi(env, [&] {
        const Args args(env, info);
        auto &h = unwrap_holder(env, args.recv);
        h.session.reset();
        h.doc = {};
        h.writer.release();
        napi_value undef = nullptr;
        check_napi(env, napi_get_undefined(env, &undef));
        return undef;
    });
}

napi_value NAPI_CDECL js_inspect_world(napi_env env, napi_callback_info info) noexcept {
    return guard_napi(env, [&] {
        const Args args(env, info);
        auto &h = unwrap_holder(env, args.recv);
        h.writer.clear();
        h.require().write_world_inspection(h.writer);
        return copy_out(env, h.writer);
    });
}

napi_value init_addon(napi_env env, napi_value exports) noexcept {
    return guard_napi(env, [&] {
        constexpr std::array<napi_property_descriptor, 6> methods{{
            {"command", nullptr, js_command, nullptr, nullptr, nullptr, napi_default_method, nullptr},
            {"query", nullptr, js_query, nullptr, nullptr, nullptr, napi_default_method, nullptr},
            {"control", nullptr, js_control, nullptr, nullptr, nullptr, napi_default_method, nullptr},
            {"snapshot", nullptr, js_snapshot, nullptr, nullptr, nullptr, napi_default_method, nullptr},
            {"free", nullptr, js_free, nullptr, nullptr, nullptr, napi_default_method, nullptr},
            {"inspectWorld", nullptr, js_inspect_world, nullptr, nullptr, nullptr, napi_default_method, nullptr},
        }};
        napi_value ctor = nullptr;
        check_napi(
            env,
            napi_define_class(env, "NativeEngine", NAPI_AUTO_LENGTH, js_construct, nullptr, methods.size(), methods.data(), &ctor)
        );
        check_napi(env, napi_set_named_property(env, exports, "NativeEngine", ctor));
        napi_value fmt = nullptr;
        check_napi(env, napi_create_string_utf8(env, "serakki-binary-2", NAPI_AUTO_LENGTH, &fmt));
        check_napi(env, napi_set_named_property(env, exports, "wireFormat", fmt));
        return exports;
    });
}

} // namespace

NAPI_MODULE(serakki_engine, init_addon)
