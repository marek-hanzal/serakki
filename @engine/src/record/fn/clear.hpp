#pragma once

#include "item-state/schema/item_state.hpp"
#include "record/schema/records.hpp"

#include <vector>

namespace serakki::record {

    /* Empties the command and its captures so Session can reuse their storage. */
    inline void clear(Records &records) noexcept {
        records.entries.clear();
        records.captures.clear();
        records.has_job_starts = false;
    }

} // namespace serakki::record
