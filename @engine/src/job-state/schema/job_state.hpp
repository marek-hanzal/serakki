#pragma once

#include "identity/schema/identity.hpp"
#include "uid/schema/uid.hpp"

#include <cstdint>

namespace serakki::job::state {

    /**
     * State of one already-started run of a Production line on a specific Item.
     * The line defines the inputs and outcomes. Starting a run consumes its
     * required materials and assigns it an identity and work time.
     *
     * Checkpoint admission and live-world validation check that the owner and
     * its line resolve in the candidate world. On restore, session::restore
     * resolves those references and World schedules the paid run from its
     * remaining work.
     */
    struct JobState {
        /**
         * Session identity of this run. It distinguishes successive runs of the
         * same line on the same Item.
         */
        identity::Identity id = 0;

        /**
         * Session identity of the Item doing the work. Restore binds the Job to
         * this exact Item instance.
         */
        identity::Identity owner = 0;

        /**
         * UID of the Production line in the owning Item's definition. The line
         * supplies the rules for advancing and completing this run.
         */
        serakki::uid::Uid recipe = 0;

        /**
         * Total work in milliseconds assigned at start. Published progress is
         * measured against this total.
         */
        std::uint64_t duration_ms = 0;

        /**
         * Milliseconds of simulation work left at capture. Zero marks a Job ready
         * for a completion attempt. A blocked output can keep it ready for retry.
         */
        std::uint64_t remaining_ms = 0;
    };

} // namespace serakki::job::state
