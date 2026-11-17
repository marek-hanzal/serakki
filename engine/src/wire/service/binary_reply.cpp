#include "wire/service/binary_reply.hpp"

#include "game_error/error/failure.hpp"
#include "receipt/service/receipt_arena.hpp"
#include "world/service/world.hpp"
#include <algorithm>
#include <array>
#include <bit>
#include <charconv>
#include <cmath>
#include <cstring>
#include <limits>
#include <stdexcept>
#include <type_traits>
#include <utility>

namespace serakki {
namespace {
using Json = nlohmann::ordered_json;
constexpr std::uint32_t magic = UINT32_C(0x32424b53);

[[noreturn]] void malformed() {
    throw Failure(FailureCode::message, "Input must be a complete SKB2 generic value.");
}

void require_utf8(std::string_view text) {
    for (std::size_t index = 0; index < text.size();) {
        const auto first = static_cast<unsigned char>(text[index]);
        if (first < 0x80) {
            ++index;
            continue;
        }
        const std::size_t width = first >= 0xc2 && first <= 0xdf   ? 2
                                  : first >= 0xe0 && first <= 0xef ? 3
                                  : first >= 0xf0 && first <= 0xf4 ? 4
                                                                   : 0;
        if (width == 0 || width > text.size() - index)
            malformed();
        for (std::size_t offset = 1; offset < width; ++offset) {
            const auto byte = static_cast<unsigned char>(text[index + offset]);
            if (byte < 0x80 || byte > 0xbf ||
                (offset == 1 && ((first == 0xe0 && byte < 0xa0) || (first == 0xed && byte > 0x9f) ||
                                 (first == 0xf0 && byte < 0x90) || (first == 0xf4 && byte > 0x8f))))
                malformed();
        }
        index += width;
    }
}

std::optional<std::uint32_t> array_index(std::string_view key) noexcept {
    if (key.empty() || key.size() > 10 || (key.size() != 1 && key.front() == '0'))
        return {};
    std::uint64_t index = 0;
    for (const auto character : key) {
        if (character < '0' || character > '9')
            return {};
        index = index * 10 + static_cast<unsigned>(character - '0');
    }
    if (index >= UINT32_MAX)
        return {};
    return static_cast<std::uint32_t>(index);
}

// Binary object insertion follows JS own-key enumeration, including objects
// authored by another binary producer rather than the canonical JS encoder.
void order_object(Json &object) {
    bool ordinary_seen = false, reorder = false;
    std::optional<std::uint32_t> previous;
    for (auto entry = object.begin(); entry != object.end(); ++entry) {
        if (const auto index = array_index(entry.key())) {
            reorder = reorder || ordinary_seen || (previous && *index < *previous);
            previous = index;
        } else
            ordinary_seen = true;
    }
    if (!reorder)
        return;
    std::vector<std::pair<std::uint32_t, std::string_view>> indices;
    indices.reserve(object.size());
    for (auto entry = object.begin(); entry != object.end(); ++entry)
        if (const auto index = array_index(entry.key()))
            indices.emplace_back(*index, entry.key());
    std::ranges::sort(indices, {}, &std::pair<std::uint32_t, std::string_view>::first);
    Json ordered = Json::object();
    ordered.get_ref<Json::object_t &>().reserve(object.size());
    for (const auto &[index, key] : indices) {
        static_cast<void>(index);
        ordered[std::string(key)] = std::move(object.at(key));
    }
    for (auto entry = object.begin(); entry != object.end(); ++entry)
        if (!array_index(entry.key()))
            ordered[entry.key()] = std::move(entry.value());
    object = std::move(ordered);
}

class ValueReader {
  public:
    explicit ValueReader(std::string_view input) : input_(input) {}
    Json read() {
        if (word() != magic || byte() != 0)
            malformed();
        Json result;
        Json *pending = &result;
        std::vector<Frame> frames;
        while (pending) {
            const auto tag = byte();
            switch (tag) {
            case 0:
                *pending = nullptr;
                break;
            case 1:
                *pending = false;
                break;
            case 2:
                *pending = true;
                break;
            case 3:
                *pending = number();
                break;
            case 4:
                *pending = text();
                break;
            case 5:
            case 6: {
                const bool object = tag == 6;
                const auto count = word();
                // Every array value needs a tag; every object entry also needs
                // a key length. Validate before reserving from an untrusted u32.
                if (count > (input_.size() - position_) / (object ? 5U : 1U))
                    malformed();
                *pending = object ? Json::object() : Json::array();
                if (object)
                    pending->get_ref<Json::object_t &>().reserve(count);
                else
                    pending->get_ref<Json::array_t &>().reserve(count);
                frames.push_back({pending, count, object});
                break;
            }
            default:
                malformed();
            }
            pending = nullptr;
            while (!frames.empty()) {
                auto &frame = frames.back();
                if (frame.remaining == 0) {
                    if (frame.object)
                        order_object(*frame.value);
                    frames.pop_back();
                } else {
                    --frame.remaining;
                    if (frame.object)
                        pending = &(*frame.value)[text()];
                    else {
                        frame.value->push_back(nullptr);
                        pending = &frame.value->back();
                    }
                    break;
                }
            }
        }
        if (position_ != input_.size())
            malformed();
        return result;
    }

  private:
    struct Frame {
        Json *value;
        std::uint32_t remaining;
        bool object;
    };
    std::string_view take(std::size_t count) {
        if (count > input_.size() - position_)
            malformed();
        const auto value = input_.substr(position_, count);
        position_ += count;
        return value;
    }
    std::uint8_t byte() { return static_cast<std::uint8_t>(take(1).front()); }
    std::uint32_t word() {
        std::uint32_t value = 0;
        const auto bytes = take(sizeof(value));
        std::memcpy(&value, bytes.data(), sizeof(value));
        if constexpr (std::endian::native == std::endian::big)
            value = std::byteswap(value);
        return value;
    }
    double number() {
        std::uint64_t bits = 0;
        const auto bytes = take(sizeof(bits));
        std::memcpy(&bits, bytes.data(), sizeof(bits));
        if constexpr (std::endian::native == std::endian::big)
            bits = std::byteswap(bits);
        const auto value = std::bit_cast<double>(bits);
        if (!std::isfinite(value))
            malformed();
        return value;
    }
    std::string text() {
        const auto value = take(word());
        require_utf8(value);
        return std::string(value);
    }
    std::string_view input_;
    std::size_t position_ = 0;
};

std::string_view drop_reason(DropRejectedReason reason) {
    switch (reason) {
    case DropRejectedReason::occupied:
        return "occupied";
    case DropRejectedReason::blocked:
        return "blocked";
    case DropRejectedReason::stale_source:
        return "stale-source";
    case DropRejectedReason::stale_target:
        return "stale-target";
    case DropRejectedReason::invalid_target:
        return "invalid-target";
    }
    std::unreachable();
}
} // namespace

Json BinaryReplyWriter::read(std::string_view input) { return ValueReader(input).read(); }
void BinaryReplyWriter::begin_value() {
    word(magic);
    byte(0);
}
void BinaryReplyWriter::value_message(const Json &root) {
    begin_value();
    value(root);
}
void BinaryReplyWriter::byte(std::uint8_t value) {
    output_.raw({reinterpret_cast<const char *>(&value), sizeof(value)});
}
void BinaryReplyWriter::word(std::uint32_t value) {
    if constexpr (std::endian::native == std::endian::big)
        value = std::byteswap(value);
    output_.raw({reinterpret_cast<const char *>(&value), sizeof(value)});
}
void BinaryReplyWriter::number(double value) {
    static_assert(sizeof(double) == 8 && std::numeric_limits<double>::is_iec559);
    if (!std::isfinite(value))
        throw std::logic_error("A nonfinite number cannot enter SKB2.");
    auto bits = std::bit_cast<std::uint64_t>(value);
    if constexpr (std::endian::native == std::endian::big)
        bits = std::byteswap(bits);
    output_.raw({reinterpret_cast<const char *>(&bits), sizeof(bits)});
}
void BinaryReplyWriter::integer(std::uint64_t value) {
    if (value > last_identity)
        throw std::logic_error("An SKB2 identity exceeds the admitted safe integer domain.");
    number(static_cast<double>(value));
}
void BinaryReplyWriter::count(std::size_t value) {
    if (value > std::numeric_limits<std::uint32_t>::max())
        throw std::length_error("SKB2 output capacity exhausted.");
    word(static_cast<std::uint32_t>(value));
}
void BinaryReplyWriter::text(std::string_view value) {
    require_utf8(value);
    count(value.size());
    output_.raw(value);
}
void BinaryReplyWriter::object(std::size_t fields) {
    byte(6);
    count(fields);
}
void BinaryReplyWriter::array(std::size_t values) {
    byte(5);
    count(values);
}
void BinaryReplyWriter::numeric_key(std::uint64_t value) {
    std::array<char, 20> digits{};
    const auto encoded = std::to_chars(digits.data(), digits.data() + digits.size(), value);
    if (encoded.ec != std::errc{})
        throw std::logic_error("An admitted UID did not fit its decimal key.");
    text({digits.data(), static_cast<std::size_t>(encoded.ptr - digits.data())});
}
void BinaryReplyWriter::string_value(std::string_view value) {
    byte(4);
    text(value);
}
void BinaryReplyWriter::integer_value(std::uint64_t value) {
    byte(3);
    integer(value);
}
void BinaryReplyWriter::number_value(double value) {
    byte(3);
    number(value);
}
void BinaryReplyWriter::boolean_value(bool value) { byte(value ? 2 : 1); }
void BinaryReplyWriter::location(BoardLocation value) {
    integer(value.space);
    integer(value.x);
    integer(value.y);
}
void BinaryReplyWriter::counter(CounterReceipt value) {
    const auto flags = static_cast<unsigned>(value.bounds.present);
    byte(static_cast<std::uint8_t>(flags));
    number(value.value.number());
    if (flags & 1U)
        number(value.bounds.minimum / 100.0);
    if (flags & 2U)
        number(value.bounds.maximum / 100.0);
}
void BinaryReplyWriter::item(const CapturedItem &value) {
    integer(value.id);
    integer(value.revision);
    const unsigned flags =
        (value.hold ? 1U : 0U) | (value.counters ? 2U : 0U) | (value.schedule ? 4U : 0U);
    byte(static_cast<std::uint8_t>(flags));
    if (value.hold)
        integer(value.hold);
    word(value.definition);
    location(value.location);
    if (value.counters) {
        count(value.counters->size());
        for (const auto &entry : *value.counters) {
            word(entry.uid);
            counter(entry.state);
        }
    }
    if (value.schedule) {
        count(value.schedule->size());
        for (const auto &entry : *value.schedule) {
            word(entry.uid);
            integer(entry.remaining_ms);
        }
    }
}
void BinaryReplyWriter::value_location(BoardLocation value) {
    object(2);
    text("space");
    integer_value(value.space);
    text("position");
    object(2);
    text("x");
    integer_value(value.x);
    text("y");
    integer_value(value.y);
}
void BinaryReplyWriter::value_counter(CounterReceipt value) {
    const auto flags = static_cast<unsigned>(value.bounds.present);
    object(1U + ((flags & 1U) ? 1U : 0U) + ((flags & 2U) ? 1U : 0U));
    text("value");
    byte(3);
    number(value.value.number());
    if (flags & 1U) {
        text("min");
        byte(3);
        number(value.bounds.minimum / 100.0);
    }
    if (flags & 2U) {
        text("max");
        byte(3);
        number(value.bounds.maximum / 100.0);
    }
}
void BinaryReplyWriter::value_item(const CapturedItem &value) {
    object(4U + (value.hold ? 1U : 0U) + (value.counters ? 1U : 0U) + (value.schedule ? 1U : 0U));
    text("id");
    integer_value(value.id);
    text("revision");
    integer_value(value.revision);
    if (value.hold) {
        text("itemHoldId");
        integer_value(value.hold);
    }
    text("itemUid");
    integer_value(value.definition);
    text("location");
    value_location(value.location);
    if (value.counters) {
        text("counters");
        object(value.counters->size());
        for (const auto &entry : *value.counters) {
            numeric_key(entry.uid);
            value_counter(entry.state);
        }
    }
    if (value.schedule) {
        text("schedule");
        object(value.schedule->size());
        for (const auto &entry : *value.schedule) {
            numeric_key(entry.uid);
            object(1);
            text("remainingMs");
            integer_value(entry.remaining_ms);
        }
    }
}
void BinaryReplyWriter::value_item(const WorldRead &read, ItemHandle handle) {
    if (!read.live(handle))
        throw std::logic_error("A stale Item cannot enter a binary result.");
    const auto &world = read.world_;
    const auto identity = read.at(world.identities_, handle.slot);
    const auto hold = read.at(world.holds_, handle.slot);
    const auto owned = read.at(world.ownership_, handle.slot);
    const auto flags = static_cast<unsigned>(owned.presence);
    const bool counters = (flags & static_cast<unsigned>(World::ItemOwnership::counters)) != 0;
    const bool schedule = (flags & static_cast<unsigned>(World::ItemOwnership::schedule)) != 0;
    object(4U + (hold ? 1U : 0U) + (counters ? 1U : 0U) + (schedule ? 1U : 0U));
    text("id");
    integer_value(identity.id);
    text("revision");
    integer_value(read.revision(handle));
    if (hold) {
        text("itemHoldId");
        integer_value(hold);
    }
    text("itemUid");
    integer_value(world.catalog_.item_at(identity.definition).uid);
    text("location");
    value_location(read.location(handle));
    if (counters) {
        text("counters");
        object(owned.counter_count);
        for (auto member = owned.counter_head; member != no_slot;) {
            const auto row = read.at(world.counter_members_, member);
            numeric_key(row.uid);
            if (row.counter == missing_catalog_slot)
                value_counter(read.at(world.foreign_counters_, member));
            else {
                const auto &column = world.counters_[row.counter];
                value_counter(
                    {read.at(column.values, handle.slot), read.at(column.bounds, handle.slot)});
            }
            member = row.next;
        }
    }
    if (schedule) {
        const auto &definition = world.catalog_.item_at(identity.definition);
        text("schedule");
        object(definition.interval_receipts.size());
        for (std::size_t index = 0; index < definition.interval_receipts.size(); ++index) {
            const auto ordinal = static_cast<CatalogSlot>(index);
            const auto &interval = world.catalog_.interval_at_receipt(identity.definition, ordinal);
            if (!interval.uid)
                throw std::logic_error("An admitted timer lost its UID.");
            numeric_key(*interval.uid);
            object(1);
            text("remainingMs");
            integer_value(read.timer_remaining(handle, ordinal));
        }
    }
}
void BinaryReplyWriter::event(const Receipt &receipt, const ReceiptArena &arena) {
    std::visit(
        [&](const auto &entry) {
            using T = std::decay_t<decltype(entry)>;
            if constexpr (std::is_same_v<T, std::monostate>) {
                throw std::logic_error("An unfilled receipt cannot enter a binary reply.");
            } else if constexpr (std::is_same_v<T, WorkRecord>) {
                switch (entry.event) {
                case WorkEvent::admitted:
                    byte(0);
                    break;
                case WorkEvent::completed:
                    byte(1);
                    break;
                case WorkEvent::owner_removed:
                case WorkEvent::cancelled:
                    byte(2);
                    break;
                }
                integer(entry.space);
                integer(entry.job);
                integer(entry.owner);
                word(entry.definition);
                word(entry.recipe);
                if (entry.event == WorkEvent::owner_removed || entry.event == WorkEvent::cancelled)
                    byte(entry.event == WorkEvent::cancelled ? 1 : 0);
            } else if constexpr (std::is_same_v<T, ResetRecord>) {
                byte(3);
                integer(entry.space);
                word(entry.definition);
            } else if constexpr (std::is_same_v<T, MovementRecord> ||
                                 std::is_same_v<T, PlacementRecord>) {
                byte(std::is_same_v<T, MovementRecord> ? 4 : 5);
                integer(entry.item);
                word(entry.definition);
                location(entry.previous);
                location(entry.location);
                if constexpr (std::is_same_v<T, PlacementRecord>)
                    integer(entry.origin);
            } else if constexpr (std::is_same_v<T, SwapRecord>) {
                byte(6);
                integer(entry.source);
                word(entry.source_definition);
                integer(entry.target);
                word(entry.target_definition);
                location(entry.source_location);
                location(entry.target_location);
            } else if constexpr (std::is_same_v<T, InteractionRecord>) {
                byte(7);
                integer(entry.space);
                integer(entry.source);
                word(entry.source_definition);
                integer(entry.target);
                word(entry.target_definition);
                word(entry.rule);
                const unsigned flags = (entry.receive ? 1U : 0U) | (entry.via_move ? 2U : 0U) |
                                       (entry.target_location.space ? 4U : 0U);
                byte(static_cast<std::uint8_t>(flags));
                if (entry.target_location.space)
                    location(entry.target_location);
            } else if constexpr (std::is_same_v<T, RetirementRecord>) {
                byte(8);
                integer(entry.location.space);
                integer(entry.item);
                word(entry.definition);
                location(entry.location);
            } else if constexpr (std::is_same_v<T, CounterRecord>) {
                byte(9);
                integer(entry.item);
                word(entry.definition);
                word(entry.counter);
                counter(entry.previous);
                counter(entry.state);
            } else if constexpr (std::is_same_v<T, RemovalRecord>) {
                byte(10);
                item(arena.capture(entry.capture));
            } else if constexpr (std::is_same_v<T, CreationRecord>) {
                byte(11);
                integer(entry.item);
                word(entry.definition);
                integer(entry.origin);
                location(entry.location);
            } else if constexpr (std::is_same_v<T, ConsumptionRecord>) {
                byte(12);
                integer(entry.space);
                integer(entry.source);
                integer(entry.consumer);
                word(entry.definition);
                location(entry.location);
            } else if constexpr (std::is_same_v<T, NavigationRecord>) {
                byte(13);
                integer(entry.previous);
                integer(entry.current);
                byte(entry.destroyed_definition ? 1 : 0);
                if (entry.destroyed_definition)
                    word(entry.destroyed_definition);
            } else
                static_assert(std::is_same_v<T, void>);
        },
        receipt);
}
void BinaryReplyWriter::value_interaction(const InteractionRecord &entry) {
    object(8U + (entry.via_move ? 1U : 0U) + (entry.target_location.space ? 1U : 0U));
    text("type");
    string_value("item:interacted");
    text("space");
    integer_value(entry.space);
    text("sourceItemId");
    integer_value(entry.source);
    text("sourceItemUid");
    integer_value(entry.source_definition);
    text("targetItemId");
    integer_value(entry.target);
    text("targetItemUid");
    integer_value(entry.target_definition);
    text("interactionUid");
    integer_value(entry.rule);
    text("on");
    string_value(entry.receive ? "receive" : "apply");
    if (entry.via_move) {
        text("via");
        string_value("move");
    }
    if (entry.target_location.space) {
        text("targetLocation");
        value_location(entry.target_location);
    }
}
void BinaryReplyWriter::value_moved(const MovedActor &entry) {
    object(4);
    text("itemId");
    integer_value(entry.id);
    text("revision");
    integer_value(entry.revision);
    text("previousLocation");
    value_location(entry.previous);
    text("location");
    value_location(entry.location);
}
void BinaryReplyWriter::value_current(const CurrentActor &entry) {
    object(4);
    text("itemId");
    integer_value(entry.id);
    text("itemUid");
    integer_value(entry.definition);
    text("revision");
    integer_value(entry.revision);
    text("location");
    value_location(entry.location);
}
void BinaryReplyWriter::value_interacted(const InteractedActor &entry,
                                         std::optional<DefinitionId> definition) {
    object(definition ? 5 : 4);
    text("itemId");
    integer_value(entry.id);
    text("previousRevision");
    integer_value(entry.previous_revision);
    text("previousLocation");
    value_location(entry.previous);
    text("current");
    if (entry.current)
        value_current(*entry.current);
    else
        byte(0);
    if (definition) {
        text("itemUid");
        integer_value(*definition);
    }
}
void BinaryReplyWriter::value_drop(const DropResult &drop) {
    std::visit(
        [&](const auto &entry) {
            using T = std::decay_t<decltype(entry)>;
            if constexpr (std::is_same_v<T, DropMoved>) {
                object(5);
                text("itemId");
                integer_value(entry.actor.id);
                text("revision");
                integer_value(entry.actor.revision);
                text("previousLocation");
                value_location(entry.actor.previous);
                text("location");
                value_location(entry.actor.location);
                text("kind");
                string_value("move");
            } else if constexpr (std::is_same_v<T, DropSwapped>) {
                object(3);
                text("kind");
                string_value("swap");
                text("source");
                value_moved(entry.source);
                text("target");
                value_moved(entry.target);
            } else if constexpr (std::is_same_v<T, DropInteracted>) {
                object(5);
                text("kind");
                string_value("interaction");
                text("interactionUid");
                integer_value(entry.rule);
                text("on");
                string_value(entry.on == ContactOn::apply ? "apply" : "receive");
                text("source");
                value_interacted(entry.source);
                text("target");
                value_interacted(entry.target.actor, entry.target.definition);
            } else if constexpr (std::is_same_v<T, DropIgnored>) {
                object(4);
                text("kind");
                string_value("ignored");
                text("reason");
                string_value("same-location");
                text("itemId");
                integer_value(entry.id);
                text("location");
                value_location(entry.location);
            } else if constexpr (std::is_same_v<T, DropRejected>) {
                object(entry.target ? 4 : 3);
                text("kind");
                string_value("reject");
                text("reason");
                string_value(drop_reason(entry.reason));
                text("itemId");
                integer_value(entry.id);
                if (entry.target) {
                    text("targetItemId");
                    integer_value(entry.target);
                }
            } else
                static_assert(std::is_same_v<T, void>);
        },
        drop);
}
void BinaryReplyWriter::value_receive(const ReceiveResult &entry, const ReceiptArena &arena) {
    object(3U + (entry.source_after ? 1U : 0U) + (entry.target_after ? 1U : 0U));
    text("event");
    value_interaction(entry.event);
    text("sourceBefore");
    value_item(arena.capture(entry.source_before));
    text("targetBefore");
    value_item(arena.capture(entry.target_before));
    if (entry.source_after) {
        text("sourceAfter");
        value_item(arena.capture(*entry.source_after));
    }
    if (entry.target_after) {
        text("targetAfter");
        value_item(arena.capture(*entry.target_after));
    }
}
void BinaryReplyWriter::result(const CommandResult &reply, const WorldRead &read,
                               const ReceiptArena &arena) {
    std::visit(
        [&](const auto &entry) {
            using T = std::decay_t<decltype(entry)>;
            if constexpr (std::is_same_v<T, std::monostate>)
                byte(0);
            else if constexpr (std::is_same_v<T, bool>)
                boolean_value(entry);
            else if constexpr (std::is_same_v<T, CheatsResult>) {
                object(2);
                text("everEnabled");
                boolean_value(entry.ever_enabled);
                text("speedUpGameplay");
                boolean_value(entry.speed_up);
            } else if constexpr (std::is_same_v<T, ItemHandle>)
                value_item(read, entry);
            else if constexpr (std::is_same_v<T, TerminalResult>)
                value_item(arena.capture(entry.capture));
            else if constexpr (std::is_same_v<T, PaidJob>) {
                object(5);
                text("id");
                integer_value(entry.id);
                text("ownerItemId");
                integer_value(entry.owner);
                text("productionUid");
                integer_value(entry.recipe);
                text("durationMs");
                integer_value(entry.duration_ms);
                text("remainingMs");
                integer_value(entry.remaining_ms);
            } else if constexpr (std::is_same_v<T, HoldResult>) {
                object(2);
                text("itemId");
                integer_value(entry.item);
                text("holdId");
                integer_value(entry.hold);
            } else if constexpr (std::is_same_v<T, RelocationResult>) {
                object(4);
                text("itemId");
                integer_value(entry.item);
                text("itemUid");
                integer_value(entry.definition);
                text("previousLocation");
                value_location(entry.previous);
                text("location");
                value_location(entry.location);
            } else if constexpr (std::is_same_v<T, DropResult>)
                value_drop(entry);
            else if constexpr (std::is_same_v<T, ReceiveResult>)
                value_receive(entry, arena);
            else if constexpr (std::is_same_v<T, ActivationResult>) {
                switch (entry) {
                case ActivationResult::open_detail:
                    string_value("open-detail");
                    break;
                case ActivationResult::accepted:
                    string_value("accepted");
                    break;
                case ActivationResult::stale:
                    string_value("stale");
                    break;
                }
            } else
                static_assert(std::is_same_v<T, void>);
        },
        reply);
}
void BinaryReplyWriter::value(const nlohmann::ordered_json &root) {
    cursors_.clear();
    try {
        const auto *current = &root;
        while (current) {
            using Kind = nlohmann::ordered_json::value_t;
            switch (current->type()) {
            case Kind::null:
                byte(0);
                break;
            case Kind::boolean:
                boolean_value(current->get<bool>());
                break;
            case Kind::number_integer:
            case Kind::number_unsigned:
            case Kind::number_float:
                byte(3);
                number(current->get<double>());
                break;
            case Kind::string:
                string_value(current->get_ref<const std::string &>());
                break;
            case Kind::array:
            case Kind::object: {
                const bool is_object = current->is_object();
                byte(is_object ? 6 : 5);
                count(current->size());
                if (!current->empty())
                    cursors_.push_back({current->begin(), current->end(), is_object});
                break;
            }
            case Kind::binary:
            case Kind::discarded:
                throw std::logic_error("A non-data value cannot enter SKB2.");
            }
            current = nullptr;
            while (!cursors_.empty()) {
                auto &cursor = cursors_.back();
                if (cursor.next == cursor.end) {
                    cursors_.pop_back();
                    continue;
                }
                const auto entry = cursor.next++;
                if (cursor.object)
                    text(entry.key());
                current = &*entry;
                break;
            }
        }
    } catch (...) {
        cursors_.clear();
        throw;
    }
}
void BinaryReplyWriter::reply(std::uint64_t sequence, Identity cursor,
                              std::span<const std::uint32_t> published, const ReceiptArena &arena,
                              const WorldRead &read, const CommandResult &command_result,
                              const Failure *failure, std::optional<double> core_ms) {
    word(magic);
    byte(1);
    byte(core_ms ? 1 : 0);
    integer(sequence);
    integer(cursor);
    count(published.size());
    for (const auto index : published)
        event(arena.at(index), arena);
    byte(failure ? 1 : 0);
    if (failure)
        value(failure->wire());
    else
        result(command_result, read, arena);
    if (core_ms) {
        if (*core_ms < 0)
            throw std::logic_error("A negative core duration cannot enter SKB2.");
        number(*core_ms);
    }
}
void BinaryReplyWriter::release() noexcept { std::vector<Cursor>{}.swap(cursors_); }
} // namespace serakki
