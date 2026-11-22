#include "skb3-receive/fn/write.hpp"

#include "receive/schema/result.hpp"
#include "record/service/records.hpp"
#include "skb3-interaction/fn/write.hpp"
#include "skb3-item-state/fn/write.hpp"
#include "skb3-writer/fn/write.hpp"

#include <optional>

namespace serakki::skb3::receive {

void write(Writer &writer, const serakki::receive::Result &result, const serakki::record::Records &records) {
    interaction::write(writer, result.interaction);
    item::state::write(writer, records.capture(result.source_before));
    item::state::write(writer, records.capture(result.target_before));
    writer::boolean(writer, result.source_after.has_value());
    if (result.source_after) {
        item::state::write(writer, records.capture(*result.source_after));
    }
    writer::boolean(writer, result.target_after.has_value());
    if (result.target_after) {
        item::state::write(writer, records.capture(*result.target_after));
    }
}

}
