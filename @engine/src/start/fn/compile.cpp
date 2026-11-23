#include "start/fn/compile.hpp"

#include "clock/fn/admit.hpp"
#include "clock/schema/clock.hpp"
#include "config/config_builder.hpp"
#include "definition/schema/def_ref.hpp"
#include "error/failure.hpp"
#include "skb3-value/schema/value.hpp"
#include "start/schema/definition.hpp"
#include "uid/schema/uid.hpp"

#include <optional>
#include <string>
#include <string_view>
#include <unordered_set>
#include <utility>
#include <vector>

namespace serakki::start {

using neon::ConfigBuilder;
using neon::Failure;
using neon::WireErrorCode;

Definition compile(skb3::value::Value authored, const ConfigBuilder &builder) {
    if (!authored.is_object()) throw Failure(WireErrorCode::invalid_message, "start must be object.");
    const auto time = clock::admit(authored.at("timeOfDayMs").as_integer());
    if (!time) throw Failure(WireErrorCode::invalid_message, "start.timeOfDayMs invalid.");

    Definition definition;
    definition.time = *time;
    definition.current_space = builder.ref_space(ConfigBuilder::read_uid(authored.at("currentSpaceUid")));

    const auto initial_spaces = authored.at("initialSpaceUids");
    if (!initial_spaces.is_array()) {
        throw Failure(WireErrorCode::invalid_message, "start.initialSpaceUids must be array.");
    }
    definition.initial_spaces.reserve(initial_spaces.size());
    std::unordered_set<uid::Uid> seen_spaces;
    for (const auto entry : initial_spaces) {
        const auto space = builder.ref_space(ConfigBuilder::read_uid(entry));
        if (!space.found() || !seen_spaces.insert(space.uid).second) {
            throw Failure(WireErrorCode::invalid_runtime, "Initial Space UIDs are invalid or repeated.");
        }
        definition.initial_spaces.push_back(space);
    }
    if (!seen_spaces.contains(definition.current_space.uid)) {
        throw Failure(WireErrorCode::invalid_runtime, "Current Space UID must be among initial Spaces.");
    }
    return definition;
}

}
