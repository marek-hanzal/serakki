#pragma once

#include "condition/schema/witness.hpp"
#include "uid/schema/uid.hpp"

namespace serakki::condition {

    /*
     * Decision for a Condition gate. The default represents an omitted gate.
     * A rejected gate can carry the rule that explains the decision to the host.
     */
    struct Result {
        /* Whether the gate permits the action. */
        bool active = true;

        /* Condition that made the decision, or zero for an omitted gate. */
        serakki::uid::Uid condition_uid = 0;

        /* Rule selected while evaluating the program. */
        Witness witness{};

        /* The host can show this rule's hint for the rejected gate. */
        bool has_hint = false;
    };

} // namespace serakki::condition
