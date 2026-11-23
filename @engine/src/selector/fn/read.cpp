#include "selector/fn/read.hpp"

#include "config/config_builder.hpp"
#include "definition/schema/def_ref.hpp"
#include "error/failure.hpp"
#include "selector/schema/kind.hpp"
#include "selector/schema/selector.hpp"
#include "skb3-value/schema/value.hpp"

#include <string>
#include <string_view>

namespace serakki::selector {

Selector read(skb3::value::Value authored, const neon::ConfigBuilder &builder) {
    const auto kind = authored.at("type").as_string();
    if (kind == "any") return {Kind::any, {}};
    if (kind == "item") return {Kind::item, builder.ref_item(neon::ConfigBuilder::read_uid(authored.at("itemUid")))};
    if (kind == "group") return {Kind::group, builder.ref_group(neon::ConfigBuilder::read_uid(authored.at("groupUid")))};
    throw neon::Failure(neon::WireErrorCode::invalid_message, "Invalid selector type.");
}

}
