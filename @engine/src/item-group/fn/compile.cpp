#include "item-group/fn/compile.hpp"

#include "config/config.hpp"
#include "config/config_builder.hpp"
#include "error/failure.hpp"
#include "item-group/schema/membership.hpp"
#include "kernel/types.hpp"
#include "skb3-value/schema/value.hpp"

#include <string>

namespace serakki::item::group {

using neon::Failure;
using neon::WireErrorCode;

Membership compile(skb3::value::Value authored, const neon::Config &config) {
    if (!authored.is_array()) throw Failure(WireErrorCode::invalid_message, "item.groups must be array.");

    Membership membership;
    bool has_duplicate = false;
    for (const auto entry : authored) {
        const auto index = config.find_group(neon::ConfigBuilder::read_uid(entry));
        if (index == neon::kNoDef) throw Failure(WireErrorCode::invalid_message, "Item references a missing Group.");
        const auto bit = Membership::Mask{1} << index;
        has_duplicate |= (membership.mask & bit) != 0;
        membership.mask |= bit;
    }
    /*
     * UID reads and catalog lookup take precedence over duplicate diagnosis,
     * including for entries after the first repeated Group.
     */
    if (has_duplicate) throw Failure(WireErrorCode::invalid_message, "Item Group memberships must be unique.");
    return membership;
}

}
