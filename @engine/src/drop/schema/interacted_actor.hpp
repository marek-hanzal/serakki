#pragma once

#include "board-location/schema/location.hpp"
#include "drop/schema/current_actor.hpp"
#include "identity/schema/identity.hpp"

#include <optional>

namespace serakki::drop {

    /*
     * Before and after references for one original contact participant.
     * The original address is retained when the participant is removed.
     */
    struct InteractedActor {
        /*
         * Identity at the start of the contact.
         */
        serakki::identity::Identity id = 0;

        /*
         * Revision before either branch ran.
         */
        serakki::identity::Identity previous_revision = 0;

        /*
         * Cell before either branch ran.
         */
        serakki::board::location::Location previous{};

        /*
         * Live reference when the same identity survives.
         */
        std::optional<CurrentActor> current;
    };

} // namespace serakki::drop
