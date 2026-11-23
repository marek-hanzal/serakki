#include "receive/fn/write.hpp"

#include "receive/schema/result.hpp"
#include "record/service/records.hpp"
#include "item-record/fn/write.hpp"
#include "item-state/fn/write.hpp"
#include "skb3-writer/fn/write.hpp"

#include <optional>

namespace serakki::receive::skb3 {

namespace wire = serakki::skb3;

void write(serakki::skb3::Writer &writer, const serakki::receive::Result &result, const serakki::record::Records &records) {
    serakki::item::record::skb3::write(writer, result.interaction);
    serakki::item::state::skb3::write(writer, records.capture(result.source_before));
    serakki::item::state::skb3::write(writer, records.capture(result.target_before));
    wire::writer::boolean(writer, result.source_after.has_value());
    if (result.source_after) {
        serakki::item::state::skb3::write(writer, records.capture(*result.source_after));
    }
    wire::writer::boolean(writer, result.target_after.has_value());
    if (result.target_after) {
        serakki::item::state::skb3::write(writer, records.capture(*result.target_after));
    }
}

}
