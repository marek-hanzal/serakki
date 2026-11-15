#include "outcome/service/apply_outcome_plan.hpp"

#include "outcome/service/prepare_table.hpp"

namespace serakki {
OutcomeStatus apply_outcome_plan(RuntimeDraft &draft, const RuntimeState &facts,
                                 const RuntimeItem &owner, const OutcomeProgram &program,
                                 const GameConfig &config, RuntimeIdAllocator &identity,
                                 ConditionEvaluator &conditions,
                                 MaterialAllocationScratch &materials, MovePathScratch &moves,
                                 SeededRandom &random, EngineProfile *profile, std::uint64_t tick) {
    const TableContext context{owner.item_uid,   facts, owner, owner.location(),
                               owner.location(), facts, {}};
    const auto table = prepare_table(facts, context, program, config, conditions, random,
                                     draft.memory(), profile, tick);
    return execute_table(draft, table, config, identity, conditions, materials, moves, random,
                         profile, tick);
}
} // namespace serakki
