#include "start/fn/compile.hpp"

#include "clock/fn/admit.hpp"
#include "clock/schema/clock.hpp"
#include "definition/fn/found.hpp"
#include "definition/schema/reference.hpp"
#include "error/fn/make.hpp"
#include "error/schema/wire_error_code.hpp"
#include "skb3-value/fn/read.hpp"
#include "skb3-value/schema/iterator.hpp"
#include "skb3-value/schema/value.hpp"
#include "space/fn/find.hpp"
#include "start/schema/definition.hpp"
#include "uid/fn/read.hpp"
#include "uid/schema/uid.hpp"

#include <optional>
#include <string>
#include <string_view>
#include <unordered_set>
#include <utility>
#include <vector>

namespace serakki::start {

    namespace value = skb3::value;

    using serakki::error::WireErrorCode;

    Definition compile(skb3::value::Value authored, const space::Catalog &spaces) {
        if (!value::is_object(authored)) {
            throw error::make(WireErrorCode::invalid_message, "start must be object.");
        }
        const auto time = clock::admit(value::integer(value::at(authored, "timeOfDayMs")));
        if (!time) {
            throw error::make(WireErrorCode::invalid_message, "start.timeOfDayMs invalid.");
        }

        Definition definition;
        definition.time = *time;
        const auto current_space_uid = uid::read(value::at(authored, "currentSpaceUid"));
        definition.current_space = {current_space_uid, space::find(spaces, current_space_uid)};

        const auto initial_spaces = value::at(authored, "initialSpaceUids");
        if (!value::is_array(initial_spaces)) {
            throw error::make(WireErrorCode::invalid_message, "start.initialSpaceUids must be array.");
        }
        definition.initial_spaces.reserve(value::size(initial_spaces));
        std::unordered_set<uid::Uid> seen_spaces;
        for (const auto entry : initial_spaces) {
            const auto space_uid = uid::read(entry);
            const definition::Reference space{space_uid, serakki::space::find(spaces, space_uid)};
            if (!definition::found(space) || !seen_spaces.insert(space.uid).second) {
                throw error::make(WireErrorCode::invalid_runtime, "Initial Space UIDs are invalid or repeated.");
            }
            definition.initial_spaces.push_back(space);
        }
        if (!seen_spaces.contains(definition.current_space.uid)) {
            throw error::make(WireErrorCode::invalid_runtime, "Current Space UID must be among initial Spaces.");
        }
        return definition;
    }

} // namespace serakki::start
