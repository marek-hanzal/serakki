#include "protocol/service/engine.hpp"

#include "config/service/config.hpp"
#include "failure/schema/failure.hpp"
#include "protocol/fn/typescript_protocol.hpp"
#include "protocol/schema/reply.hpp"
#include "protocol/schema/request.hpp"
#include "wire/fn/codec.hpp"

#include <algorithm>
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
        auto compiled = Config::compile(std::move(construct.config));
        if (!compiled) {
            refusal = failure(output, compiled.error().code);
            return nullptr;
        }
        const auto *created = std::get_if<request::NewWorld>(&construct.initial);
        // Restored worlds need checkpoint admission, which this engine does not have yet.
        if (!created) {
            refusal = failure(output, unsupported_operation);
            return nullptr;
        }
        if (std::ranges::all_of(created->random, [](auto word) { return word == 0; })) {
            refusal = failure(output, invalid_message);
            return nullptr;
        }
        return std::unique_ptr<Engine>(new Engine(Session(
            std::move(*compiled),
            created->random,
            {construct.preferences.simple_mode, construct.preferences.cheats}
        )));
    }

    // Every command settles as a reply; an operation this engine lacks is refused in it.
    EngineReply Engine::command(std::span<const std::byte> input) {
        const auto message = body(input, reply::MessageKind::command);
        Reader reader(message);
        request::Command command;
        decode(reader, command);
        if (message.empty() || !reader.complete())
            return failure(output_, invalid_message);
        output_.clear();
        output_.raw(magic);
        output_.byte(static_cast<std::uint8_t>(reply::MessageKind::command));
        output_.varint(std::visit([](const auto &operation) { return operation.op; }, command));
        encode(output_, reply::CommandReply<std::monostate>{0, 0, {}, reply::Refused{BareFailure{unsupported_operation}}});
        return {0, output_.bytes()};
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
