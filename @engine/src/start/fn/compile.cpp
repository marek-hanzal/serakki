#include "start/fn/compile.hpp"

#include "clock/fn/admit.hpp"
#include "clock/schema/clock.hpp"
#include "definition/fn/found.hpp"
#include "definition/schema/reference.hpp"
#include "error/fn/make.hpp"
#include "error/schema/wire_error_code.hpp"
#include "outcome/schema/catalog.hpp"
#include "outcome/schema/destination.hpp"
#include "outcome/schema/effect.hpp"
#include "outcome/schema/operation.hpp"
#include "space-destination/schema/kind.hpp"
#include "skb3-value/fn/read.hpp"
#include "skb3-value/schema/value.hpp"
#include "space/fn/find.hpp"
#include "start/schema/definition.hpp"
#include "uid/fn/read.hpp"
#include "uid/schema/uid.hpp"

#include <array>
#include <optional>
#include <unordered_set>
#include <variant>
#include <vector>

namespace serakki::start {

    namespace value = skb3::value;

    using serakki::error::WireErrorCode;

    Definition compile(
        skb3::value::Value authored,
        const space::Catalog &spaces,
        const outcome::Catalog &outcomes
    ) {
        const auto [start_time, current_space] = value::tuple<2>(authored);
        const auto time = clock::admit(value::integer(start_time));
        if (!time) {
            throw error::make(WireErrorCode::invalid_message, "start.timeOfDayMs invalid.");
        }

        Definition definition;
        definition.time = *time;
        const auto current_space_uid = uid::read(current_space);
        definition.current_space = {current_space_uid, space::find(spaces, current_space_uid)};

        if (!definition::found(definition.current_space)) {
            throw error::make(WireErrorCode::space_not_found, "Home Space definition is missing.");
        }

        std::unordered_set<uid::Uid> seen{current_space_uid};
        definition.global_spaces.push_back(definition.current_space);
        const auto append = [&](definition::Reference space) {
            if (definition::found(space) && seen.insert(space.uid).second) {
                definition.global_spaces.push_back(space);
            }
        };
        const auto append_destination = [&](const outcome::Destination &destination) {
            if (destination.kind == space::destination::Kind::global) {
                append(destination.space);
            }
        };
        for (const auto &effect : outcomes.effects) {
            if (const auto *navigation = std::get_if<outcome::Navigation>(&effect.operation)) {
                append_destination(navigation->destination);
            } else if (const auto *placement = std::get_if<outcome::Placement>(&effect.operation)) {
                if (placement->target) {
                    append(placement->target->space);
                } else if (placement->destination) {
                    append_destination(*placement->destination);
                }
            }
        }
        return definition;
    }

} // namespace serakki::start
