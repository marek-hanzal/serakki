#pragma once

#include "identity/schema/identity.hpp"
#include "outcome/schema/refusal.hpp"

#include <string>

namespace serakki::outcome {

    /*
     * Refuses an Outcome against an Item held by a Board interaction. Carries
     * the exact Item identity for callers that publish a command failure.
     */
    [[nodiscard]] inline Refusal held(serakki::identity::Identity item_id) {
        return {HeldRefusal{item_id}, "The Item is held by an interaction."};
    }

} // namespace serakki::outcome
