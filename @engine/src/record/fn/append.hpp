#pragma once

#include "record/schema/records.hpp"

#include <cstdint>
#include <type_traits>
#include <utility>
#include <vector>

namespace serakki::record {

    /*
     * Appends one fact in command order and returns its index for publication.
     * Job starts enable the filter that hides starts cancelled in the same command.
     */
    template <typename RecordType> std::uint32_t append(Records &records, RecordType &&entry) {
        if constexpr (std::is_same_v<std::decay_t<RecordType>, serakki::job::record::JobRecord>) {
            if (entry.kind == serakki::job::record::JobRecord::Kind::started) {
                records.has_job_starts = true;
            }
        }
        const auto index = static_cast<std::uint32_t>(records.entries.size());
        records.entries.emplace_back(std::forward<RecordType>(entry));
        return index;
    }

} // namespace serakki::record
