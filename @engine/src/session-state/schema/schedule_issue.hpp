#pragma once

#include "identity/schema/identity.hpp"

#include <cstdint>

namespace serakki::session::state {

    /*
     * An Item's saved Interval phases disagree with the schedule in its
     * definition. Restore needs a valid phase for each expected Interval.
     */
    struct ScheduleIssue {
        enum class Reason : std::uint8_t { unexpected, missing, invalid_phase };

        /* Item that owns the invalid schedule. */
        identity::Identity item = 0;

        /* Distinguishes a presence mismatch from invalid phase data. */
        Reason reason = Reason::missing;
    };

} // namespace serakki::session::state
