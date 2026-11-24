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
// Imports are seven `wasi_snapshot_preview1` functions (`environ_get`,
// `environ_sizes_get`, `clock_time_get`, `fd_close`, `fd_seek`, `fd_write`, `proc_exit`).
// The WASI runtime imports the clock for timed futex waits.
#include "skb3-message/schema/kind.hpp"
#include "error/fn/make.hpp"
#include "error/schema/failure.hpp"
#include "error/schema/wire_error_code.hpp"
#include "session/fn/command.hpp"
#include "session/fn/control.hpp"
#include "session/fn/create.hpp"
#include "session/fn/inspect.hpp"
#include "session/fn/query.hpp"
#include "session/schema/session.hpp"
#include "error/fn/write.hpp"
#include "skb3-writer/fn/buffer.hpp"
#include "skb3-writer/fn/write.hpp"
#include "skb3/schema/writer.hpp"

#include <array>
#include <cstddef>
#include <cstdint>
#include <memory>
#include <new>
#include <span>
#include <string_view>
#include <utility>

namespace {
    namespace wire = serakki::skb3;
    using serakki::error::Failure;
    using serakki::error::WireErrorCode;

    // One WebAssembly.Instance owns one engine and its reusable byte capacity. No
    // exported pointer is an engine handle or an independently issued identity.
    struct WasmSession {
        std::unique_ptr<serakki::session::Session> engine;
        std::unique_ptr<char[]> input;
        std::uint32_t capacity = 0, length = 0;
        serakki::skb3::Writer writer;
        std::array<std::uint8_t, 11> emergency{};
        std::size_t emergency_len = 0;
        bool fallback = false, closed = false;

        void begin() noexcept {
            fallback = false;
            writer.size = 0;
        }

        void error(WireErrorCode code) noexcept {
            // SKB3 kind 6 (failure), kind 0 (plain code), varint(code). Allocation
            // failure itself must be encodable without allocating.
            emergency[0] = 'S';
            emergency[1] = 'K';
            emergency[2] = 'B';
            emergency[3] = '3';
            emergency[4] = static_cast<std::uint8_t>(serakki::skb3::message::Kind::failure);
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
            return fallback ? std::span<const std::uint8_t>(emergency.data(), emergency_len) : wire::writer::bytes(writer);
        }

        [[nodiscard]] std::string_view take(std::uint32_t size) {
            if (!input || size != length)
                throw serakki::error::make(WireErrorCode::invalid_message, "WASM input was not reserved.");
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
                wire::writer::begin(session.writer, serakki::skb3::message::Kind::failure);
                serakki::error::skb3::write(session.writer, failure);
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
            throw serakki::error::make(WireErrorCode::invalid_message, "WASM instance is closed.");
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
            throw serakki::error::make(WireErrorCode::invalid_message, "WASM instance already used.");
        session.engine = serakki::session::create(session.take(length));
    });
}

// Runs one finite operation on the reserved input: 1 command, 2 query, 3 control,
// 6 inspect, which requires empty input.
std::uint32_t serakki_request(std::uint32_t operation, std::uint32_t length) noexcept {
    return protect([&] {
        if (!session.engine || session.closed)
            throw serakki::error::make(WireErrorCode::invalid_message, "WASM engine is unavailable.");
        const auto input = session.take(length);
        auto &engine = *session.engine;
        switch (operation) {
        case 1:
            serakki::session::command(engine, input, session.writer);
            break;
        case 2:
            serakki::session::query(engine, input, session.writer);
            break;
        case 3:
            serakki::session::control(engine, input, session.writer);
            break;
        case 6:
            if (!input.empty())
                throw serakki::error::make(WireErrorCode::invalid_message, "WASM read has no input.");
            serakki::session::inspect(engine, session.writer);
            break;
        default:
            throw serakki::error::make(WireErrorCode::unsupported_operation, "Unknown WASM operation.");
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
        session.writer = {};
    });
}
}
