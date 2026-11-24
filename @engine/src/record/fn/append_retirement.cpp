#include "record/fn/append_retirement.hpp"

#include "item-state/schema/item_state.hpp"
#include "record/fn/append.hpp"
#include "record/fn/store_capture.hpp"
#include "record/schema/records.hpp"
#include "retirement/schema/aborted_job.hpp"
#include "retirement/schema/report.hpp"

#include <cstdint>
#include <optional>
#include <utility>
#include <vector>

namespace serakki::record {

    using serakki::item::record::RemoveRecord;
    using serakki::job::record::JobRecord;
    using serakki::space::record::NavigationRecord;

    std::optional<std::uint32_t> append_retirement(Records &records, serakki::retirement::Report &&report) {
        if (report.items.empty()) {
            return std::nullopt;
        }

        const auto root_id = report.items.front().id;
        for (const auto &job : report.aborted_jobs) {
            if (job.owner_id == root_id) {
                append(
                    records,
                    JobRecord{
                        JobRecord::Kind::owner_removed,
                        job.space,
                        job.job_id,
                        job.owner_id,
                        job.owner_uid,
                        job.recipe_uid,
                    }
                );
            }
        }
        if (report.evacuated_from) {
            append(records, NavigationRecord{report.evacuated_from, report.evacuated_to, report.evacuated_def});
        }

        const auto root_capture = static_cast<std::uint32_t>(records.captures.size());
        for (auto &item : report.items) {
            append(records, RemoveRecord{store_capture(records, std::move(item))});
        }
        return root_capture;
    }

} // namespace serakki::record
