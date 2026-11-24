#pragma once

#include "identity/schema/identity.hpp"
#include "slot/schema/slot.hpp"

namespace serakki::job::handle {

    /*
     * Reference to one run of a Production line within its owning Session.
     * Simulation captures the ready Jobs before executing their outcomes.
     * An earlier completion can retire a later Job. The captured slot remains
     * addressable during the Tick. Completion checks that it holds a live Job
     * with the captured identity before reading the owner or applying outcomes.
     */
    struct JobHandle {
        /*
         * Session identity of the captured run. It distinguishes successive runs
         * even when the Session reuses the same Job slot.
         */
        identity::Identity id = 0;

        /*
         * Position in the Session's Job rows at capture. kNoSlot means no run
         * was captured.
         */
        serakki::slot::Slot slot = slot::kNoSlot;

        friend constexpr bool operator==(JobHandle, JobHandle) noexcept = default;
    };

} // namespace serakki::job::handle
