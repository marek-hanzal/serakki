#pragma once

#include "protocol/schema/reply.hpp"
#include "session/service/session.hpp"
#include "wire/service/writer.hpp"

#include <cstdint>
#include <memory>
#include <span>
#include <string_view>

namespace serakki::inline next {
    // A whole SKB3 reply message, borrowed until the engine's next call. A
    // non-zero `failure` means the call failed at the host level and the bytes
    // hold the SKB3 failure message the host attaches to its error.
    struct EngineReply {
        std::uint32_t failure = 0;
        std::span<const std::byte> bytes;
    };

    // The SKB3 byte boundary of one engine instance. Requests are validated here
    // before anything reaches the trusted kernel.
    class Engine {
      public:
        // Admits one constructor message. A refusal returns no engine and writes
        // the failure into the host's `output`, described by `refusal`.
        [[nodiscard]] static std::unique_ptr<Engine>
        create(std::span<const std::byte> input, Writer &output, EngineReply &refusal);

        [[nodiscard]] EngineReply command(std::span<const std::byte> input);
        [[nodiscard]] EngineReply query(std::span<const std::byte> input);
        [[nodiscard]] EngineReply control(std::span<const std::byte> input);
        [[nodiscard]] EngineReply snapshot();
        [[nodiscard]] EngineReply inspect();

        // `serakki-binary-3:<layout hash>`, compared by the host's generated codec.
        [[nodiscard]] static std::string_view wire_format();

      private:
        Engine(std::unique_ptr<Session> session, bool facts) : session_(std::move(session)), facts_(facts) {
        }

        // A whole reply message: the magic, its kind, the answered operation and the value.
        template <class Value> EngineReply reply(std::uint8_t kind, std::optional<std::uint32_t> op, const Value &value);
        template <class Result> EngineReply settle(std::uint32_t op, Settlement<Result> settlement);
        [[nodiscard]] reply::Context context() const;

        std::unique_ptr<Session> session_;
        // Whether command replies carry their committed facts.
        bool facts_ = true;
        Writer output_;
    };
} // namespace serakki::inline next
