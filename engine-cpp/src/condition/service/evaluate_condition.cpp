#include "condition/service/evaluate_condition.hpp"

#include "engine_profile/service/engine_profile.hpp"
#include "game_config/schema/game_config.hpp"

#include <algorithm>
#include <array>
#include <stdexcept>
#include <type_traits>
#include <utility>

namespace serakki {
namespace {

std::shared_ptr<RuntimeMemory> require_memory(std::shared_ptr<RuntimeMemory> memory) {
    if (!memory)
        throw std::invalid_argument("ConditionEvaluator requires a memory owner");
    return memory;
}

struct Evaluation {
    const GameConfig &config;
    const ConditionContext &context;
    const RuntimeState *subject_state;
    const RuntimeItem *subject;
    EngineProfile *profile;
    std::uint64_t tick;
};

ConditionError error_context(ConditionError error, Symbol condition_uid,
                             const ConditionContext &context) {
    error.definitions_uid = context.definitions_uid;
    error.subject_item_id = context.subject_item_id;
    error.condition_uid = condition_uid;
    return error;
}

ConditionError failure(ConditionFailure reason, Symbol condition_uid,
                       const ConditionContext &context, ConditionProvenance provenance = {}) {
    ConditionError error;
    error.reason = reason;
    error.provenance = provenance;
    return error_context(error, condition_uid, context);
}

const BoardLocation &admitted_origin(const ConditionContext &context) {
    if (!context.origin)
        throw std::logic_error("Spatial Condition ran before its origin admission");
    return *context.origin;
}

bool matches_selector(Selector selector, const RuntimeItem &item, const GameConfig &config) {
    switch (selector.kind) {
    case SelectorKind::any:
        return true;
    case SelectorKind::item:
        return selector.uid == item.item_uid;
    case SelectorKind::group: {
        const auto *definition = config.item(item.item_uid);
        if (!definition)
            throw std::logic_error("Pinned canonical Item lost its immutable definition");
        return std::ranges::find(definition->groups, selector.uid) != definition->groups.end();
    }
    }
    std::unreachable();
}

bool matches_range(const RangeRule &rule, const Evaluation &evaluation) {
    const auto &context = evaluation.context;
    const auto &origin = admitted_origin(context);
    ProfileScope profile{evaluation.profile, ProfileOperation::query, evaluation.tick};
    // Authored safe-integer bounds cannot overflow this increment. Work is bounded
    // by the concrete pinned population, never by an allocation sized to the demand.
    const auto limit = rule.max ? *rule.max + 1 : rule.min.value_or(0);
    std::uint64_t count = 0;
    std::uint64_t visited = 0;
    const auto inspect = [&](std::size_t ordinal) {
        ++visited;
        const auto &item = context.facts.item(ordinal);
        if (matches_selector(rule.query.selector, item, evaluation.config) &&
            matches_distance(rule.query.distance, origin.space, origin.position, item.space,
                             item.position()))
            ++count;
    };
    // Zero demand and cross-Space queries keep their original zero/full work.
    const auto board = limit != 0 && rule.query.distance != QueryDistance::spaces
                           ? context.facts.board_ordinals(origin.space, evaluation.config)
                           : std::nullopt;
    if (board) {
        for (std::size_t index = 0; index < board->size() && count < limit; ++index)
            inspect((*board)[index]);
    } else {
        for (std::size_t ordinal = 0; ordinal < context.facts.item_count() && count < limit;
             ++ordinal)
            inspect(ordinal);
    }
    profile.work_units(visited);
    return (!rule.min || count >= *rule.min) && (!rule.max || count <= *rule.max);
}

bool matches_pattern(const PatternRule &rule, const ConditionProgram &program,
                     const Evaluation &evaluation) {
    ProfileScope profile{evaluation.profile, ProfileOperation::query, evaluation.tick};
    if (rule.count == 0)
        return false;
    const auto &context = evaluation.context;
    const auto &origin = admitted_origin(context);
    if (rule.mask) {
        if (const auto board = context.facts.board_occupancy(origin.space, evaluation.config)) {
            std::uint16_t window = 0;
            for (int dy = -1; dy <= 1; ++dy) {
                const auto y = static_cast<std::int64_t>(origin.position.y) + dy;
                if (y < 0 || static_cast<std::uint64_t>(y) >= board->geometry.height)
                    continue;
                const auto row = board->rows[static_cast<std::size_t>(y)];
                const auto x = origin.position.x;
                // Admitted x is 0..63; neither edge can shift a word by 64.
                const auto nearby = x == 0 ? row << 1U : row >> (x - 1U);
                const auto shift = static_cast<unsigned>((dy + 1) * 3);
                window |= static_cast<std::uint16_t>((nearby & 7U) << shift);
            }
            return (window & rule.mask->required) == rule.mask->required &&
                   (window & rule.mask->empty) == 0;
        }
    }
    std::array<const PatternCell *, 9> remaining{};
    std::uint32_t count = 0;
    for (std::size_t offset = 0; offset < rule.count; ++offset) {
        const auto &cell = program.patterns[rule.offset + offset];
        const auto key = static_cast<std::size_t>((cell.dy + 1) * 3 + cell.dx + 1);
        if (!remaining[key])
            ++count;
        remaining[key] = &cell;
    }
    std::uint64_t visited = 0;
    const auto inspect = [&](std::size_t ordinal) -> std::optional<bool> {
        ++visited;
        const auto &item = context.facts.item(ordinal);
        if (item.space != origin.space)
            return std::nullopt;
        // Origin was admitted against a 1..64 Board; signed differences cannot wrap.
        const auto dx =
            static_cast<std::int64_t>(item.x) - static_cast<std::int64_t>(origin.position.x);
        const auto dy =
            static_cast<std::int64_t>(item.y) - static_cast<std::int64_t>(origin.position.y);
        if (dx < -1 || dx > 1 || dy < -1 || dy > 1)
            return std::nullopt;
        const auto key = static_cast<std::size_t>((dy + 1) * 3 + dx + 1);
        const auto *cell = remaining[key];
        if (!cell)
            return std::nullopt;
        if (cell->empty) {
            profile.work_units(visited);
            return false;
        }
        if (matches_selector(cell->selector, item, evaluation.config)) {
            remaining[key] = nullptr;
            --count;
            if (count == 0) {
                profile.work_units(visited);
                return true;
            }
        }
        return std::nullopt;
    };
    const auto board = context.facts.board_ordinals(origin.space, evaluation.config);
    if (board) {
        for (const auto ordinal : *board)
            if (const auto result = inspect(ordinal))
                return *result;
    } else {
        for (std::size_t ordinal = 0; ordinal < context.facts.item_count(); ++ordinal)
            if (const auto result = inspect(ordinal))
                return *result;
    }
    profile.work_units(visited);
    return std::ranges::all_of(remaining, [](const auto *cell) { return !cell || cell->empty; });
}

bool matches_phase(const AtmospherePhaseRule &rule, const Evaluation &evaluation) {
    const auto &context = evaluation.context;
    const auto *named = rule.named_space_uid.present()
                            ? context.context_state.find_space(0, rule.named_space_uid)
                            : nullptr;
    const auto instance =
        rule.named_space_uid.present() ? (named ? named->id : 0) : admitted_origin(context).space;
    const auto uid = context.context_state.space_definition(instance);
    if (!uid.present())
        return false;
    const auto *override = context.context_state.atmosphere(instance);
    const auto *space = evaluation.config.space(uid);
    const auto effective_uid =
        override ? override->atmosphere_uid : (space ? space->atmosphere_uid : Symbol{});
    if (effective_uid != rule.atmosphere_uid)
        return false;
    if (!rule.phase_uid.present())
        return true;
    const auto *atmosphere = evaluation.config.atmosphere(effective_uid);
    if (!atmosphere || atmosphere->phases.empty())
        return false;
    const auto *phase = &atmosphere->phases.back();
    for (auto cursor = atmosphere->phases.rbegin(); cursor != atmosphere->phases.rend(); ++cursor) {
        if (cursor->time.units() <= context.facts.time.units()) {
            phase = &*cursor;
            break;
        }
    }
    return phase->uid == rule.phase_uid;
}

bool evaluate_rule(const ConditionRule &rule, const ConditionProgram &program,
                   const Evaluation &evaluation) {
    return std::visit(
        [&](const auto &value) -> bool {
            using Rule = std::decay_t<decltype(value)>;
            if constexpr (std::is_same_v<Rule, HasCounterRule>) {
                return evaluation.subject_state->counter(*evaluation.subject, value.uid) != nullptr;
            } else if constexpr (std::is_same_v<Rule, CounterRule>) {
                const auto *counter =
                    evaluation.subject_state->counter(*evaluation.subject, value.uid);
                if (!counter)
                    throw std::logic_error("Numeric Counter preflight lost its captured input");
                const auto number = counter->value.hundredths();
                return (!value.min || (value.min_inclusive ? number >= value.min->hundredths()
                                                           : number > value.min->hundredths())) &&
                       (!value.max || (value.max_inclusive ? number <= value.max->hundredths()
                                                           : number < value.max->hundredths()));
            } else if constexpr (std::is_same_v<Rule, TimeRule>) {
                const auto time = evaluation.context.facts.time.units();
                const auto min = value.min.units();
                const auto max = value.max.units();
                return min <= max ? time >= min && time <= max : time >= min || time <= max;
            } else if constexpr (std::is_same_v<Rule, RangeRule>) {
                return matches_range(value, evaluation);
            } else if constexpr (std::is_same_v<Rule, PatternRule>) {
                return matches_pattern(value, program, evaluation);
            } else if constexpr (std::is_same_v<Rule, InSpaceRule>) {
                const auto &context = evaluation.context;
                return context.context_state.space_definition(admitted_origin(context).space) ==
                       value.uid;
            } else if constexpr (std::is_same_v<Rule, AtmospherePhaseRule>) {
                return matches_phase(value, evaluation);
            } else {
                static_assert(std::is_same_v<Rule, void>, "Unhandled Condition Rule");
            }
        },
        rule);
}

ConditionResult result(bool active, Symbol condition_uid, const ConditionStep &witness,
                       bool explain) {
    return {active, condition_uid, witness.provenance,
            !active && explain ? witness.has_hint : false};
}

} // namespace

ConditionEvaluator::ConditionEvaluator(const GameConfig &config,
                                       std::shared_ptr<RuntimeMemory> memory,
                                       EngineProfile *profile)
    : config_(config), memory_(require_memory(std::move(memory))), frames_(memory_.get()),
      profile_(profile) {
    frames_.reserve(config.max_condition_depth());
}

std::expected<ConditionResult, ConditionError>
ConditionEvaluator::evaluate(Symbol condition_uid, const ConditionContext &context, bool explain,
                             std::uint64_t tick) {
    ProfileScope profile{profile_, ProfileOperation::condition, tick, condition_uid.value};
    if (context.subject && context.subject->id != context.subject_item_id)
        return std::unexpected{failure(ConditionFailure::invalid_subject, condition_uid, context)};
    const auto *definition = config_.item(context.definitions_uid);
    if (!definition) {
        auto error = failure(ConditionFailure::item_not_found, condition_uid, context);
        error.item_uid = context.definitions_uid;
        return std::unexpected{error};
    }
    const auto *program = definition->condition(condition_uid);
    if (!program)
        return std::unexpected{
            failure(ConditionFailure::missing_condition, condition_uid, context)};
    Evaluation evaluation{config_,         context,  &context.subject_state,
                          context.subject, profile_, tick};
    for (const auto &check : program->admission) {
        if (check.kind == ConditionAdmissionKind::error)
            return std::unexpected{
                error_context(program->errors[check.payload], condition_uid, context)};
        const auto provenance = program->steps[check.step].provenance;
        if (check.kind == ConditionAdmissionKind::origin) {
            if (!context.origin)
                return std::unexpected{
                    failure(ConditionFailure::missing_origin, condition_uid, context, provenance)};
            const auto uid = context.context_state.space_definition(context.origin->space);
            const auto *space = config_.space(uid);
            if (!space) {
                auto error = failure(ConditionFailure::space_not_found, condition_uid, context);
                error.space = context.origin->space;
                error.space_uid = uid;
                return std::unexpected{error};
            }
            if (!space->geometry().is_cell(context.origin->position))
                return std::unexpected{
                    failure(ConditionFailure::invalid_origin, condition_uid, context, provenance)};
            continue;
        }
        if (!evaluation.subject && (context.subject_item_id != 0)) {
            auto handle = context.facts.find_item(context.subject_item_id);
            evaluation.subject_state = &context.facts;
            if (!handle) {
                handle = context.context_state.find_item(context.subject_item_id);
                evaluation.subject_state = &context.context_state;
            }
            if (handle)
                evaluation.subject = &evaluation.subject_state->item(*handle);
        }
        const Symbol counter_uid{check.payload};
        if (!evaluation.subject) {
            auto error =
                failure(ConditionFailure::missing_subject, condition_uid, context, provenance);
            error.counter_uid = counter_uid;
            return std::unexpected{error};
        }
        if (!config_.has_counter(counter_uid)) {
            auto error =
                failure(ConditionFailure::missing_counter, condition_uid, context, provenance);
            error.counter_uid = counter_uid;
            return std::unexpected{error};
        }
    }
    const ConditionStep *missing = nullptr;
    for (const auto &step : program->steps) {
        if (step.kind != ConditionStepKind::rule)
            continue;
        const auto *counter = std::get_if<CounterRule>(&program->rules[step.index]);
        if (!counter || evaluation.subject_state->counter(*evaluation.subject, counter->uid))
            continue;
        if (!missing)
            missing = &step;
        if (!explain || step.has_hint) {
            missing = &step;
            break;
        }
    }
    if (missing)
        return result(false, condition_uid, *missing, explain);
    frames_.clear();
    std::uint32_t cursor = 0;
    std::uint64_t executed = 0;
    while (cursor < program->steps.size()) {
        const auto &step = program->steps[cursor++];
        if (step.kind != ConditionStepKind::rule) {
            frames_.push_back({step.kind, step.index, step.last_hint});
            continue;
        }
        ++executed;
        bool active =
            evaluate_rule(program->rules[step.index], *program, evaluation) != step.inverted;
        auto witness = cursor - 1;
        while (!frames_.empty()) {
            auto &frame = frames_.back();
            if (frame.first == ConditionStep::absent)
                frame.first = witness;
            if (!active &&
                (frame.failure == ConditionStep::absent ||
                 (!program->steps[frame.failure].has_hint && program->steps[witness].has_hint)))
                frame.failure = witness;
            const bool decided =
                frame.kind == ConditionStepKind::all
                    ? frame.failure != ConditionStep::absent &&
                          (!explain || program->steps[frame.failure].has_hint ||
                           frame.last_hint == ConditionStep::absent || cursor > frame.last_hint)
                    : active;
            if (!decided && cursor < frame.end)
                break;
            if (decided)
                cursor = frame.end;
            if (frame.kind == ConditionStepKind::all) {
                active = frame.failure == ConditionStep::absent;
                witness = active ? frame.first : frame.failure;
            } else if (!active) {
                witness = frame.failure == ConditionStep::absent ? frame.first : frame.failure;
            }
            frames_.pop_back();
        }
        if (frames_.empty()) {
            profile.work_units(executed);
            return result(active, condition_uid, program->steps[witness], explain);
        }
    }
    profile.work_units(executed);
    return std::unexpected{failure(ConditionFailure::empty_condition, condition_uid, context)};
}

} // namespace serakki
