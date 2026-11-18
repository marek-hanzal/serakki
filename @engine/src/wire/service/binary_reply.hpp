#pragma once

#include "session/schema/command_result.hpp"
#include "wire/schema/skb2.hpp"
#include "wire/service/wire_bytes.hpp"
#include <concepts>
#include <optional>
#include <span>
#include <utility>

namespace serakki {
    class Failure;
    class ReceiptArena;
    class WorldRead;
    struct PaidJob;
    enum class CheckpointMode { exact, durable };

    // SKB2 is the sole native transport: kind 0 carries generic values and kind 1
    // carries compact command receipts. Producers append directly to owned bytes.
    class BinaryReplyWriter {
      public:
        explicit BinaryReplyWriter(WireBytes &output) : output_(output) {
        }

        BinaryReplyWriter(const BinaryReplyWriter &) = delete;
        BinaryReplyWriter &operator=(const BinaryReplyWriter &) = delete;
        void begin_value();
        void object(std::size_t fields);
        void array(std::size_t values);
        [[nodiscard]] std::size_t open_array();
        void close_array(std::size_t offset, std::size_t values);

        void null_value() {
            tag(skb2::ValueTag::null);
        }

        void text(std::string_view value);
        void numeric_key(std::uint64_t value);
        void string_value(std::string_view value);
        void number_value(double value);
        void integer_value(std::uint64_t value);
        void boolean_value(bool value);

        void field(std::string_view key, std::string_view value) {
            text(key);
            string_value(value);
        }

        void field(std::string_view key, const char *value) {
            field(key, std::string_view(value));
        }

        void field(std::string_view key, bool value) {
            text(key);
            boolean_value(value);
        }

        void field(std::string_view key, double value) {
            text(key);
            number_value(value);
        }

        template <std::integral T> void field(std::string_view key, T value) {
            field(key, static_cast<double>(value));
        }

        void field(std::string_view key, std::nullptr_t) {
            text(key);
            null_value();
        }

        void value_location(BoardLocation value);
        void value_item(const CapturedItem &value);
        void value_item(const WorldRead &read, ItemHandle value, CheckpointMode mode = CheckpointMode::exact);
        void value_job(const PaidJob &value);
        void failure(const Failure &error);

        [[nodiscard]] WireBytesStatistics last_completed() const {
            return output_.last_completed();
        }

        void reply(
            std::uint64_t sequence,
            Identity cursor,
            std::span<const std::uint32_t> published,
            const ReceiptArena &arena,
            const WorldRead &read,
            const CommandResult &result,
            const Failure *failure,
            std::optional<double> core_ms = {}
        );

      private:
        template <typename Tag> void tag(Tag value) {
            byte(std::to_underlying(value));
        }

        void byte(std::uint8_t value);
        void word(std::uint32_t value);
        void number(double value);
        void integer(std::uint64_t value);
        void count(std::size_t value);
        void location(BoardLocation value);
        void counter(CounterReceipt value);
        void item(const CapturedItem &value);
        void value_counter(CounterReceipt value);
        void value_interaction(const InteractionRecord &value);
        void value_moved(const MovedActor &value);
        void value_current(const CurrentActor &value);
        void
        value_interacted(const InteractedActor &value, std::optional<DefinitionId> definition = {});
        void value_drop(const DropResult &value);
        void value_receive(const ReceiveResult &value, const ReceiptArena &arena);
        void event(const Receipt &value, const ReceiptArena &arena);
        void result(const CommandResult &value, const WorldRead &read, const ReceiptArena &arena);
        WireBytes &output_;
    };
} // namespace serakki
