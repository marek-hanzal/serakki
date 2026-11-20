#pragma once

#include "apply/schema/applied.hpp"

#include <expected>
#include <variant>
#include <vector>

namespace serakki::inline next {
    // Builds the configured start in an empty World: every initial Space in order
    // with its initial Board, each reported as a Space reset, then home becomes
    // current. Identities are issued in the contract order: a Space, then per
    // spawn its Item and the Item's revision. Deferred configuration faults
    // surface here at first use; a refusal leaves partial writes for the command
    // to abort.
    [[nodiscard]] std::expected<std::monostate, Failure> start_game(ApplyContext &context);
} // namespace serakki::inline next
