#include "item/fn/declare.hpp"

#include "config/fn/claim.hpp"
#include "definition/schema/index.hpp"
#include "error/fn/make.hpp"
#include "error/schema/wire_error_code.hpp"
#include "flat-map/fn/edit.hpp"
#include "item/schema/catalog.hpp"
#include "item/schema/definition.hpp"
#include "skb3-value/fn/read.hpp"
#include "skb3-value/schema/iterator.hpp"
#include "skb3-value/schema/value.hpp"
#include "uid/fn/read.hpp"
#include "uid/schema/uid.hpp"

#include <string>
#include <string_view>
#include <utility>
#include <vector>

namespace serakki::item {

    namespace value = skb3::value;

    std::vector<skb3::value::Value> declare(
        skb3::value::Value authored,
        Catalog &catalog,
        serakki::config::Builder &builder
    ) {
        if (!value::is_object(authored)) {
            throw error::make(serakki::error::WireErrorCode::invalid_message, "items must be object.");
        }

        catalog.entries.reserve(value::size(authored));
        flat_map::reserve(catalog.by_uid, value::size(authored));
        std::vector<skb3::value::Value> values;
        values.reserve(value::size(authored));
        for (const auto entry : authored) {
            const uid::Uid key_uid = uid::read(entry.key);
            const uid::Uid item_uid = uid::read(value::at(entry, "uid"));
            if (key_uid != item_uid) {
                throw error::make(
                    serakki::error::WireErrorCode::invalid_message,
                    "Item record key must equal item.uid."
                );
            }
            config::claim(builder, item_uid);

            Definition definition;
            definition.uid = item_uid;
            definition.index = static_cast<definition::Index>(catalog.entries.size());
            flat_map::insert_or_assign(catalog.by_uid, item_uid, definition.index);
            catalog.entries.push_back(std::move(definition));
            values.push_back(entry);
        }
        return values;
    }

} // namespace serakki::item
