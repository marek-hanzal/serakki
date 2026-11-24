#include "item-record/fn/write.hpp"

#include "board-location/fn/write.hpp"
#include "board-location/schema/location.hpp"
#include "item-record/schema/interaction_record.hpp"
#include "skb3-writer/fn/write.hpp"

#include <cstdint>

namespace serakki::item::record::skb3 {

    namespace wire = serakki::skb3;

    void write(serakki::skb3::Writer &writer, const serakki::item::record::InteractionRecord &record) {
        wire::writer::varint(writer, record.space);
        wire::writer::varint(writer, record.source);
        wire::writer::varint(writer, record.source_uid);
        wire::writer::varint(writer, record.target);
        wire::writer::varint(writer, record.target_uid);
        wire::writer::varint(writer, record.rule_uid);
        const bool has_target_location = record.target_loc.space != 0;
        const std::uint8_t flags = static_cast<std::uint8_t>(
            (record.receive ? 1U : 0U) | (record.via_move ? 2U : 0U) | (has_target_location ? 4U : 0U)
        );
        wire::writer::u8(writer, flags);
        if (has_target_location) {
            serakki::board::location::skb3::write(writer, record.target_loc);
        }
    }

} // namespace serakki::item::record::skb3
