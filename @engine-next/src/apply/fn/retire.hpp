#pragma once

#include "apply/schema/applied.hpp"
#include "checkpoint/schema/checkpoint.hpp"

#include <vector>

namespace serakki::inline next {
    // What retiring Item trees removed: the captured Items (each root, then its
    // descendants by order key), the Jobs they owned and an evacuation of the
    // current Space.
    struct Retired {
        struct Job {
            Identity job = 0, space = 0, owner = 0;
            Uid item_uid = 0, production_uid = 0;
        };
        std::vector<StateItem> items;
        std::vector<Job> jobs;
        Identity evacuated_from = 0, evacuated_to = 0;
    };

    // A descendant's capture with its order key, for callers that order several trees together.
    using Descendants = std::vector<std::pair<std::uint64_t, StateItem>>;

    // Retires an Item and, breadth first through its owned Spaces in creation
    // order, everything inside them, then those Spaces. Holds of descendants do
    // not block; the caller checks the root. Leaving the current Space returns
    // to the home Space; leaving the previous Space forgets it. Descendants
    // follow the root by order key, or go to `descendants` when given.
    void retire_tree(World &world, std::uint32_t root, Retired &retired, Descendants *descendants = nullptr);

    // Appends the removal receipts: the owner-removed abort of `job_owner`'s Job
    // only, the evacuation, then each removal. Returns the root removal's index.
    std::size_t append_retired(ReceiptLog &receipts, const Retired &retired, Identity job_owner, Uid destroyed);
} // namespace serakki::inline next
