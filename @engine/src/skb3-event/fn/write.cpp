#include "skb3-event/fn/write.hpp"

#include "board-location/fn/write.hpp"
#include "counter-state/fn/write.hpp"
#include "item-record/fn/write.hpp"
#include "item-state/fn/write.hpp"
#include "record/schema/record.hpp"
#include "record/schema/records.hpp"
#include "skb3-event/schema/tag.hpp"
#include "skb3-writer/fn/write.hpp"

#include <cstdint>
#include <stdexcept>
#include <type_traits>
#include <variant>
#include <vector>

namespace serakki::skb3::event {

    using serakki::counter::record::CounterChangeRecord;
    using serakki::item::record::ConsumeRecord;
    using serakki::item::record::DisappearRecord;
    using serakki::item::record::InteractionRecord;
    using serakki::item::record::MoveRecord;
    using serakki::item::record::PlaceRecord;
    using serakki::item::record::RemoveRecord;
    using serakki::item::record::SpawnRecord;
    using serakki::item::record::SwapRecord;
    using serakki::job::record::JobRecord;
    using serakki::space::record::NavigationRecord;
    using serakki::space::record::ResetRecord;

    void write(Writer &writer, const serakki::record::Record &record, const serakki::record::Records &records) {
        std::visit(
            [&](const auto &entry) {
                using RecordType = std::decay_t<decltype(entry)>;
                if constexpr (std::is_same_v<RecordType, std::monostate>) {
                    throw std::logic_error("Unfilled record in event stream.");
                } else if constexpr (std::is_same_v<RecordType, JobRecord>) {
                    switch (entry.kind) {
                    case JobRecord::Kind::started:
                        writer::u8(writer, static_cast<std::uint8_t>(Tag::job_started));
                        break;
                    case JobRecord::Kind::completed:
                        writer::u8(writer, static_cast<std::uint8_t>(Tag::job_completed));
                        break;
                    case JobRecord::Kind::owner_removed:
                    case JobRecord::Kind::cancelled:
                        writer::u8(writer, static_cast<std::uint8_t>(Tag::job_aborted));
                        break;
                    }
                    writer::varint(writer, entry.space);
                    writer::varint(writer, entry.job);
                    writer::varint(writer, entry.owner);
                    writer::varint(writer, entry.item_uid);
                    writer::varint(writer, entry.recipe_uid);
                    if (entry.kind == JobRecord::Kind::owner_removed || entry.kind == JobRecord::Kind::cancelled) {
                        writer::u8(writer, entry.kind == JobRecord::Kind::cancelled ? 1U : 0U);
                    }
                } else if constexpr (std::is_same_v<RecordType, ResetRecord>) {
                    const auto tag = entry.initialization ? Tag::space_init : Tag::space_reset;
                    writer::u8(writer, static_cast<std::uint8_t>(tag));
                    writer::varint(writer, entry.space);
                    writer::varint(writer, entry.space_uid);
                } else if constexpr (std::is_same_v<RecordType, MoveRecord>) {
                    writer::u8(writer, static_cast<std::uint8_t>(Tag::item_moved));
                    writer::varint(writer, entry.item);
                    writer::varint(writer, entry.item_uid);
                    serakki::board::location::skb3::write(writer, entry.previous);
                    serakki::board::location::skb3::write(writer, entry.location);
                } else if constexpr (std::is_same_v<RecordType, PlaceRecord>) {
                    writer::u8(writer, static_cast<std::uint8_t>(Tag::item_placed));
                    writer::varint(writer, entry.item);
                    writer::varint(writer, entry.item_uid);
                    serakki::board::location::skb3::write(writer, entry.previous);
                    serakki::board::location::skb3::write(writer, entry.location);
                    writer::varint(writer, entry.origin);
                } else if constexpr (std::is_same_v<RecordType, SwapRecord>) {
                    writer::u8(writer, static_cast<std::uint8_t>(Tag::item_swapped));
                    writer::varint(writer, entry.source);
                    writer::varint(writer, entry.source_uid);
                    writer::varint(writer, entry.target);
                    writer::varint(writer, entry.target_uid);
                    serakki::board::location::skb3::write(writer, entry.source_loc);
                    serakki::board::location::skb3::write(writer, entry.target_loc);
                } else if constexpr (std::is_same_v<RecordType, InteractionRecord>) {
                    writer::u8(writer, static_cast<std::uint8_t>(Tag::item_interacted));
                    serakki::item::record::skb3::write(writer, entry);
                } else if constexpr (std::is_same_v<RecordType, DisappearRecord>) {
                    writer::u8(writer, static_cast<std::uint8_t>(Tag::item_disappeared));
                    writer::varint(writer, entry.location.space);
                    writer::varint(writer, entry.item);
                    writer::varint(writer, entry.item_uid);
                    serakki::board::location::skb3::write(writer, entry.location);
                } else if constexpr (std::is_same_v<RecordType, CounterChangeRecord>) {
                    writer::u8(writer, static_cast<std::uint8_t>(Tag::counter_changed));
                    writer::varint(writer, entry.item);
                    writer::varint(writer, entry.item_uid);
                    writer::varint(writer, entry.counter_uid);
                    serakki::counter::state::skb3::write(writer, entry.previous);
                    serakki::counter::state::skb3::write(writer, entry.state);
                } else if constexpr (std::is_same_v<RecordType, RemoveRecord>) {
                    writer::u8(writer, static_cast<std::uint8_t>(Tag::item_removed));
                    serakki::item::state::skb3::write(writer, records.captures[entry.capture]);
                } else if constexpr (std::is_same_v<RecordType, SpawnRecord>) {
                    writer::u8(writer, static_cast<std::uint8_t>(Tag::item_spawned));
                    writer::varint(writer, entry.item);
                    writer::varint(writer, entry.item_uid);
                    writer::varint(writer, entry.origin);
                    serakki::board::location::skb3::write(writer, entry.location);
                } else if constexpr (std::is_same_v<RecordType, ConsumeRecord>) {
                    writer::u8(writer, static_cast<std::uint8_t>(Tag::item_consumed));
                    writer::varint(writer, entry.space);
                    writer::varint(writer, entry.source);
                    writer::varint(writer, entry.consumer);
                    writer::varint(writer, entry.item_uid);
                    serakki::board::location::skb3::write(writer, entry.location);
                } else if constexpr (std::is_same_v<RecordType, NavigationRecord>) {
                    writer::u8(writer, static_cast<std::uint8_t>(Tag::current_space_changed));
                    writer::varint(writer, entry.previous);
                    writer::varint(writer, entry.current);
                    writer::boolean(writer, entry.destroyed_def != 0);
                    if (entry.destroyed_def != 0) {
                        writer::varint(writer, entry.destroyed_def);
                    }
                }
            },
            record
        );
    }

} // namespace serakki::skb3::event
