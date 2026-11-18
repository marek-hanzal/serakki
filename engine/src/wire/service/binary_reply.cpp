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

    void BinaryReplyWriter::begin_value() {
        word(skb2::magic);
        tag(skb2::MessageKind::value);
    }

    std::size_t BinaryReplyWriter::open_array() {
        tag(skb2::ValueTag::array);
        const auto offset = output_.view().size();
        word(0);
        return offset;
    }

    void BinaryReplyWriter::close_array(std::size_t offset, std::size_t values) {
        if (values > UINT32_MAX)
            throw std::length_error("SKB2 collection exceeds its counted range.");
        auto count = static_cast<std::uint32_t>(values);
        if constexpr (std::endian::native == std::endian::big)
            count = std::byteswap(count);
        output_.write_at(offset, {reinterpret_cast<const char *>(&count), sizeof(count)});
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
        if (!valid_wire_utf8(value))
            throw Failure(FailureCode::message, "Invalid SKB2 UTF-8 output.");
        count(value.size());
        output_.raw(value);
    }

    void BinaryReplyWriter::object(std::size_t fields) {
        tag(skb2::ValueTag::object);
        count(fields);
    }

    void BinaryReplyWriter::array(std::size_t values) {
        tag(skb2::ValueTag::array);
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
        tag(skb2::ValueTag::string);
        text(value);
    }

    void BinaryReplyWriter::integer_value(std::uint64_t value) {
        tag(skb2::ValueTag::number);
        integer(value);
    }

    void BinaryReplyWriter::number_value(double value) {
        tag(skb2::ValueTag::number);
        number(value);
    }

    void BinaryReplyWriter::boolean_value(bool value) {
        tag(value ? skb2::ValueTag::true_value : skb2::ValueTag::false_value);
    }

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
        number_value(value.value.number());
        if (flags & 1U) {
            text("min");
            number_value(value.bounds.minimum / 100.0);
        }
        if (flags & 2U) {
            text("max");
            number_value(value.bounds.maximum / 100.0);
        }
    }

    void BinaryReplyWriter::value_item(const CapturedItem &value) {
        object(
            4U + (value.hold ? 1U : 0U) + (value.counters ? 1U : 0U) + (value.schedule ? 1U : 0U)
        );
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

    void BinaryReplyWriter::value_item(const WorldRead &read, ItemHandle handle, CheckpointMode mode) {
        if (!read.live(handle))
            throw std::logic_error("A stale Item cannot enter a binary result.");
        const auto &world = read.world_;
        const auto identity = read.at(world.identities_, handle.slot);
        const auto hold = mode == CheckpointMode::exact ? read.at(world.holds_, handle.slot) : 0;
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
                        {read.at(column.values, handle.slot), read.at(column.bounds, handle.slot)}
                    );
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
                const auto &interval =
                    world.catalog_.interval_at_receipt(identity.definition, ordinal);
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
                        tag(skb2::EventTag::job_started);
                        break;
                    case WorkEvent::completed:
                        tag(skb2::EventTag::job_completed);
                        break;
                    case WorkEvent::owner_removed:
                    case WorkEvent::cancelled:
                        tag(skb2::EventTag::job_aborted);
                        break;
                    }
                    integer(entry.space);
                    integer(entry.job);
                    integer(entry.owner);
                    word(entry.definition);
                    word(entry.recipe);
                    if (entry.event == WorkEvent::owner_removed ||
                        entry.event == WorkEvent::cancelled)
                        byte(entry.event == WorkEvent::cancelled ? 1 : 0);
                } else if constexpr (std::is_same_v<T, ResetRecord>) {
                    tag(skb2::EventTag::space_reset);
                    integer(entry.space);
                    word(entry.definition);
                } else if constexpr (std::is_same_v<T, MovementRecord> ||
                                     std::is_same_v<T, PlacementRecord>) {
                    tag(std::is_same_v<T, MovementRecord> ? skb2::EventTag::item_moved : skb2::EventTag::item_placed);
                    integer(entry.item);
                    word(entry.definition);
                    location(entry.previous);
                    location(entry.location);
                    if constexpr (std::is_same_v<T, PlacementRecord>)
                        integer(entry.origin);
                } else if constexpr (std::is_same_v<T, SwapRecord>) {
                    tag(skb2::EventTag::item_swapped);
                    integer(entry.source);
                    word(entry.source_definition);
                    integer(entry.target);
                    word(entry.target_definition);
                    location(entry.source_location);
                    location(entry.target_location);
                } else if constexpr (std::is_same_v<T, InteractionRecord>) {
                    tag(skb2::EventTag::item_interacted);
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
                    tag(skb2::EventTag::item_disappeared);
                    integer(entry.location.space);
                    integer(entry.item);
                    word(entry.definition);
                    location(entry.location);
                } else if constexpr (std::is_same_v<T, CounterRecord>) {
                    tag(skb2::EventTag::counter_changed);
                    integer(entry.item);
                    word(entry.definition);
                    word(entry.counter);
                    counter(entry.previous);
                    counter(entry.state);
                } else if constexpr (std::is_same_v<T, RemovalRecord>) {
                    tag(skb2::EventTag::item_removed);
                    item(arena.capture(entry.capture));
                } else if constexpr (std::is_same_v<T, CreationRecord>) {
                    tag(skb2::EventTag::item_spawned);
                    integer(entry.item);
                    word(entry.definition);
                    integer(entry.origin);
                    location(entry.location);
                } else if constexpr (std::is_same_v<T, ConsumptionRecord>) {
                    tag(skb2::EventTag::item_consumed);
                    integer(entry.space);
                    integer(entry.source);
                    integer(entry.consumer);
                    word(entry.definition);
                    location(entry.location);
                } else if constexpr (std::is_same_v<T, NavigationRecord>) {
                    tag(skb2::EventTag::current_space_changed);
                    integer(entry.previous);
                    integer(entry.current);
                    byte(entry.destroyed_definition ? 1 : 0);
                    if (entry.destroyed_definition)
                        word(entry.destroyed_definition);
                } else
                    static_assert(std::is_same_v<T, void>);
            },
            receipt
        );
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

    void BinaryReplyWriter::value_interacted(
        const InteractedActor &entry,
        std::optional<DefinitionId> definition
    ) {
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
            null_value();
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
            drop
        );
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

    void BinaryReplyWriter::result(
        const CommandResult &reply,
        const WorldRead &read,
        const ReceiptArena &arena
    ) {
        std::visit(
            [&](const auto &entry) {
                using T = std::decay_t<decltype(entry)>;
                if constexpr (std::is_same_v<T, std::monostate>)
                    null_value();
                else if constexpr (std::is_same_v<T, bool>)
                    boolean_value(entry);
                else if constexpr (std::is_same_v<T, AdvanceResult>)
                    integer_value(entry.simulated_ms);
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
                else if constexpr (std::is_same_v<T, PaidJob>)
                    value_job(entry);
                else if constexpr (std::is_same_v<T, HoldResult>) {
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
            reply
        );
    }

    void BinaryReplyWriter::value_job(const PaidJob &job) {
        object(5);
        field("id", job.id);
        field("ownerItemId", job.owner);
        field("productionUid", job.recipe);
        field("durationMs", job.duration_ms);
        field("remainingMs", job.remaining_ms);
    }

    void BinaryReplyWriter::reply(
        std::uint64_t sequence,
        Identity cursor,
        std::span<const std::uint32_t> published,
        const ReceiptArena &arena,
        const WorldRead &read,
        const CommandResult &command_result,
        const Failure *failure,
        std::optional<double> core_ms
    ) {
        word(skb2::magic);
        tag(skb2::MessageKind::command_reply);
        byte(core_ms ? 1 : 0);
        integer(sequence);
        integer(cursor);
        count(published.size());
        for (const auto index : published)
            event(arena.at(index), arena);
        byte(failure ? 1 : 0);
        if (failure)
            this->failure(*failure);
        else
            result(command_result, read, arena);
        if (core_ms) {
            if (*core_ms < 0)
                throw std::logic_error("A negative core duration cannot enter SKB2.");
            number(*core_ms);
        }
    }
} // namespace serakki
