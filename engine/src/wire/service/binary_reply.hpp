#pragma once

#include "session/schema/command_result.hpp"
#include "wire/service/wire_bytes.hpp"
#include <nlohmann/json.hpp>
#include <optional>
#include <span>
#include <vector>

namespace serakki {
class Failure;
class ReceiptArena;
class WorldRead;

// SKB2 is the sole native transport: kind 0 carries generic values and kind 1
// carries compact command receipts. Traversal scratch borrows synchronous DOMs.
class BinaryReplyWriter {
  public:
    explicit BinaryReplyWriter(WireBytes &output) : output_(output) {}
    BinaryReplyWriter(const BinaryReplyWriter &) = delete;
    BinaryReplyWriter &operator=(const BinaryReplyWriter &) = delete;
    [[nodiscard]] static nlohmann::ordered_json read(std::string_view input);
    void begin_value();
    void value_message(const nlohmann::ordered_json &value);
    void object(std::size_t fields);
    void array(std::size_t values);
    void text(std::string_view value);
    void numeric_key(std::uint64_t value);
    void string_value(std::string_view value);
    void number_value(double value);
    void integer_value(std::uint64_t value);
    void boolean_value(bool value);
    void reply(std::uint64_t sequence, Identity cursor, std::span<const std::uint32_t> published,
               const ReceiptArena &arena, const WorldRead &read, const CommandResult &result,
               const Failure *failure, std::optional<double> core_ms = {});
    void release() noexcept;

  private:
    struct Cursor {
        nlohmann::ordered_json::const_iterator next, end;
        bool object = false;
    };
    void byte(std::uint8_t value);
    void word(std::uint32_t value);
    void number(double value);
    void integer(std::uint64_t value);
    void count(std::size_t value);
    void location(BoardLocation value);
    void counter(CounterReceipt value);
    void item(const CapturedItem &value);
    void value_location(BoardLocation value);
    void value_counter(CounterReceipt value);
    void value_item(const CapturedItem &value);
    void value_item(const WorldRead &read, ItemHandle value);
    void value_interaction(const InteractionRecord &value);
    void value_moved(const MovedActor &value);
    void value_current(const CurrentActor &value);
    void value_interacted(const InteractedActor &value,
                          std::optional<DefinitionId> definition = {});
    void value_drop(const DropResult &value);
    void value_receive(const ReceiveResult &value, const ReceiptArena &arena);
    void value(const nlohmann::ordered_json &value);
    void event(const Receipt &value, const ReceiptArena &arena);
    void result(const CommandResult &value, const WorldRead &read, const ReceiptArena &arena);
    WireBytes &output_;
    std::vector<Cursor> cursors_;
    friend class WorldEncoding;
};
} // namespace serakki
