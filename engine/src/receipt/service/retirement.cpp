#include "receipt/service/retirement.hpp"

namespace serakki {
    std::optional<std::uint32_t> append_retired(ReceiptArena &receipts, RetiredItems &&retired,
                                                Identity root_job_owner,
                                                DefinitionId evacuated_definition) {
        if (root_job_owner)
            for (const auto &captured : retired.aborted_jobs)
                if (captured.job.owner == root_job_owner)
                    receipts.append<WorkRecord>(WorkEvent::owner_removed,
                                                captured.space,
                                                captured.job.id,
                                                captured.job.owner,
                                                captured.owner_definition,
                                                captured.job.recipe);
        if (retired.evacuated_from)
            receipts.append<NavigationRecord>(retired.evacuated_from,
                                              retired.evacuated_to,
                                              evacuated_definition);
        std::optional<std::uint32_t> root;
        for (auto &item : retired.items) {
            const auto capture = receipts.capture(std::move(item));
            if (!root)
                root = capture;
            receipts.append<RemovalRecord>(capture);
        }
        return root;
    }
} // namespace serakki
