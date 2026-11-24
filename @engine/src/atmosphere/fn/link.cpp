#include "atmosphere/fn/link.hpp"

#include "identity/schema/identity.hpp"
#include "slot/schema/slot.hpp"
#include "space-runtime/schema/space_runtime.hpp"
#include "space/schema/spaces.hpp"

#include <cstdint>
#include <vector>

namespace serakki::atmosphere {

    using identity::Identity;
    using serakki::slot::kNoSlot;
    using slot::Slot;

    void link_override(space::Spaces &spaces, Slot space_slot) {
        const Identity space_id = spaces.rows[space_slot].id;
        Slot previous_slot = spaces.atmosphere_tail;
        Slot next_slot = kNoSlot;
        if (space_id < UINT32_MAX) {
            previous_slot = spaces.numeric_atmosphere_tail;
            if (previous_slot != kNoSlot && spaces.rows[previous_slot].id > space_id) {
                next_slot = spaces.atmosphere_head;
                while (next_slot != kNoSlot && spaces.rows[next_slot].id < UINT32_MAX &&
                       spaces.rows[next_slot].id < space_id) {
                    next_slot = spaces.rows[next_slot].atmosphere_next;
                }
                previous_slot =
                    (next_slot == kNoSlot) ? spaces.atmosphere_tail : spaces.rows[next_slot].atmosphere_prev;
            } else {
                next_slot =
                    (previous_slot == kNoSlot) ? spaces.atmosphere_head : spaces.rows[previous_slot].atmosphere_next;
            }
            if (next_slot == kNoSlot || spaces.rows[next_slot].id >= UINT32_MAX) {
                spaces.numeric_atmosphere_tail = space_slot;
            }
        }
        spaces.rows[space_slot].atmosphere_prev = previous_slot;
        spaces.rows[space_slot].atmosphere_next = next_slot;
        if (previous_slot == kNoSlot) {
            spaces.atmosphere_head = space_slot;
        } else {
            spaces.rows[previous_slot].atmosphere_next = space_slot;
        }
        if (next_slot == kNoSlot) {
            spaces.atmosphere_tail = space_slot;
        } else {
            spaces.rows[next_slot].atmosphere_prev = space_slot;
        }
    }

    void unlink_override(space::Spaces &spaces, Slot space_slot) {
        const Slot previous_slot = spaces.rows[space_slot].atmosphere_prev;
        const Slot next_slot = spaces.rows[space_slot].atmosphere_next;
        if (previous_slot == kNoSlot) {
            spaces.atmosphere_head = next_slot;
        } else {
            spaces.rows[previous_slot].atmosphere_next = next_slot;
        }
        if (next_slot == kNoSlot) {
            spaces.atmosphere_tail = previous_slot;
        } else {
            spaces.rows[next_slot].atmosphere_prev = previous_slot;
        }
        if (spaces.numeric_atmosphere_tail == space_slot) {
            spaces.numeric_atmosphere_tail =
                (previous_slot != kNoSlot && spaces.rows[previous_slot].id < UINT32_MAX) ? previous_slot : kNoSlot;
        }
        spaces.rows[space_slot].atmosphere_prev = kNoSlot;
        spaces.rows[space_slot].atmosphere_next = kNoSlot;
    }

    void link_transition(space::Spaces &spaces, Slot space_slot) {
        spaces.rows[space_slot].transition_prev = spaces.transition_tail;
        spaces.rows[space_slot].transition_next = kNoSlot;
        if (spaces.transition_tail == kNoSlot) {
            spaces.transition_head = space_slot;
        } else {
            spaces.rows[spaces.transition_tail].transition_next = space_slot;
        }
        spaces.transition_tail = space_slot;
    }

    void unlink_transition(space::Spaces &spaces, Slot space_slot) {
        const Slot previous_slot = spaces.rows[space_slot].transition_prev;
        const Slot next_slot = spaces.rows[space_slot].transition_next;
        if (previous_slot == kNoSlot) {
            spaces.transition_head = next_slot;
        } else {
            spaces.rows[previous_slot].transition_next = next_slot;
        }
        if (next_slot == kNoSlot) {
            spaces.transition_tail = previous_slot;
        } else {
            spaces.rows[next_slot].transition_prev = previous_slot;
        }
        spaces.rows[space_slot].transition_prev = kNoSlot;
        spaces.rows[space_slot].transition_next = kNoSlot;
    }

} // namespace serakki::atmosphere
