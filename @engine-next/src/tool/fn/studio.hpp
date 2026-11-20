#pragma once

#include "apply/schema/applied.hpp"
#include "tool/schema/relocation.hpp"

namespace serakki::inline next {
    // Makes an initialized Space instance current.
    [[nodiscard]] std::expected<std::monostate, Failure> show_space(ApplyContext &context, Identity space);
    // Moves an unheld Item to a free enabled cell outside its own inventory tree;
    // even a move to its own cell revises it and reports a placement.
    [[nodiscard]] std::expected<Relocation, Failure> relocate_item(ApplyContext &context, Identity item,
                                                                   const Location &location);
    // Rebuilds a Space instance from a definition, discarding everything on it,
    // held or not, with no Job aborts and no spawns reported.
    [[nodiscard]] std::expected<std::monostate, Failure> reset_space(ApplyContext &context, Identity space,
                                                                     Uid definition);
} // namespace serakki::inline next
