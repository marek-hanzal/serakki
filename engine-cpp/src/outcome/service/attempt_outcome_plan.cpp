#include "outcome/service/attempt_outcome_plan.hpp"

#include "condition/service/evaluate_runtime_condition.hpp"
#include "counter/service/apply_change.hpp"
#include "engine_profile/service/engine_profile.hpp"
#include "game_config/schema/game_config.hpp"
#include "game_runtime/error/engine_error.hpp"
#include "outcome/service/apply_outcome_plan.hpp"
#include "outcome/service/prepare_table.hpp"

namespace serakki {
void attempt_outcome_plan(RuntimeDraft &draft, ItemHandle handle, const OutcomeProgram &program,
                          Symbol available, const GameConfig &config, RuntimeIdAllocator &identity,
                          ConditionEvaluator &conditions, MaterialAllocationScratch &materials,
                          MovePathScratch &moves, SeededRandom &random, EngineProfile *profile,
                          std::uint64_t tick) {
    const auto owner = draft.state.item(handle);
    if (!owner.is_available())
        return;
    if (available.present()) {
        const ConditionContext context{draft.state, owner.item_uid, draft.state,     &owner,
                                       owner.id,    draft.state,    owner.location()};
        if (!evaluate_runtime_condition(conditions, available, context, config).active)
            return;
    }
    if (program.counter_sequence) {
        // A later bad operand must not consume an earlier Counter's revision.
        {
            ProfileScope scope(profile, ProfileOperation::outcome, tick);
            for (const auto &leaf : program.outcomes)
                static_cast<void>(
                    prepare_counter_outcome(owner, std::get<CounterOutcome>(leaf.value), config));
            scope.work_units(program.outcomes.size());
        }
        ProfileScope scope(profile, ProfileOperation::outcome, tick);
        if (!draft.state.space_definition(owner.space).present())
            return;
        const auto live = draft.state.find_item(owner.id, owner.item_uid);
        if (!live) {
            scope.work_units(program.outcomes.size());
            return;
        }
        // Counter writes keep id/uid, hold, Space and slot stable. A refusal can
        // only precede the first write; later exceptions reject the outer command.
        std::uint64_t applied = 0;
        for (const auto &leaf : program.outcomes) {
            // This immutable program's operands were all admitted above.
            const auto &counter = std::get<CounterOutcome>(leaf.value);
            ++applied;
            const auto result = apply_counter_change(draft, *live, *counter.counter_uid,
                                                     *counter.delta, config, identity);
            if (!result) {
                scope.work_units(applied);
                return;
            }
        }
        scope.work_units(applied);
        return;
    }
    // Prime the producer before copies: body-only queries in sibling attempts
    // share immutable membership instead of rebuilding one private snapshot each.
    if (program.prime_board_facts)
        static_cast<void>(draft.state.prepare_board_population(config));
    const auto facts = draft.state;
    auto candidate = draft.fork();
    try {
        auto applied = apply_outcome_plan(candidate, facts, owner, program, config, identity,
                                          conditions, materials, moves, random, profile, tick);
        if (!applied)
            return;
    } catch (const EngineError &error) {
        if (error.block())
            return;
        throw;
    }
    draft.adopt(std::move(candidate));
}
} // namespace serakki
