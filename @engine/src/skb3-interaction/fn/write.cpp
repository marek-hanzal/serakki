#include "skb3-interaction/fn/write.hpp"

#include "board-location/schema/location.hpp"
#include "item-record/schema/interaction_record.hpp"
#include "skb3-location/fn/write.hpp"
#include "skb3-writer/fn/write.hpp"

#include <cstdint>

namespace serakki::skb3::interaction {

void write(Writer &writer, const serakki::item::record::InteractionRecord &record) {
    writer::varint(writer, record.space);
    writer::varint(writer, record.source);
    writer::varint(writer, record.source_uid);
    writer::varint(writer, record.target);
    writer::varint(writer, record.target_uid);
    writer::varint(writer, record.rule_uid);
    const bool has_target_location = record.target_loc.space != 0;
    const std::uint8_t flags = static_cast<std::uint8_t>(
        (record.receive ? 1U : 0U) | (record.via_move ? 2U : 0U) | (has_target_location ? 4U : 0U)
    );
    writer::u8(writer, flags);
    if (has_target_location) location::write(writer, record.target_loc);
}

}
