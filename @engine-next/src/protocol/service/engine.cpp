#include "protocol/service/engine.hpp"

#include "failure/schema/failure.hpp"
#include "protocol/fn/typescript_protocol.hpp"
#include "protocol/schema/reply.hpp"
#include "protocol/schema/request.hpp"
#include "wire/fn/codec.hpp"

#include <string>

namespace serakki::inline next {
    namespace {
        // Failure codes of the boundary itself (`EngineErrorCode`).
        constexpr std::uint32_t invalid_message = 0x00010001;
        constexpr std::uint32_t unsupported_operation = 0x00040001;
        constexpr std::array<std::byte, 4> magic{std::byte{'S'}, std::byte{'K'}, std::byte{'B'}, std::byte{'3'}};

        // The request body after the magic and the expected message kind, or empty when they do not match.
        std::span<const std::byte> body(std::span<const std::byte> input, reply::MessageKind kind) {
            if (input.size() < 5 || !std::equal(magic.begin(), magic.end(), input.begin()) ||
                input[4] != std::byte{static_cast<std::uint8_t>(kind)})
                return {};
            return input.subspan(5);
        }

        EngineReply failure(Writer &output, std::uint32_t code) {
            output.clear();
            output.raw(magic);
            output.byte(static_cast<std::uint8_t>(reply::MessageKind::failure));
            encode(output, Failure{BareFailure{code}});
            return {code, output.bytes()};
        }
    } // namespace

    std::unique_ptr<Engine> Engine::create(std::span<const std::byte> input, Writer &output, EngineReply &refusal) {
        const auto message = body(input, reply::MessageKind::construct);
        Reader reader(message);
        request::Construct construct;
        decode(reader, construct);
        if (message.empty() || !reader.complete()) {
            refusal = failure(output, invalid_message);
            return nullptr;
        }
        // No world session exists in this engine yet, so every admitted world is unsupported.
        refusal = failure(output, unsupported_operation);
        return nullptr;
    }

    EngineReply Engine::command(std::span<const std::byte>) {
        return failure(output_, unsupported_operation);
    }

    EngineReply Engine::query(std::span<const std::byte>) {
        return failure(output_, unsupported_operation);
    }

    EngineReply Engine::control(std::span<const std::byte>) {
        return failure(output_, unsupported_operation);
    }

    EngineReply Engine::snapshot() {
        return failure(output_, unsupported_operation);
    }

    EngineReply Engine::inspect() {
        return failure(output_, unsupported_operation);
    }

    std::string_view Engine::wire_format() {
        static const std::string format = "serakki-binary-3:" + typescript_protocol().hash;
        return format;
    }
} // namespace serakki::inline next
