#pragma once

#include "item-handle/schema/generation.hpp"
#include "slot/schema/slot.hpp"

namespace serakki::item::handle {

    /*
     * Reference to an Item for deferred work within its owning Session.
     * Simulation collects the Items with due Intervals before running them.
     * An earlier Interval can retire an Item before its turn, so handle::live
     * checks the captured generation against the current occupant.
     */
    struct ItemHandle {
        /*
         * Position in the Item columns. kNoSlot means no occupant was captured.
         * handle::live checks whether a captured occupant still owns its slot.
         */
        serakki::slot::Slot slot = slot::kNoSlot;

        /*
         * Generation captured when the Item occupied this slot. Session
         * increments it on reuse so deferred work can skip a new occupant.
         */
        Generation generation = 0;

        friend constexpr bool operator==(ItemHandle, ItemHandle) noexcept = default;
    };

} // namespace serakki::item::handle
