#pragma once

#include "session/schema/command_result.hpp"
#include "wire/service/json_bytes.hpp"
#include <optional>
#include <span>
#include <vector>

namespace serakki::next {
class Failure;
class ReceiptArena;
class WorldRead;

// SKB1 writes into the same retained native output capacity as JSON snapshots.
// Cursor scratch borrows only cold error values during the synchronous write.
class BinaryReplyWriter {
  public:
    explicit BinaryReplyWriter(JsonBytes &output) : output_(output) {}
    BinaryReplyWriter(const BinaryReplyWriter &) = delete;
    BinaryReplyWriter &operator=(const BinaryReplyWriter &) = delete;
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
    void text(std::string_view value);
    void object(std::size_t fields);
    void numeric_key(DefinitionId value);
    void string_value(std::string_view value);
    void integer_value(std::uint64_t value);
    void boolean_value(bool value);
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
    JsonBytes &output_;
    std::vector<Cursor> cursors_;
};
} // namespace serakki::next
