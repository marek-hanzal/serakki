#pragma once

#include "definition/schema/index.hpp"
#include "outcome/schema/program_index.hpp"
#include "recipe/schema/input.hpp"
#include "time/schema/milliseconds.hpp"
#include "uid/schema/uid.hpp"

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
        definition::Index owner_item = definition::kNoIndex;

        /* Whole simulation milliseconds of work before the Job can complete. */
        time::Milliseconds runtime_ms = 0;

        /* Optional Condition that admits a new Job before payment. */
        definition::Index available_idx = definition::kNoIndex;

        /* Optional Condition that must hold for the Job to accrue time. */
        definition::Index run_while_idx = definition::kNoIndex;

        /* Optional Condition that controls whether the line is offered to the player. */
        definition::Index visible_idx = definition::kNoIndex;

        /* Authored input order also determines which shortage is reported first. */
        std::vector<Input> materials;

        /* Compiled Outcome program to attempt when the Job is due. */
        serakki::outcome::ProgramIndex outcome = serakki::outcome::kNoProgram;

        /* Authored choice of the simple Production line presentation. */
        bool simple_ui = false;
    };

} // namespace serakki::recipe
