#pragma once

#include "contact/schema/direction.hpp"
#include "drop/schema/current_actor.hpp"
#include "drop/schema/interacted_actor.hpp"
#include "drop/schema/interacted_target.hpp"
#include "uid/schema/uid.hpp"

namespace serakki::drop {

    /*
     * A Drop that settled a compiled Apply/Receive rule.
     */
    struct Interacted {
        /*
         * Chosen rule's authored identity.
         */
        serakki::uid::Uid rule_uid = 0;

        /*
         * Side whose definition authored the rule.
         */
        serakki::contact::Direction on = serakki::contact::Direction::apply;

        /*
         * Before and after references for the source.
         */
        InteractedActor source{};

        /*
         * Target references and its original definition.
         */
        InteractedTarget target{};
    };

} // namespace serakki::drop
