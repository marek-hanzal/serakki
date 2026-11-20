// WASM reactor ABI version 1: the SKB2 C ABI over the C++ engine. Web is the only
// consumer (browser demo Worker and Web tests share one image).
//
// Host requirements: standard WebAssembly exception handling and growing linear
// memory; otherwise admission fails without fallback. Boost is headers only; there is
// no generated JavaScript runtime or Embind. Exports are `memory`, `_initialize()`
// (once, before any other call) and the `serakki_*` functions below. Arguments and
// results are unsigned i32, never gameplay identities. Status 0 is success, including
// an ordinary rejected gameplay command; status 1 leaves a complete SKB2 kind-0
// numeric error in the output. After every potentially allocating export the host
// rereads `memory.buffer`, bounds-checks pointer/length and copies the output before
// another call.
//
// Imports are exactly seven `wasi_snapshot_preview1` functions (`environ_get`,
// `environ_sizes_get`, `clock_time_get`, `fd_close`, `fd_seek`, `fd_write`,
// `proc_exit`): no filesystem, network, randomness, threads or simulation imports;
// the clock serves profiling only.
#include "game_error/error/failure.hpp"
#include "session/service/engine.hpp"
#include "wire/schema/skb2.hpp"
#include "wire/service/binary_reply.hpp"
#include "wire/service/wire_bytes.hpp"
#include "wire/service/wire_input.hpp"

#include <array>
#include <bit>
#include <chrono>
#include <cstdint>
#include <exception>
#include <memory>
#include <new>
#include <optional>
#include <string_view>

namespace {
    using serakki::FailureWireCode;
    using serakki::WireInput;

    // One WebAssembly.Instance owns one engine and its reusable byte capacity. No
    // exported pointer is an engine handle or an independently issued identity.
    struct WasmSession {
        std::unique_ptr<serakki::Engine> engine;
        std::unique_ptr<char[]> input;
        std::uint32_t capacity = 0, length = 0;
        serakki::WireBytes bytes;
        serakki::BinaryReplyWriter writer{bytes};
        std::array<char, 27> emergency{};
        bool fallback = false, closed = false;

        void begin() noexcept {
            fallback = false;
            bytes.clear();
        }

        void error(FailureWireCode code) noexcept {
            // SKB2 kind 0, {code: f64}. Allocation failure itself must be encodable
            // without allocating or retaining a partially written normal response.
            using namespace serakki::skb2;
            emergency = {'S', 'K', 'B', '2', static_cast<char>(MessageKind::value),
                         static_cast<char>(ValueTag::object), 1, 0, 0, 0, 4, 0, 0, 0,
                         'c', 'o', 'd', 'e', static_cast<char>(ValueTag::number), 0, 0, 0, 0, 0, 0, 0, 0};
            const auto bits = std::bit_cast<std::uint64_t>(static_cast<double>(code));
            for (std::size_t i = 0; i < sizeof(bits); ++i)
                emergency[19 + i] = static_cast<char>((bits >> (i * 8)) & 0xffU);
            fallback = true;
        }

        [[nodiscard]] std::string_view output() const noexcept {
            return fallback ? std::string_view(emergency.data(), emergency.size()) : bytes.view();
        }

        [[nodiscard]] std::string_view take(std::uint32_t size) {
            if (!input || size != length)
                throw serakki::Failure(
                    serakki::FailureCode::message,
                    "WASM input was not reserved."
                );
            length = 0;
            return {input.get(), size};
        }
    };

    WasmSession session;

    template <typename Operation> std::uint32_t protect(Operation operation) noexcept {
        session.begin();
        try {
            operation();
            if (!session.bytes.view().empty())
                session.bytes.complete();
            return 0;
        } catch (const serakki::Failure &failure) {
            try {
                session.bytes.clear();
                session.writer.begin_value();
                session.writer.failure(failure);
                session.bytes.complete();
            } catch (const std::bad_alloc &) {
                session.error(FailureWireCode::native_resource_failure);
            } catch (...) {
                session.error(FailureWireCode::native_engine_failure);
            }
        } catch (const std::bad_alloc &) {
            session.error(FailureWireCode::native_resource_failure);
        } catch (const std::exception &) {
            session.error(FailureWireCode::native_engine_failure);
        } catch (...) {
            session.error(FailureWireCode::native_engine_failure);
        }
        return 1;
    }
} // namespace

extern "C" {
// Returns 1.
std::uint32_t serakki_abi_version() noexcept {
    return 1;
}

// Reserves input capacity and returns its pointer; 0 means an error is in the output.
// Length zero still returns a nonzero pointer.
std::uint32_t serakki_input_reserve(std::uint32_t length) noexcept {
    const auto status = protect([&] {
        if (session.closed)
            throw serakki::Failure(serakki::FailureCode::message, "WASM instance is closed.");
        const auto capacity = length == 0 ? 1U : length;
        if (capacity > session.capacity) {
            // The host immediately overwrites all requested bytes. Value
            // initialization would add a redundant input-sized zeroing pass.
            auto input = std::make_unique_for_overwrite<char[]>(capacity);
            session.input = std::move(input);
            session.capacity = capacity;
        }
        session.length = length;
    });
    return status == 0
               ? static_cast<std::uint32_t>(reinterpret_cast<std::uintptr_t>(session.input.get()))
               : 0;
}

// Admits SKB2 constructor bytes from the reserved input; success has empty output.
std::uint32_t serakki_create(std::uint32_t length) noexcept {
    return protect([&] {
        if (session.closed || session.engine)
            throw serakki::Failure(serakki::FailureCode::message, "WASM instance already used.");
        const WireInput input(session.take(length));
        session.engine = serakki::Engine::create(input.root());
    });
}

// Runs one finite operation on the reserved input: 1 command, 2 query, 3 control,
// 4 snapshot, 5 diagnostics, 6 inspectWorld; 4-6 require input length zero.
std::uint32_t serakki_request(std::uint32_t operation, std::uint32_t length) noexcept {
    return protect([&] {
        if (!session.engine || session.closed)
            throw serakki::Failure(serakki::FailureCode::message, "WASM engine is unavailable.");
        const auto input = session.take(length);
        auto &engine = *session.engine;
        switch (operation) {
        case 1: {
            const WireInput decoded(input);
            const auto request = decoded.root();
            const auto flag = request.find("measure");
            const bool measure = flag && flag->is_boolean() && flag->boolean();
            std::optional<double> core_ms;
            if (measure) {
                const auto started = std::chrono::steady_clock::now();
                engine.execute(request);
                core_ms = std::chrono::duration<double, std::milli>(
                              std::chrono::steady_clock::now() - started
                )
                              .count();
            } else
                engine.execute(request);
            engine.append_binary_response(session.writer, core_ms);
            break;
        }
        case 2: {
            const WireInput request(input);
            engine.append_query(request.root(), session.writer);
            break;
        }
        case 3: {
            const WireInput request(input);
            engine.append_control(request.root(), session.writer);
            break;
        }
        case 4:
        case 5:
        case 6:
            if (!input.empty())
                throw serakki::Failure(serakki::FailureCode::message, "WASM read has no input.");
            if (operation == 4)
                engine.append_snapshot(session.writer);
            else if (operation == 5)
                engine.append_diagnostics(session.writer);
            else
                engine.append_world_inspection(session.writer);
            break;
        default:
            throw serakki::Failure(serakki::FailureCode::operation, "Unknown WASM operation.");
        }
    });
}

// Output pointer/length borrow the current complete response until the next call.
std::uint32_t serakki_output_pointer() noexcept {
    return static_cast<std::uint32_t>(reinterpret_cast<std::uintptr_t>(session.output().data()));
}

std::uint32_t serakki_output_length() noexcept {
    return static_cast<std::uint32_t>(session.output().size());
}

// Releases engine and capacity; repeated close succeeds and the instance is terminal.
std::uint32_t serakki_close() noexcept {
    return protect([] {
        session.closed = true;
        session.engine.reset();
        session.input.reset();
        session.capacity = 0;
        session.length = 0;
        session.bytes.release();
    });
}
}
