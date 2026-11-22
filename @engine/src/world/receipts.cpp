#include "world/receipts.hpp"

#include "item-state/schema/item_state.hpp"
#include "world/world_types.hpp"

#include <cstdint>
#include <optional>
#include <utility>

namespace neon {

std::optional<std::uint32_t> ReceiptArena::append_item_retirement(RetireReport &&report) {
    if (report.items.empty()) return std::nullopt;

    const auto root_id = report.items.front().id;
    for (const auto &job : report.aborted_jobs) {
        if (job.owner_id == root_id) {
            append(WorkReceipt{
                WorkEventKind::owner_removed, job.space, job.job_id, job.owner_id, job.owner_uid, job.recipe_uid,
            });
        }
    }
    if (report.evacuated_from) {
        append(NavReceipt{report.evacuated_from, report.evacuated_to, report.evacuated_def});
    }

    const auto root_capture = static_cast<std::uint32_t>(captures_.size());
    for (auto &item : report.items) {
        append(RemoveReceipt{store_capture(std::move(item))});
    }
    return root_capture;
}

} // namespace neon
