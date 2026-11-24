#pragma once

#include "item-state/schema/item_state.hpp"
#include "record/schema/record.hpp" // IWYU pragma: export

#include <vector>

namespace serakki::record {

    /*
     * Records and Item captures for one command. Session reuses this storage
     * across commands. Outcome rollback restores both lists to the same Mark.
     */
    struct Records {
        /* Command order, including positions reserved ahead of nested effects. */
        std::vector<Record> entries;

        /* Item snapshots referenced by removal records and command results. */
        std::vector<serakki::item::state::ItemState> captures;

        /* Lets publication skip Job-start selection when this command started none. */
        bool has_job_starts = false;
    };

} // namespace serakki::record
