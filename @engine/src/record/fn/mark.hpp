#pragma once

#include "item-state/schema/item_state.hpp"
#include "record/schema/mark.hpp"
#include "record/schema/records.hpp"

#include <vector>

namespace serakki::record {

    /* Saves the record and capture positions before an operation can produce facts. */
    [[nodiscard]] inline Mark mark(const Records &records) noexcept {
        return {records.entries.size(), records.captures.size(), records.has_job_starts};
    }

} // namespace serakki::record
