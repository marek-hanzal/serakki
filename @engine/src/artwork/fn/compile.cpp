#include "artwork/fn/compile.hpp"

#include "uid/fn/read.hpp"
#include "artwork/schema/alternative.hpp"
#include "artwork/schema/definition.hpp"
#include "condition/fn/find.hpp"
#include "error/fn/make.hpp"
#include "error/schema/wire_error_code.hpp"
#include "kernel/types.hpp"
#include "skb3-value/fn/read.hpp"
#include "skb3-value/schema/iterator.hpp"
#include "skb3-value/schema/value.hpp"
#include "uid/schema/uid.hpp"

#include <optional>
#include <string>
#include <string_view>
#include <vector>

namespace serakki::artwork {

namespace value = skb3::value;

using neon::DefIdx;
using serakki::error::WireErrorCode;
using serakki::uid::Uid;

Definition compile(skb3::value::Value authored, DefIdx owner_item, const condition::Catalog &conditions) {
    Definition definition;
    definition.material_uid = uid::read(value::at(authored, "materialUid"));
    const auto alternatives = value::find(authored, "alternatives");
    if (!alternatives) return definition;
    if (!value::is_array(*alternatives))
        throw error::make(WireErrorCode::invalid_message, "artwork.alternatives must be array.");

    definition.alternatives.reserve(value::size(*alternatives));
    for (const auto alternative : *alternatives) {
        const Uid condition_uid = uid::read(value::at(alternative, "conditionUid"));
        const DefIdx condition_index = condition::find(conditions, owner_item, condition_uid);
        if (condition_index == neon::kNoDef)
            throw error::make(WireErrorCode::invalid_message, "Artwork alternative must reference a Condition of its Item.");
        definition.alternatives.push_back({condition_index, uid::read(value::at(alternative, "materialUid"))});
    }
    return definition;
}

}
