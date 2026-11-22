#include "skb3-event/fn/write.hpp"

#include "protocol/skb3_writer.hpp"
#include "record/schema/record.hpp"
#include "record/service/records.hpp"
#include "skb3-counter/fn/write.hpp"
#include "skb3-event/schema/tag.hpp"
#include "skb3-item-state/fn/write.hpp"

#include <cstdint>
#include <stdexcept>
#include <type_traits>
#include <variant>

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

void write(neon::Skb3Writer &writer, const serakki::record::Record &record, const serakki::record::Records &records) {
    std::visit(
        [&](const auto &entry) {
            using RecordType = std::decay_t<decltype(entry)>;
            if constexpr (std::is_same_v<RecordType, std::monostate>) {
                throw std::logic_error("Unfilled record in event stream.");
            } else if constexpr (std::is_same_v<RecordType, JobRecord>) {
                switch (entry.kind) {
                case JobRecord::Kind::started:
                    writer.u8(static_cast<std::uint8_t>(Tag::job_started));
                    break;
                case JobRecord::Kind::completed:
                    writer.u8(static_cast<std::uint8_t>(Tag::job_completed));
                    break;
                case JobRecord::Kind::owner_removed:
                case JobRecord::Kind::cancelled:
                    writer.u8(static_cast<std::uint8_t>(Tag::job_aborted));
                    break;
                }
                writer.varint(entry.space);
                writer.varint(entry.job);
                writer.varint(entry.owner);
                writer.varint(entry.item_uid);
                writer.varint(entry.recipe_uid);
                if (entry.kind == JobRecord::Kind::owner_removed || entry.kind == JobRecord::Kind::cancelled)
                    writer.u8(entry.kind == JobRecord::Kind::cancelled ? 1U : 0U);
            } else if constexpr (std::is_same_v<RecordType, ResetRecord>) {
                const auto tag = entry.initialization ? Tag::space_init : Tag::space_reset;
                writer.u8(static_cast<std::uint8_t>(tag));
                writer.varint(entry.space);
                writer.varint(entry.space_uid);
            } else if constexpr (std::is_same_v<RecordType, MoveRecord>) {
                writer.u8(static_cast<std::uint8_t>(Tag::item_moved));
                writer.varint(entry.item);
                writer.varint(entry.item_uid);
                writer.write_loc(entry.previous);
                writer.write_loc(entry.location);
            } else if constexpr (std::is_same_v<RecordType, PlaceRecord>) {
                writer.u8(static_cast<std::uint8_t>(Tag::item_placed));
                writer.varint(entry.item);
                writer.varint(entry.item_uid);
                writer.write_loc(entry.previous);
                writer.write_loc(entry.location);
                writer.varint(entry.origin);
            } else if constexpr (std::is_same_v<RecordType, SwapRecord>) {
                writer.u8(static_cast<std::uint8_t>(Tag::item_swapped));
                writer.varint(entry.source);
                writer.varint(entry.source_uid);
                writer.varint(entry.target);
                writer.varint(entry.target_uid);
                writer.write_loc(entry.source_loc);
                writer.write_loc(entry.target_loc);
            } else if constexpr (std::is_same_v<RecordType, InteractionRecord>) {
                writer.u8(static_cast<std::uint8_t>(Tag::item_interacted));
                writer.varint(entry.space);
                writer.varint(entry.source);
                writer.varint(entry.source_uid);
                writer.varint(entry.target);
                writer.varint(entry.target_uid);
                writer.varint(entry.rule_uid);
                const std::uint8_t flags = static_cast<std::uint8_t>(
                    (entry.receive ? 1U : 0U) | (entry.via_move ? 2U : 0U) | (entry.target_loc.space ? 4U : 0U)
                );
                writer.u8(flags);
                if (entry.target_loc.space) writer.write_loc(entry.target_loc);
            } else if constexpr (std::is_same_v<RecordType, DisappearRecord>) {
                writer.u8(static_cast<std::uint8_t>(Tag::item_disappeared));
                writer.varint(entry.location.space);
                writer.varint(entry.item);
                writer.varint(entry.item_uid);
                writer.write_loc(entry.location);
            } else if constexpr (std::is_same_v<RecordType, CounterChangeRecord>) {
                writer.u8(static_cast<std::uint8_t>(Tag::counter_changed));
                writer.varint(entry.item);
                writer.varint(entry.item_uid);
                writer.varint(entry.counter_uid);
                serakki::skb3::counter::write(writer, entry.previous);
                serakki::skb3::counter::write(writer, entry.state);
            } else if constexpr (std::is_same_v<RecordType, RemoveRecord>) {
                writer.u8(static_cast<std::uint8_t>(Tag::item_removed));
                serakki::skb3::item::state::write(writer, records.capture(entry.capture));
            } else if constexpr (std::is_same_v<RecordType, SpawnRecord>) {
                writer.u8(static_cast<std::uint8_t>(Tag::item_spawned));
                writer.varint(entry.item);
                writer.varint(entry.item_uid);
                writer.varint(entry.origin);
                writer.write_loc(entry.location);
            } else if constexpr (std::is_same_v<RecordType, ConsumeRecord>) {
                writer.u8(static_cast<std::uint8_t>(Tag::item_consumed));
                writer.varint(entry.space);
                writer.varint(entry.source);
                writer.varint(entry.consumer);
                writer.varint(entry.item_uid);
                writer.write_loc(entry.location);
            } else if constexpr (std::is_same_v<RecordType, NavigationRecord>) {
                writer.u8(static_cast<std::uint8_t>(Tag::current_space_changed));
                writer.varint(entry.previous);
                writer.varint(entry.current);
                writer.bool_val(entry.destroyed_def != 0);
                if (entry.destroyed_def != 0) writer.varint(entry.destroyed_def);
            }
        },
        record
    );
}

}
