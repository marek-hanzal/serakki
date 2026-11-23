#include "group/fn/compile.hpp"

#include "config/config_builder.hpp"
#include "error/failure.hpp"
#include "group/fn/find.hpp"
#include "group/schema/catalog.hpp"
#include "group/schema/membership.hpp"
#include "kernel/types.hpp"
#include "skb3-value/schema/value.hpp"
#include "uid/schema/uid.hpp"

#include <string>
#include <string_view>
#include <vector>

namespace serakki::group {

using neon::Failure;
using neon::WireErrorCode;

Catalog compile(skb3::value::Value authored, neon::ConfigBuilder &builder) {
    if (!authored.is_array()) throw Failure(WireErrorCode::invalid_message, "groups must be array.");
    if (authored.size() > Membership::kLimit)
        throw Failure(WireErrorCode::invalid_message, "Too many Group definitions.");

    Catalog catalog;
    catalog.uids.reserve(authored.size());
    for (const auto entry : authored) {
        const uid::Uid group_uid = neon::ConfigBuilder::read_uid(entry.at("uid"));
        builder.own_uid(group_uid);
        catalog.uids.push_back(group_uid);
    }
    return catalog;
}

Membership compile(skb3::value::Value authored, const Catalog &catalog) {
    if (!authored.is_array()) throw Failure(WireErrorCode::invalid_message, "item.groups must be array.");

    Membership membership;
    bool has_duplicate = false;
    for (const auto entry : authored) {
        const auto index = find(catalog, neon::ConfigBuilder::read_uid(entry));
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
