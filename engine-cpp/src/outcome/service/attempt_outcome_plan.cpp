#include "outcome/service/attempt_outcome_plan.hpp"

#include "condition/service/evaluate_runtime_condition.hpp"
#include "game_config/schema/game_config.hpp"
#include "game_runtime/error/engine_error.hpp"
#include "outcome/service/apply_outcome_plan.hpp"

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
