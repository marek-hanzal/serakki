// WASM reactor ABI version 1: the SKB3 C ABI over the C++ engine. Web is the only
// consumer (browser demo Worker and Web tests share one image).
//
// Host requirements: standard WebAssembly exception handling and growing linear
// memory. Exports are `memory`, `_initialize()`
// (once, before any other call) and the `serakki_*` functions below. Arguments and
// results are unsigned i32, never gameplay identities. Status 0 is success, including
// an ordinary rejected gameplay command; status 1 leaves a complete SKB3 kind-6
// failure frame in the output. After every potentially allocating export the host
// rereads `memory.buffer`, bounds-checks pointer/length and copies the output before
// another call.
//
// Imports are exactly seven `wasi_snapshot_preview1` functions (`environ_get`,
// `environ_sizes_get`, `clock_time_get`, `fd_close`, `fd_seek`, `fd_write`,
// `proc_exit`): no filesystem, network, randomness, threads or simulation imports;
// the clock serves only the `measure` command timing.
#include "error/failure.hpp"
#include "protocol/skb3.hpp"
#include "protocol/skb3_writer.hpp"
#include "session/session.hpp"

#include <array>
#include <chrono>
#include <cstddef>
#include <cstdint>
#include <memory>
#include <new>
#include <optional>
#include <ratio>
#include <span>
#include <string_view>
#include <utility>

namespace {
    using neon::Failure;
    using neon::WireErrorCode;

    // One WebAssembly.Instance owns one engine and its reusable byte capacity. No
    // exported pointer is an engine handle or an independently issued identity.
    struct WasmSession {
        std::unique_ptr<neon::Session> engine;
        std::unique_ptr<char[]> input;
        std::uint32_t capacity = 0, length = 0;
        neon::Skb3Writer writer;
        std::array<std::uint8_t, 11> emergency{};
        std::size_t emergency_len = 0;
        bool fallback = false, closed = false;

        void begin() noexcept {
            fallback = false;
            writer.clear();
        }

        void error(WireErrorCode code) noexcept {
            // SKB3 kind 6 (failure), kind 0 (plain code), varint(code). Allocation
            // failure itself must be encodable without allocating.
            emergency[0] = 'S';
            emergency[1] = 'K';
            emergency[2] = 'B';
            emergency[3] = '3';
            emergency[4] = static_cast<std::uint8_t>(neon::skb3::MessageKind::failure);
            emergency[5] = 0;
            std::size_t n = 6;
            std::uint32_t v = static_cast<std::uint32_t>(code);
            while (v >= 0x80U) {
                emergency[n++] = static_cast<std::uint8_t>((v & 0x7FU) | 0x80U);
                v >>= 7U;
            }
            emergency[n++] = static_cast<std::uint8_t>(v);
            emergency_len = n;
            fallback = true;
        }

        [[nodiscard]] std::span<const std::uint8_t> output() const noexcept {
            return fallback ? std::span<const std::uint8_t>(emergency.data(), emergency_len) : writer.bytes();
        }

        [[nodiscard]] std::string_view take(std::uint32_t size) {
            if (!input || size != length)
                throw Failure(WireErrorCode::invalid_message, "WASM input was not reserved.");
            length = 0;
            return {input.get(), size};
        }
    };

    WasmSession session;

    template <typename Operation> std::uint32_t protect(Operation operation) noexcept {
        session.begin();
        try {
            operation();
            return 0;
        } catch (const Failure &failure) {
            try {
                session.writer.begin(neon::skb3::MessageKind::failure);
                session.writer.write_failure(failure);
            } catch (const std::bad_alloc &) {
                session.error(WireErrorCode::native_resource_failure);
            } catch (...) {
                session.error(WireErrorCode::native_engine_failure);
            }
        } catch (const std::bad_alloc &) {
            session.error(WireErrorCode::native_resource_failure);
        } catch (...) {
            session.error(WireErrorCode::native_engine_failure);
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
            throw Failure(WireErrorCode::invalid_message, "WASM instance is closed.");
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

// Admits SKB3 constructor bytes from the reserved input; success has empty output.
std::uint32_t serakki_create(std::uint32_t length) noexcept {
    return protect([&] {
        if (session.closed || session.engine)
            throw Failure(WireErrorCode::invalid_message, "WASM instance already used.");
        session.engine = neon::Session::create(session.take(length));
    });
}

// Runs one finite operation on the reserved input: 1 command, 2 query, 3 control,
// 4 snapshot, 6 inspectWorld; 4 and 6 require input length zero.
std::uint32_t serakki_request(std::uint32_t operation, std::uint32_t length) noexcept {
    return protect([&] {
        if (!session.engine || session.closed)
            throw Failure(WireErrorCode::invalid_message, "WASM engine is unavailable.");
        const auto input = session.take(length);
        auto &engine = *session.engine;
        switch (operation) {
        case 1: {
            const bool measure = neon::Session::command_wants_measure(input);
            std::optional<double> core_ms;
            if (measure) {
                const auto started = std::chrono::steady_clock::now();
                engine.execute_command(input);
                core_ms = std::chrono::duration<double, std::milli>(
                              std::chrono::steady_clock::now() - started
                )
                              .count();
            } else {
                engine.execute_command(input);
            }
            engine.write_command_reply(session.writer, core_ms);
            break;
        }
        case 2:
            engine.handle_query(input, session.writer);
            break;
        case 3:
            engine.handle_control(input, session.writer);
            break;
        case 4:
        case 6:
            if (!input.empty())
                throw Failure(WireErrorCode::invalid_message, "WASM read has no input.");
            if (operation == 4)
                engine.write_snapshot(session.writer);
            else
                engine.write_world_inspection(session.writer);
            break;
        default:
            throw Failure(WireErrorCode::unsupported_operation, "Unknown WASM operation.");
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
        session.writer.release();
    });
}
}
