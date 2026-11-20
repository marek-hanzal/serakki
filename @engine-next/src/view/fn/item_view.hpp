#pragma once

#include "condition/fn/evaluate_condition.hpp"
#include "material/fn/match_materials.hpp"
#include "view/schema/view.hpp"

#include <expected>

// Reads every projection shares, all on one read of the World with the
// projected Item as Self, origin and author of its Conditions.
namespace serakki::inline next {
    // A gate of the projected Item; UID 0 is open without evaluation.
    [[nodiscard]] std::expected<ConditionResult, Failure> item_gate(const WorldRead &read, std::uint32_t item,
                                                                    std::optional<Uid> condition, bool explain);
    // The witness of an inactive gate.
    [[nodiscard]] Witness witness_of(const ConditionResult &result);
    // The material an Item shows: its first active artwork alternative, else its artwork's own.
    [[nodiscard]] std::expected<Uid, Failure> item_material(const WorldRead &read, std::uint32_t item);
    // A Line's material readiness; a zero input quantity faults.
    [[nodiscard]] std::expected<MaterialMatch, Failure> inspect_line(const WorldRead &read, std::uint32_t owner,
                                                                     const config::ProductionLine &line);
} // namespace serakki::inline next
