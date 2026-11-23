#pragma once

#include "board-location/schema/location.hpp"
#include "identity/schema/identity.hpp"
#include "kernel/types.hpp"
#include "runtime-undo/schema/mark.hpp"
#include "slot/schema/slot.hpp"
#include "definition/schema/def_ref.hpp"

#include <optional>

namespace serakki::runtime {
class Runtime;
}

namespace serakki::condition {

/*
 * The subject and pinned views used to read a Condition within a command.
 * An Outcome can reuse the context after earlier effects have changed Runtime.
 */
struct Context {
    /* Live rows and undo history that provide the pinned views. */
    serakki::runtime::Runtime &runtime;

    /* Population, pattern occupancy, and clock used by the rules. */
    serakki::runtime::undo::Mark population_mark = 0;

    /* Origin, active Space definition, and Atmosphere override. */
    serakki::runtime::undo::Mark context_mark = 0;

    /* Snapshot in which the captured Self slot and its Counters are read. */
    serakki::runtime::undo::Mark self_mark = 0;

    /* Captured Self slot or kNoSlot if only the subject identity is known. */
    serakki::slot::Slot self_slot = neon::kNoSlot;

    /* Exact Item identity that must match a captured slot, or zero for no subject. */
    serakki::identity::Identity subject_id = 0;

    /* Board coordinate for spatial rules, when the caller has an origin. */
    std::optional<serakki::board::location::Location> origin;

    /* Definition that authored the Condition. In a contact, Self can be a different Item. */
    neon::DefRef author{};
};

}
