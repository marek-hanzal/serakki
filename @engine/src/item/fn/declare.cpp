#include "item/fn/declare.hpp"

#include "config/config_builder.hpp"
#include "error/failure.hpp"
#include "item/schema/catalog.hpp"
#include "item/schema/definition.hpp"
#include "kernel/flat_map.hpp"
#include "kernel/types.hpp"
#include "skb3-value/schema/value.hpp"
#include "uid/schema/uid.hpp"

#include <string>
#include <string_view>
#include <utility>
#include <vector>

namespace serakki::item {

std::vector<skb3::value::Value> declare(
    skb3::value::Value authored, Catalog &catalog, neon::ConfigBuilder &builder
) {
    if (!authored.is_object()) throw neon::Failure(neon::WireErrorCode::invalid_message, "items must be object.");

    catalog.entries.reserve(authored.size());
    catalog.by_uid.reserve(authored.size());
    std::vector<skb3::value::Value> values;
    values.reserve(authored.size());
    for (const auto entry : authored) {
        const uid::Uid key_uid = neon::ConfigBuilder::read_uid_key(entry.key());
        const uid::Uid item_uid = neon::ConfigBuilder::read_uid(entry.at("uid"));
        if (key_uid != item_uid)
            throw neon::Failure(neon::WireErrorCode::invalid_message, "Item record key must equal item.uid.");
        builder.own_uid(item_uid);

        Definition definition;
        definition.uid = item_uid;
        definition.idx = static_cast<neon::DefIdx>(catalog.entries.size());
        catalog.by_uid.insert_or_assign(item_uid, definition.idx);
        catalog.entries.push_back(std::move(definition));
        values.push_back(entry);
    }
    return values;
}

}
