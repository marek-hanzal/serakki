#pragma once

#include "artwork/schema/alternative.hpp"
#include "artwork/schema/definition.hpp"
#include "contact/schema/rule.hpp"
#include "counter/schema/initial.hpp"
#include "definition/schema/index.hpp"
#include "group/schema/membership.hpp"
#include "interval/schema/definitions.hpp"
#include "item/schema/trigger.hpp"
#include "item/schema/ui.hpp"
#include "uid/schema/uid.hpp"

#include <vector>

namespace serakki::item {

    /*
     * Compiled authored data shared by every spawned instance of an Item.
     * Session instances refer to this definition by its dense index.
     */
    struct Definition {
        /* Authored identity used by saves, commands and projections. */
        uid::Uid uid = 0;

        /* Position in the compiled Item catalog, used by bound selectors and Session instances. */
        definition::Index index = definition::kNoIndex;

        /* Detail presentation and the Production controls it offers. */
        Ui ui = Ui::detail;

        /* Board activation behavior. An Action uses the sole owned Recipe. */
        Trigger trigger = Trigger::open;

        /* Base Material and Condition-bound alternatives for Board and Detail. */
        artwork::Definition artwork{};

        /* Group membership used by selectors and population counts. */
        group::Membership groups{};

        /* Initial Counter values and bounds used on spawn, in Counter UID order. */
        std::vector<counter::Initial> initial_counters;

        /* Indices of owned Recipes in authored order. Either Action setting requires exactly one. */
        std::vector<definition::Index> recipes;

        /* Interval definitions used to start schedules and restore saved phases. */
        interval::Definitions intervals;

        /* Apply/Receive rules in authored order, which breaks ties within each direction. */
        std::vector<contact::Rule> interactions;
    };

} // namespace serakki::item
