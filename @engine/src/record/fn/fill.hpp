#pragma once

#include "record/schema/records.hpp"

#include <cstdint>
#include <type_traits>
#include <utility>
#include <vector>

namespace serakki::record {

    /*
     * Completes a reserved position after the effects it caused have finished.
     * Publication still sees the completed record ahead of those effects.
     */
    template <typename RecordType> void fill(Records &records, std::uint32_t index, RecordType &&entry) {
        if constexpr (std::is_same_v<std::decay_t<RecordType>, serakki::job::record::JobRecord>) {
            if (entry.kind == serakki::job::record::JobRecord::Kind::started) {
                records.has_job_starts = true;
            }
        }
        records.entries[index] = std::forward<RecordType>(entry);
    }

} // namespace serakki::record
