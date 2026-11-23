#pragma once

#include "identity/schema/identity.hpp"
#include "kernel/types.hpp"
#include "slot/schema/slot.hpp"

namespace serakki::job::handle {

/**
 * Reference to one run of a Production line within its owning World.
 * Simulation captures the ready Jobs before executing their outcomes.
 * An earlier completion can retire a later Job. The captured slot remains
 * addressable during the Tick. Completion checks that it holds a live Job
 * with the captured identity before reading the owner or applying outcomes.
 */
struct JobHandle {
    /**
     * Session identity of the captured run. It distinguishes successive runs
     * even when the World reuses the same Job slot.
     */
    identity::Identity id = 0;

    /**
     * Position in the World Job array at capture. kNoSlot marks an empty handle.
     */
    serakki::slot::Slot slot = neon::kNoSlot;

    /**
     * Reports whether a slot was captured. Completion validates the live Job.
     */
    explicit constexpr operator bool() const noexcept { return slot != neon::kNoSlot; }
    friend constexpr bool operator==(JobHandle, JobHandle) noexcept = default;
};

}
