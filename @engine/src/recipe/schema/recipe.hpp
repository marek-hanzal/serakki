#pragma once

#include "kernel/types.hpp"
#include "recipe/schema/input.hpp"
#include "time/schema/milliseconds.hpp"
#include "uid/schema/uid.hpp"

#include <cstdint>
#include <vector>

namespace serakki::recipe {

/*
 * Compiled definition from an Item's Production line. The same Recipe
 * supplies Job admission, progress and completion for every instance of
 * that Item. The live Job carries its own remaining time.
 */
struct Recipe {
    /* Authored identity used by commands, events and checkpoints. */
    uid::Uid uid = 0;

    /* Definition index of the Item that owns this Recipe and its Conditions. */
    neon::DefIdx owner_item = neon::kNoDef;

    /* Whole simulation milliseconds of work before the Job can complete. */
    time::Milliseconds runtime_ms = 0;

    /* Optional Condition that admits a new Job before payment. */
    neon::DefIdx available_idx = neon::kNoDef;

    /* Optional Condition that must hold for the Job to accrue time. */
    neon::DefIdx run_while_idx = neon::kNoDef;

    /* Optional Condition that controls whether the line is offered to the player. */
    neon::DefIdx visible_idx = neon::kNoDef;

    /* Authored input order also determines which shortage is reported first. */
    std::vector<Input> materials;

    /* Compiled Outcome program to attempt when the Job is due. */
    std::uint32_t outcome = neon::kNoDef;

    /* Authored choice of the simple Production line presentation. */
    bool simple_ui = false;
};

}
