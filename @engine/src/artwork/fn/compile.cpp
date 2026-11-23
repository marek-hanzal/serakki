#include "artwork/fn/compile.hpp"

#include "artwork/schema/alternative.hpp"
#include "artwork/schema/definition.hpp"
#include "condition/fn/find.hpp"
#include "config/config_builder.hpp"
#include "error/failure.hpp"
#include "kernel/types.hpp"
#include "skb3-value/schema/value.hpp"
#include "uid/schema/uid.hpp"

#include <optional>
#include <string>
#include <string_view>
#include <vector>

namespace serakki::artwork {

using neon::ConfigBuilder;
using neon::DefIdx;
using neon::Failure;
using neon::WireErrorCode;
using serakki::uid::Uid;

Definition compile(skb3::value::Value authored, DefIdx owner_item, const condition::Catalog &conditions) {
    Definition definition;
    definition.material_uid = ConfigBuilder::read_uid(authored.at("materialUid"));
    const auto alternatives = authored.find("alternatives");
    if (!alternatives) return definition;
    if (!alternatives->is_array()) throw Failure(WireErrorCode::invalid_message, "artwork.alternatives must be array.");

    definition.alternatives.reserve(alternatives->size());
    for (const auto alternative : *alternatives) {
        const Uid condition_uid = ConfigBuilder::read_uid(alternative.at("conditionUid"));
        const DefIdx condition_index = condition::find(conditions, owner_item, condition_uid);
        if (condition_index == neon::kNoDef)
            throw Failure(WireErrorCode::invalid_message, "Artwork alternative must reference a Condition of its Item.");
        definition.alternatives.push_back({condition_index, ConfigBuilder::read_uid(alternative.at("materialUid"))});
    }
    return definition;
}

}
