#include "selector/fn/read.hpp"

#include "config/schema/config.hpp"
#include "definition/schema/reference.hpp"
#include "error/fn/make.hpp"
#include "error/schema/wire_error_code.hpp"
#include "group/fn/find.hpp"
#include "item/fn/find.hpp"
#include "selector/schema/kind.hpp"
#include "selector/schema/selector.hpp"
#include "skb3-value/fn/read.hpp"
#include "skb3-value/schema/value.hpp"
#include "uid/fn/read.hpp"

#include <string>
#include <string_view>

namespace serakki::selector {

    namespace value = skb3::value;

    Selector read(skb3::value::Value authored, const config::Config &config) {
        const auto kind = value::text(value::at(authored, "type"));
        if (kind == "any") {
            return {Kind::any, {}};
        }
        if (kind == "item") {
            const auto uid = uid::read(value::at(authored, "itemUid"));
            return {Kind::item, {uid, item::find(config.items, uid)}};
        }
        if (kind == "group") {
            const auto uid = uid::read(value::at(authored, "groupUid"));
            return {Kind::group, {uid, group::find(config.groups, uid)}};
        }
        throw error::make(serakki::error::WireErrorCode::invalid_message, "Invalid selector type.");
    }

} // namespace serakki::selector
