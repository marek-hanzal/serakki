#pragma once

#include "config/schema/condition_program.hpp"
#include "failure/schema/failure.hpp"
#include "identity/schema/location.hpp"
#include "world/service/world_read.hpp"

#include <cstdint>
#include <expected>
#include <optional>

namespace serakki::inline next {
    // What one evaluation reads. Three reads of the World, which interactions take
    // at different moments: the population (time, counts, patterns, the phase
    // clock), the Self read (Counters and the Self identity) and the context
    // (origin geometry, Space definitions, atmospheres). Then the Self Item (its
    // row when the caller holds it, else found by `subject`), the origin cell
    // spatial rules measure from, the Item definition whose Condition it is, and
    // whether a failing result explains itself by its hinted rules.
    struct ConditionFacts {
        WorldRead population, self_world, context;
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

    // The facts of a Condition an Item evaluates about itself on one read: the
    // Item is Self, origin and author.
    [[nodiscard]] inline ConditionFacts item_facts(const WorldRead &read, std::uint32_t item, bool explain = false) {
        const auto core = read.item_core(item);
        return {read, read, read, item, core.id, read.location(item), core.definition, explain};
    }

    // Evaluates an Item-local Condition. Conditions are pure: they draw no
    // randomness and write nothing. A configuration fault or an inadmissible
    // subject or origin refuses the evaluation; callers never turn that into false.
    [[nodiscard]] std::expected<ConditionResult, Failure> evaluate_condition(Uid condition, const ConditionFacts &facts);
} // namespace serakki::inline next
