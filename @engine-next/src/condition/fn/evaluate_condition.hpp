#pragma once

#include "config/schema/condition_program.hpp"
#include "failure/schema/failure.hpp"
#include "identity/schema/location.hpp"
#include "world/service/world_read.hpp"

#include <cstdint>
#include <expected>
#include <optional>

namespace serakki::inline next {
    // What one evaluation reads: the World, the Self Item (its row when the
    // caller holds it, else found by `subject`), the origin cell spatial rules
    // measure from, the Item definition whose Condition it is, and whether a
    // failing result explains itself by its hinted rules.
    struct ConditionFacts {
        WorldRead world;
        std::uint32_t self = no_row;
        Identity subject = 0;
        std::optional<Location> origin;
        std::uint32_t author = 0;
        bool explain = false;
    };

    // A rule witness is reported only for an inactive result; `has_hint` only when explained.
    struct ConditionResult {
        bool active = false;
        Uid condition_uid = 0;
        RuleWitness witness;
        bool has_hint = false;
    };

    // Evaluates an Item-local Condition. Conditions are pure: they draw no
    // randomness and write nothing. A configuration fault or an inadmissible
    // subject or origin refuses the evaluation; callers never turn that into false.
    [[nodiscard]] std::expected<ConditionResult, Failure> evaluate_condition(Uid condition, const ConditionFacts &facts);
} // namespace serakki::inline next
