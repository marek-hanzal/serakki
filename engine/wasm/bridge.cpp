#include "game_error/error/failure.hpp"
#include "session/service/engine.hpp"
#include "wire/service/binary_reply.hpp"
#include "wire/service/wire_bytes.hpp"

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
        emergency = {'S', 'K', 'B', '2', 0, 6, 1, 0, 0, 0, 4, 0, 0, 0,
                     'c', 'o', 'd', 'e', 3, 0, 0, 0, 0, 0, 0, 0, 0};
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
            throw serakki::Failure(serakki::FailureCode::message, "WASM input was not reserved.");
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
            session.writer.value_message(failure.wire());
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
std::uint32_t serakki_abi_version() noexcept { return 1; }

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

std::uint32_t serakki_create(std::uint32_t length) noexcept {
    return protect([&] {
        if (session.closed || session.engine)
            throw serakki::Failure(serakki::FailureCode::message, "WASM instance already used.");
        session.engine =
            serakki::Engine::create(serakki::BinaryReplyWriter::read(session.take(length)));
    });
}

std::uint32_t serakki_request(std::uint32_t operation, std::uint32_t length) noexcept {
    return protect([&] {
        if (!session.engine || session.closed)
            throw serakki::Failure(serakki::FailureCode::message, "WASM engine is unavailable.");
        const auto input = session.take(length);
        auto &engine = *session.engine;
        switch (operation) {
        case 1: {
            const auto request = serakki::BinaryReplyWriter::read(input);
            const auto flag = request.is_object() ? request.find("measure") : request.end();
            const bool measure = request.is_object() && flag != request.end() &&
                                 flag->is_boolean() && flag->get<bool>();
            std::optional<double> core_ms;
            if (measure) {
                const auto started = std::chrono::steady_clock::now();
                engine.execute(request);
                core_ms = std::chrono::duration<double, std::milli>(
                              std::chrono::steady_clock::now() - started)
                              .count();
            } else
                engine.execute(request);
            engine.append_binary_response(session.writer, core_ms);
            break;
        }
        case 2:
            engine.append_query(serakki::BinaryReplyWriter::read(input), session.writer);
            break;
        case 3:
            session.writer.value_message(engine.control(serakki::BinaryReplyWriter::read(input)));
            break;
        case 4:
        case 5:
        case 6:
            if (!input.empty())
                throw serakki::Failure(serakki::FailureCode::message, "WASM read has no input.");
            if (operation == 4)
                engine.append_snapshot(session.writer);
            else if (operation == 5) {
                auto result = engine.diagnostics();
                const auto last = session.bytes.last_completed();
                result["output"] = {{"lastCompletedBytes", last.bytes},
                                    {"lastCompletedCapacity", last.capacity},
                                    {"lastCompletedGrowths", last.growths}};
                session.writer.value_message(result);
            } else
                session.writer.value_message(engine.inspect_world());
            break;
        default:
            throw serakki::Failure(serakki::FailureCode::operation, "Unknown WASM operation.");
        }
    });
}

std::uint32_t serakki_output_pointer() noexcept {
    return static_cast<std::uint32_t>(reinterpret_cast<std::uintptr_t>(session.output().data()));
}
std::uint32_t serakki_output_length() noexcept {
    return static_cast<std::uint32_t>(session.output().size());
}

std::uint32_t serakki_close() noexcept {
    return protect([] {
        session.closed = true;
        session.engine.reset();
        session.input.reset();
        session.capacity = 0;
        session.length = 0;
        session.writer.release();
        session.bytes.release();
    });
}
}
