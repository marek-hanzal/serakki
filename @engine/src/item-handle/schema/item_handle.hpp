#pragma once

#include "item-handle/schema/generation.hpp"
#include "kernel/types.hpp"
#include "slot/schema/slot.hpp"

namespace serakki::item::handle {

/*
 * Reference to an Item for deferred work within its owning Runtime.
 * Simulation collects the Items with due Intervals before running them.
 * An earlier Interval can retire an Item before its turn, so handle::live
 * checks the captured generation against the current occupant.
 */
struct ItemHandle {
    /*
     * Position in the Item columns. kNoSlot marks an empty handle.
     */
    serakki::slot::Slot slot = neon::kNoSlot;

    /*
     * Generation captured when the Item occupied this slot. Runtime
     * increments it on reuse so deferred work can skip a new occupant.
     */
    Generation generation = 0;

    /*
     * Reports whether a slot was captured. handle::live validates its occupant.
     */
    explicit constexpr operator bool() const noexcept { return slot != neon::kNoSlot; }
    friend constexpr bool operator==(ItemHandle, ItemHandle) noexcept = default;
};

}
