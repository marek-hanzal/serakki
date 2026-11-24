#pragma once

#include "item-state/schema/item_state.hpp"
#include "record/schema/mark.hpp"
#include "record/schema/records.hpp"

#include <vector>

namespace serakki::record {

    /*
     * Discards the facts and Item captures from a rolled-back operation.
     * Restores the Job-start flag from the same mark for publication.
     */
    inline void truncate(Records &records, Mark mark) noexcept {
        records.entries.resize(mark.entry_count);
        records.captures.resize(mark.capture_count);
        records.has_job_starts = mark.has_job_starts;
    }

} // namespace serakki::record
