#pragma once

#include "presentation-fact/schema/audio.hpp"
#include "presentation-fact/schema/job_started.hpp"
#include "presentation-fact/schema/material_consumed.hpp"
#include "presentation-fact/schema/move_contact.hpp"
#include "presentation-fact/schema/placement.hpp"

#include <variant>

namespace serakki::presentation::fact {

    /*
     * Cosmetic evidence from settled command records. Each alternative carries
     * the values required to match it against the next observation.
     */
    using Payload = std::variant<JobStarted, MaterialConsumed, MoveContact, Placement, Audio>;

} // namespace serakki::presentation::fact
