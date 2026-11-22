#include "skb3-receive/fn/write.hpp"

#include "movement/movement.hpp"
#include "protocol/skb3_writer.hpp"
#include "record/service/records.hpp"
#include "skb3-interaction/fn/write.hpp"
#include "skb3-item-state/fn/write.hpp"

#include <optional>

namespace serakki::skb3::receive {

void write(neon::Skb3Writer &writer, const neon::ReceiveResult &result, const serakki::record::Records &records) {
    interaction::write(writer, result.interaction);
    item::state::write(writer, records.capture(result.source_before));
    item::state::write(writer, records.capture(result.target_before));
    writer.bool_val(result.source_after.has_value());
    if (result.source_after) {
        item::state::write(writer, records.capture(*result.source_after));
    }
    writer.bool_val(result.target_after.has_value());
    if (result.target_after) {
        item::state::write(writer, records.capture(*result.target_after));
    }
}

}
