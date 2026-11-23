#include "space/fn/declare.hpp"

#include "config/fn/claim.hpp"
#include "uid/fn/read.hpp"
#include "error/failure.hpp"
#include "kernel/flat_map.hpp"
#include "kernel/types.hpp"
#include "skb3-value/schema/value.hpp"
#include "space/schema/catalog.hpp"
#include "space/schema/definition.hpp"

#include <string>
#include <string_view>
#include <utility>
#include <vector>

namespace serakki::space {

std::vector<skb3::value::Value> declare(
    skb3::value::Value authored, Catalog &catalog, serakki::config::Builder &builder
) {
    if (!authored.is_array()) throw neon::Failure(neon::WireErrorCode::invalid_message, "spaces must be array.");

    catalog.entries.reserve(authored.size());
    catalog.by_uid.reserve(authored.size());
    std::vector<skb3::value::Value> values;
    values.reserve(authored.size());
    for (const auto entry : authored) {
        Definition definition;
        definition.uid = uid::read(entry.at("uid"));
        config::claim(builder, definition.uid);
        definition.index = static_cast<neon::DefIdx>(catalog.entries.size());
        catalog.by_uid.insert_or_assign(definition.uid, definition.index);
        catalog.entries.push_back(std::move(definition));
        values.push_back(entry);
    }
    return values;
}

}
