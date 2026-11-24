#include "space/fn/declare.hpp"

#include "config/fn/claim.hpp"
#include "definition/schema/index.hpp"
#include "error/fn/make.hpp"
#include "error/schema/wire_error_code.hpp"
#include "flat-map/fn/edit.hpp"
#include "skb3-value/fn/read.hpp"
#include "skb3-value/schema/iterator.hpp"
#include "skb3-value/schema/value.hpp"
#include "space/schema/catalog.hpp"
#include "space/schema/definition.hpp"
#include "uid/fn/read.hpp"

#include <array>
#include <string>
#include <utility>
#include <vector>

namespace serakki::space {

    namespace value = skb3::value;

    std::vector<skb3::value::Value> declare(
        skb3::value::Value authored,
        Catalog &catalog,
        serakki::config::Builder &builder
    ) {
        if (!value::is_array(authored)) {
            throw error::make(serakki::error::WireErrorCode::invalid_message, "spaces must be array.");
        }

        catalog.entries.reserve(value::size(authored));
        flat_map::reserve(catalog.by_uid, value::size(authored));
        std::vector<skb3::value::Value> values;
        values.reserve(value::size(authored));
        for (const auto entry : authored) {
            Definition definition;
            definition.uid = uid::read(value::tuple<6>(entry).front());
            config::claim(builder, definition.uid);
            definition.index = static_cast<definition::Index>(catalog.entries.size());
            flat_map::insert_or_assign(catalog.by_uid, definition.uid, definition.index);
            catalog.entries.push_back(std::move(definition));
            values.push_back(entry);
        }
        return values;
    }

} // namespace serakki::space
