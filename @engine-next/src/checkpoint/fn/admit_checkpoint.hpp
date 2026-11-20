#pragma once

#include "checkpoint/schema/checkpoint.hpp"
#include "config/service/config.hpp"
#include "failure/schema/failure.hpp"

#include <optional>

namespace serakki::inline next {
    // Admits a restored checkpoint for the compiled configuration, or returns its
    // refusal. The precedence is the contract's: value admission, a missing Item
    // definition, structural faults, collected world issues, then identities
    // beyond the cursor.
    [[nodiscard]] std::optional<Failure> admit_checkpoint(const Checkpoint &checkpoint, const Config &config);

    // Admits a world state with admitted values: a missing Item definition,
    // structural faults, then the collected world issues. Constructed worlds pass
    // it before their first commit.
    [[nodiscard]] std::optional<Failure> admit_world(const State &state, const Config &config);
} // namespace serakki::inline next
