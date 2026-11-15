#include "condition/service/compile_condition.hpp"

#include "engine_symbol/service/read_symbol.hpp"
#include "game_config/schema/game_config.hpp"
#include "runtime_id/service/read_runtime_id.hpp"
#include <cmath>

#include <algorithm>
#include <exception>
#include <string_view>
#include <utility>

namespace serakki {
namespace {

using Json = nlohmann::ordered_json;
struct InvalidCondition final : std::exception {
    explicit InvalidCondition(const char *message) noexcept : diagnostic(message) {}
    [[nodiscard]] const char *what() const noexcept override { return diagnostic; }
    const char *diagnostic;
};

std::uint32_t index_of(std::size_t index) {
    if (index >= ConditionStep::absent)
        throw InvalidCondition{"Condition program capacity exhausted"};
    return static_cast<std::uint32_t>(index);
}

Symbol symbol(const Json &value, const GameConfig &) { return read_author_uid(value); }

Symbol optional_symbol(const Json &source, const char *key, const GameConfig &config) {
    const auto value = source.find(key);
    return value == source.end() ? Symbol{} : symbol(*value, config);
}

std::optional<CounterNumber> counter_bound(const Json &source, const char *key) {
    const auto value = source.find(key);
    if (value == source.end())
        return std::nullopt;
    const auto number = CounterNumber::from_number(value->get<double>());
    if (!number)
        throw InvalidCondition{"Counter bound is outside the canonical numeric range"};
    return *number;
}

GameTime time_bound(const Json &value) {
    const auto time = GameTime::from_minutes(value.get<double>());
    if (!time)
        throw InvalidCondition{"Time bound is outside the canonical clock"};
    return *time;
}

std::optional<std::uint64_t> count_bound(const Json &source, const char *key) {
    const auto value = source.find(key);
    if (value == source.end())
        return std::nullopt;
    return read_runtime_id(*value, true);
}

Selector selector(const Json &source, const GameConfig &config) {
    const auto &type = source.at("type").get_ref<const std::string &>();
    if (type == "any")
        return {};
    if (type == "item")
        return {SelectorKind::item, symbol(source.at("itemUid"), config)};
    if (type == "group")
        return {SelectorKind::group, symbol(source.at("groupUid"), config)};
    throw InvalidCondition{"Selector type is invalid"};
}

QueryDistance distance(const Json &source) {
    const auto &value = source.get_ref<const std::string &>();
    if (value == "any")
        return QueryDistance::any;
    if (value == "self")
        return QueryDistance::self;
    if (value == "close")
        return QueryDistance::close;
    if (value == "near-close")
        return QueryDistance::near_close;
    if (value == "near")
        return QueryDistance::near;
    if (value == "far")
        return QueryDistance::far;
    if (value == "spaces")
        return QueryDistance::spaces;
    throw InvalidCondition{"Query distance is invalid"};
}

ConditionRule read_rule(const Json &node, std::string_view type, const GameConfig &config,
                        ConditionProgram &program) {
    if (type == "has-counter")
        return HasCounterRule{symbol(node.at("counterUid"), config)};
    if (type == "counter")
        return CounterRule{symbol(node.at("counterUid"), config), counter_bound(node, "min"),
                           counter_bound(node, "max"), node.value("minInclusive", true),
                           node.value("maxInclusive", true)};
    if (type == "time")
        return TimeRule{time_bound(node.at("min")), time_bound(node.at("max"))};
    if (type == "range") {
        const auto &query = node.at("query");
        return RangeRule{{selector(query.at("selector"), config), distance(query.at("distance"))},
                         count_bound(node, "min"),
                         count_bound(node, "max")};
    }
    if (type == "pattern") {
        const auto &cells = node.at("cells");
        if (!cells.is_array())
            throw InvalidCondition{"Pattern cells are missing"};
        const auto begin = index_of(program.patterns.size());
        PatternMask mask;
        std::uint16_t typed = 0;
        for (const auto &cell : cells) {
            const auto &x = cell.at("dx");
            const auto &y = cell.at("dy");
            if (!x.is_number() || !y.is_number() ||
                std::floor(x.get<double>()) != x.get<double>() ||
                std::floor(y.get<double>()) != y.get<double>() || x.get<double>() < -1 ||
                x.get<double>() > 1 || y.get<double>() < -1 || y.get<double>() > 1)
                throw InvalidCondition{"Pattern offset is outside its neighborhood"};
            PatternCell prepared;
            prepared.dx = x.get<std::int8_t>();
            prepared.dy = y.get<std::int8_t>();
            const auto &expected = cell.at("expect");
            prepared.empty = expected.is_string() && expected == "empty";
            if (!prepared.empty)
                prepared.selector = selector(expected, config);
            const auto key = static_cast<unsigned>((prepared.dy + 1) * 3 + prepared.dx + 1);
            const auto bit = static_cast<std::uint16_t>(1U << key);
            // Raw repeated offsets keep their last value, including its selector kind.
            const auto clear = static_cast<std::uint16_t>(~bit);
            mask.required &= clear;
            mask.empty &= clear;
            typed &= clear;
            if (prepared.empty)
                mask.empty |= bit;
            else if (prepared.selector.kind == SelectorKind::any)
                mask.required |= bit;
            else
                typed |= bit;
            program.patterns.push_back(prepared);
        }
        PatternRule rule{begin, index_of(cells.size())};
        if (typed == 0)
            rule.mask = mask;
        return rule;
    }
    if (type == "in-space")
        return InSpaceRule{symbol(node.at("spaceUid"), config)};
    if (type == "atmosphere-phase") {
        AtmospherePhaseRule result{symbol(node.at("atmosphereUid"), config),
                                   optional_symbol(node, "phaseUid", config),
                                   {}};
        const auto &space = node.at("space");
        const auto &scope = space.at("type").get_ref<const std::string &>();
        if (scope == "space") {
            result.named_space_uid = symbol(space.at("spaceUid"), config);
        } else if (scope != "origin") {
            throw InvalidCondition{"Atmosphere Space type is invalid"};
        }
        return result;
    }
    throw InvalidCondition{"Rule type is invalid"};
}

std::optional<ConditionError> selector_failure(Selector value, const GameConfig &config) {
    ConditionError error;
    switch (value.kind) {
    case SelectorKind::any:
        return std::nullopt;
    case SelectorKind::item:
        if (config.item(value.uid))
            return std::nullopt;
        error.reason = ConditionFailure::item_not_found;
        error.item_uid = value.uid;
        return error;
    case SelectorKind::group:
        if (config.has_group(value.uid))
            return std::nullopt;
        error.reason = ConditionFailure::missing_group;
        error.group_uid = value.uid;
        return error;
    }
    std::unreachable();
}

std::optional<ConditionError> rule_failure(const ConditionRule &rule, const GameConfig &config,
                                           const ConditionProgram &program) {
    if (const auto *range = std::get_if<RangeRule>(&rule))
        return selector_failure(range->query.selector, config);
    if (const auto *pattern = std::get_if<PatternRule>(&rule)) {
        for (std::size_t offset = 0; offset < pattern->count; ++offset) {
            const auto &cell = program.patterns[pattern->offset + offset];
            if (!cell.empty) {
                auto failure = selector_failure(cell.selector, config);
                if (failure)
                    return failure;
            }
        }
    }
    ConditionError error;
    if (const auto *space = std::get_if<InSpaceRule>(&rule)) {
        if (!config.space(space->uid)) {
            error.reason = ConditionFailure::missing_space;
            error.space_uid = space->uid;
            return error;
        }
    }
    if (const auto *phase = std::get_if<AtmospherePhaseRule>(&rule)) {
        error.space_uid = phase->named_space_uid;
        error.atmosphere_uid = phase->atmosphere_uid;
        error.phase_uid = phase->phase_uid;
        const auto *atmosphere = config.atmosphere(phase->atmosphere_uid);
        if (phase->named_space_uid.present() && !config.space(phase->named_space_uid))
            error.reason = ConditionFailure::missing_space;
        else if (!atmosphere)
            error.reason = ConditionFailure::missing_atmosphere;
        else if (phase->phase_uid.present() &&
                 std::ranges::find(atmosphere->phases, phase->phase_uid, &AtmospherePhase::uid) ==
                     atmosphere->phases.end())
            error.reason = ConditionFailure::missing_atmosphere_phase;
        else
            return std::nullopt;
        return error;
    }
    return std::nullopt;
}

bool is_spatial(const ConditionRule &rule) {
    return std::holds_alternative<RangeRule>(rule) || std::holds_alternative<PatternRule>(rule) ||
           std::holds_alternative<InSpaceRule>(rule) ||
           (std::holds_alternative<AtmospherePhaseRule>(rule) &&
            !std::get<AtmospherePhaseRule>(rule).named_space_uid.present());
}

void append_error(ConditionProgram &program, const ConditionError &error, std::uint32_t step) {
    const auto index = index_of(program.errors.size());
    program.errors.push_back(error);
    program.admission.push_back({ConditionAdmissionKind::error, step, index});
}

struct Pending {
    const Json *node{};
    ConditionProvenance provenance;
    std::uint32_t index{}, depth{};
    bool inverted = false;
    bool close = false;
};

} // namespace

ConditionProgram compile_condition(const Json &source, const GameConfig &config,
                                   std::pmr::memory_resource *memory) {
    ConditionProgram program{memory};
    program.uid = symbol(source.at("uid"), config);
    std::pmr::vector<Pending> pending{memory};
    pending.push_back({&source.at("root"), {{}, 0}, 0, 0, false, false});
    std::uint32_t last_hint = ConditionStep::absent;
    bool origin_prepared = false;
    ConditionProvenance current;
    try {
        while (!pending.empty()) {
            const auto entry = pending.back();
            pending.pop_back();
            if (entry.close) {
                auto &step = program.steps[entry.index];
                step.index = index_of(program.steps.size());
                if (last_hint != ConditionStep::absent && last_hint > entry.index)
                    step.last_hint = last_hint;
                continue;
            }
            current = entry.provenance;
            const auto &node = *entry.node;
            const auto &type = node.at("type").get_ref<const std::string &>();
            const bool inverted = entry.inverted != node.value("not", false);
            const auto index = index_of(program.steps.size());
            if (type == "group") {
                const auto uid = symbol(node.at("uid"), config);
                const auto &children = node.at("children");
                if (!children.is_array())
                    throw InvalidCondition{"Group children are missing"};
                if (children.empty()) {
                    ConditionError error;
                    error.reason = ConditionFailure::empty_ruleset;
                    error.provenance = {uid, std::nullopt};
                    append_error(program, error, index);
                    break;
                }
                const auto &operation = node.at("operator").get_ref<const std::string &>();
                if (operation != "and" && operation != "or")
                    throw InvalidCondition{"Group operator is invalid"};
                ConditionStep step;
                step.kind = (operation == "and") != inverted ? ConditionStepKind::all
                                                             : ConditionStepKind::any;
                program.steps.push_back(step);
                const auto depth = entry.depth + 1;
                if (depth == 0)
                    throw InvalidCondition{"Condition nesting capacity exhausted"};
                program.max_depth = std::max(program.max_depth, depth);
                pending.push_back({nullptr, {}, index, depth, false, true});
                for (std::size_t child = children.size(); child > 0; --child)
                    pending.push_back({&children[child - 1],
                                       {uid, index_of(child - 1)},
                                       0,
                                       depth,
                                       inverted,
                                       false});
                continue;
            }
            auto rule = read_rule(node, type, config, program);
            const auto payload = index_of(program.rules.size());
            program.rules.push_back(rule);
            ConditionStep step;
            step.index = payload;
            step.inverted = inverted;
            step.provenance = current;
            program.steps.push_back(step);
            const auto &prepared = program.rules.back();
            if (auto failure = rule_failure(prepared, config, program)) {
                if (failure->reason != ConditionFailure::item_not_found)
                    failure->provenance = current;
                append_error(program, *failure, index);
                break;
            }
            if (is_spatial(prepared) && !origin_prepared) {
                program.admission.push_back({ConditionAdmissionKind::origin, index, 0});
                origin_prepared = true;
            }
            if (const auto *counter = std::get_if<CounterRule>(&prepared))
                program.admission.push_back(
                    {ConditionAdmissionKind::counter, index, counter->uid.value});
            else if (const auto *presence = std::get_if<HasCounterRule>(&prepared))
                program.admission.push_back(
                    {ConditionAdmissionKind::counter, index, presence->uid.value});
            if (node.value("hasHint", false)) {
                program.steps.back().has_hint = true;
                last_hint = index;
            }
        }
    } catch (const InvalidCondition &failure) {
        ConditionError error;
        error.reason = ConditionFailure::invalid_data;
        error.provenance = current;
        error.diagnostic = failure.diagnostic;
        append_error(program, error, index_of(program.steps.size()));
    } catch (const Json::exception &failure) {
        ConditionError error;
        error.reason = ConditionFailure::invalid_data;
        error.provenance = current;
        error.diagnostic = "Invalid functional Condition shape.";
        append_error(program, error, index_of(program.steps.size()));
    }
    return program;
}

} // namespace serakki
