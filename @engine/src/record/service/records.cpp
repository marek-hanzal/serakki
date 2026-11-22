#include "record/service/records.hpp"

#include "runtime-retirement/schema/report.hpp"
#include "item-state/schema/item_state.hpp"
#include "runtime-retirement/schema/aborted_job.hpp"

#include <cstdint>
#include <optional>
#include <utility>

namespace serakki::record {

using serakki::item::record::RemoveRecord;
using serakki::job::record::JobRecord;
using serakki::space::record::NavigationRecord;

std::optional<std::uint32_t> Records::append_item_retirement(serakki::runtime::retirement::Report &&report) {
    if (report.items.empty()) return std::nullopt;

    const auto root_id = report.items.front().id;
    for (const auto &job : report.aborted_jobs) {
        if (job.owner_id == root_id) {
            append(JobRecord{
                JobRecord::Kind::owner_removed, job.space, job.job_id, job.owner_id, job.owner_uid, job.recipe_uid,
            });
        }
    }
    if (report.evacuated_from) {
        append(NavigationRecord{report.evacuated_from, report.evacuated_to, report.evacuated_def});
    }

    const auto root_capture = static_cast<std::uint32_t>(captures_.size());
    for (auto &item : report.items) {
        append(RemoveRecord{store_capture(std::move(item))});
    }
    return root_capture;
}

}
