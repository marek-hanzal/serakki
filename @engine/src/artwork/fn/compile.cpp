#include "artwork/fn/compile.hpp"

#include "artwork/schema/alternative.hpp"
#include "artwork/schema/definition.hpp"
#include "condition/fn/find.hpp"
#include "definition/schema/index.hpp"
#include "error/fn/make.hpp"
#include "error/schema/wire_error_code.hpp"
#include "skb3-value/fn/read.hpp"
#include "skb3-value/schema/iterator.hpp"
#include "skb3-value/schema/value.hpp"
#include "uid/fn/read.hpp"
#include "uid/schema/uid.hpp"

#include <array>
#include <optional>
#include <string>
#include <vector>

namespace serakki::artwork {

    namespace value = skb3::value;

    using serakki::error::WireErrorCode;
    using serakki::uid::Uid;

    Definition compile(
        skb3::value::Value authored,
        definition::Index owner_item,
        const condition::Catalog &conditions
    ) {
        const auto [material, alternative_list] = value::tuple<2>(authored);
        Definition definition;
        definition.material_uid = uid::read(material);
        const auto alternatives = value::optional(alternative_list);
        if (!alternatives) {
            return definition;
        }
        if (!value::is_array(*alternatives)) {
            throw error::make(WireErrorCode::invalid_message, "artwork.alternatives must be array.");
        }

        definition.alternatives.reserve(value::size(*alternatives));
        for (const auto alternative : *alternatives) {
            const auto [condition, alternative_material] = value::tuple<2>(alternative);
            const Uid condition_uid = uid::read(condition);
            const definition::Index condition_index = condition::find(conditions, owner_item, condition_uid);
            if (condition_index == definition::kNoIndex) {
                throw error::make(
                    WireErrorCode::invalid_message,
                    "Artwork alternative must reference a Condition of its Item."
                );
            }
            definition.alternatives.push_back({condition_index, uid::read(alternative_material)});
        }
        return definition;
    }

} // namespace serakki::artwork
