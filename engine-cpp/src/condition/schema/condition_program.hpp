#pragma once

#include "counter/schema/counter.hpp"
#include "engine_symbol/schema/symbol.hpp"
#include "game_time/schema/game_time.hpp"
#include "item_query/schema/query.hpp"
#include "runtime_id/schema/runtime_id.hpp"

#include <cstdint>
#include <limits>
#include <memory_resource>
#include <optional>
#include <variant>
#include <vector>

namespace serakki {

enum class ConditionFailure : std::uint8_t {
    item_not_found,
    missing_condition,
    empty_condition,
    empty_ruleset,
    missing_origin,
    invalid_origin,
    space_not_found,
    missing_subject,
    invalid_subject,
    missing_counter,
    missing_group,
    missing_space,
    missing_atmosphere,
    missing_atmosphere_phase,
    invalid_data
};

struct ConditionProvenance {
    Symbol rule_set_uid;
    std::optional<std::uint32_t> rule_index;
};

// Error identities remain exact Symbols; wire projection belongs to the host boundary.
struct ConditionError {
    ConditionFailure reason = ConditionFailure::invalid_data;
    Symbol definitions_uid;
    RuntimeId subject_item_id{};
    Symbol condition_uid;
    ConditionProvenance provenance;
    Symbol item_uid, counter_uid, group_uid, space_uid, atmosphere_uid, phase_uid;
    RuntimeId space{};
    const char *diagnostic = nullptr;
};

struct HasCounterRule {
    Symbol uid;
};
struct CounterRule {
    Symbol uid;
    std::optional<CounterNumber> min, max;
    bool min_inclusive = true;
    bool max_inclusive = true;
};
struct TimeRule {
    GameTime min, max;
};
struct RangeRule {
    ItemQuery query;
    std::optional<std::uint64_t> min, max;
};
struct PatternMask {
    std::uint16_t required{}, empty{};
};
struct PatternRule {
    std::uint32_t offset{}, count{};
    std::optional<PatternMask> mask = std::nullopt;
};
struct InSpaceRule {
    Symbol uid;
};
struct AtmospherePhaseRule {
    Symbol atmosphere_uid, phase_uid;
    Symbol named_space_uid;
};
using ConditionRule = std::variant<HasCounterRule, CounterRule, TimeRule, RangeRule, PatternRule,
                                   InSpaceRule, AtmospherePhaseRule>;
struct PatternCell {
    std::int8_t dx{}, dy{};
    bool empty = false;
    Selector selector;
};

enum class ConditionStepKind : std::uint8_t { rule, all, any };
struct ConditionStep {
    static constexpr auto absent = std::numeric_limits<std::uint32_t>::max();
    ConditionStepKind kind = ConditionStepKind::rule;
    bool inverted = false;
    // Rule payload index or exclusive Group end. No execution-time tree allocation.
    std::uint32_t index{};
    std::uint32_t last_hint = absent;
    ConditionProvenance provenance;
    bool has_hint = false;
};

enum class ConditionAdmissionKind : std::uint8_t { origin, counter, error };
struct ConditionAdmission {
    ConditionAdmissionKind kind;
    std::uint32_t step{};
    // Error-table index for error, interned Counter identity for counter.
    std::uint32_t payload{};
};

struct ConditionProgram {
    explicit ConditionProgram(std::pmr::memory_resource *memory)
        : steps(memory), rules(memory), patterns(memory), admission(memory), errors(memory) {}
    Symbol uid;
    std::uint32_t max_depth{};
    std::pmr::vector<ConditionStep> steps;
    std::pmr::vector<ConditionRule> rules;
    std::pmr::vector<PatternCell> patterns;
    std::pmr::vector<ConditionAdmission> admission;
    std::pmr::vector<ConditionError> errors;
};

} // namespace serakki
