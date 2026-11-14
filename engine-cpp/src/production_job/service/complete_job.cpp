#include "production_job/service/complete_job.hpp"

#include "engine_profile/service/engine_profile.hpp"
#include "game_config/schema/game_config.hpp"
#include "game_random/service/seed_encoding.hpp"
#include "game_runtime/error/engine_error.hpp"
#include "outcome/service/prepare_table.hpp"

namespace serakki {
OutcomeStatus complete_job(RuntimeDraft &draft, RuntimeJob job, const GameConfig &config,
                           RuntimeIdentity &identity, ConditionEvaluator &conditions,
                           MaterialAllocationScratch &materials, MovePathScratch &moves,
                           EngineProfile *profile, std::uint64_t tick) {
    ProfileScope scope(profile, ProfileOperation::job_completion, tick, job.production_uid.index);
    if (job.remaining_ms != 0)
        throw EngineError::domain(DomainTag::job_not_ready,
                                  {{"jobId", job.id.text()}, {"remainingMs", job.remaining_ms}},
                                  "Job still has work.");
    const auto owner_handle = draft.state.find_item(job.owner_item_id);
    if (!owner_handle)
        throw std::logic_error("A canonical paid Job lost its exact owner");
    const auto owner = draft.state.item(*owner_handle);
    if (auto available = check_available(owner); !available)
        return available;
    const auto *definition = config.item(owner.item_uid);
    const auto *line = definition != nullptr && definition->production
                           ? definition->production->line(job.production_uid)
                           : nullptr;
    if (!line)
        throw std::logic_error("A canonical paid Job lost its authored recipe");
    auto candidate = draft.fork();
    for (std::size_t index = 0; index < candidate.state.jobs.size();) {
        if (candidate.state.jobs.at(index).id == job.id) {
            candidate.state.jobs.erase_at(index);
            candidate.touch();
        } else
            ++index;
    }
    std::pmr::string seed(draft.memory().get());
    encode_job_seed(seed, job.id.text(), job.owner_item_id.text(),
                    config.symbols().text(job.production_uid));
    SeededRandom random(seed, draft.memory());
    const TableContext context{owner.item_uid,   draft.state, owner, owner.location(),
                               owner.location(), draft.state, {}};
    try {
        const auto table = prepare_table(draft.state, context, line->outcome, config, conditions,
                                         random, draft.memory(), profile, tick);
        auto applied = execute_table(candidate, table, config, identity, conditions, materials,
                                     moves, random, profile, tick);
        if (!applied)
            return applied;
    } catch (const EngineError &error) {
        if (error.block())
            return std::unexpected{*error.block()};
        throw;
    }
    candidate.facts.insert(
        candidate.facts.begin(),
        EngineFact{GameEvent{
            JobCompleted{{owner.space, job.id, owner.id, owner.item_uid, job.production_uid}}}});
    draft.adopt(std::move(candidate));
    scope.work_units(1);
    return {};
}
} // namespace serakki
