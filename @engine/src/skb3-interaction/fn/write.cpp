#include "skb3-interaction/fn/write.hpp"

#include "board-location/schema/location.hpp"
#include "item-record/schema/interaction_record.hpp"
#include "protocol/skb3_writer.hpp"

#include <cstdint>

namespace serakki::skb3::interaction {

void write(neon::Skb3Writer &writer, const serakki::item::record::InteractionRecord &record) {
    writer.varint(record.space);
    writer.varint(record.source);
    writer.varint(record.source_uid);
    writer.varint(record.target);
    writer.varint(record.target_uid);
    writer.varint(record.rule_uid);
    const bool has_target_location = record.target_loc.space != 0;
    const std::uint8_t flags = static_cast<std::uint8_t>(
        (record.receive ? 1U : 0U) | (record.via_move ? 2U : 0U) | (has_target_location ? 4U : 0U)
    );
    writer.u8(flags);
    if (has_target_location) writer.write_loc(record.target_loc);
}

}
