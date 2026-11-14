#include "game_tick/service/advance_runtime.hpp"

#include "atmosphere/service/runtime.hpp"
#include "condition/service/evaluate_runtime_condition.hpp"
#include "engine_profile/service/engine_profile.hpp"
#include "game_config/schema/game_config.hpp"
#include "item_schedule/service/advance_schedules.hpp"
#include "production_job/service/complete_job.hpp"

#include <algorithm>
#include <string_view>
#include <unordered_set>

namespace serakki {
void replay_steps(RuntimeDraft &draft, std::uint64_t steps, const GameConfig &config,
                  RuntimeIdentity &identity, ConditionEvaluator &conditions,
                  MaterialAllocationScratch &materials, MovePathScratch &moves,
                  EngineProfile *profile, std::uint64_t *tick_counter) {
    std::pmr::vector<RuntimeJob> jobs(draft.memory().get());
    std::pmr::unordered_set<std::string_view> runnable(draft.memory().get());
    for (std::uint64_t step = 0; step < steps; ++step) {
        const auto tick = tick_counter ? ++*tick_counter : step;
        ProfileScope tick_scope(profile, ProfileOperation::tick, tick);
        const auto step_start = draft.state;
        const auto previous_space = draft.state.current_space;
        draft.state.time = draft.state.time.advance_step();
        draft.touch();
        jobs.clear();
        runnable.clear();
        for (std::size_t index = 0; index < draft.state.jobs.size(); ++index)
            jobs.push_back(draft.state.jobs.at(index));
        std::stable_sort(jobs.begin(), jobs.end(), [](const auto &first, const auto &second) {
            return first.id < second.id;
        });
        {
            ProfileScope scope(profile, ProfileOperation::runnable_jobs, tick);
            for (const auto &job : jobs) {
                const auto handle = draft.state.find_item(job.owner_item_id);
                if (!handle)
                    throw std::logic_error("A canonical paid Job lost its frozen owner");
                const auto &owner = draft.state.item(*handle);
                const auto *definition = config.item(owner.item_uid);
                const auto *line = definition != nullptr && definition->production
                                       ? definition->production->line(job.production_uid)
                                       : nullptr;
                if (!line)
                    throw std::logic_error("A canonical paid Job lost its frozen recipe");
                const ConditionContext context{draft.state, owner.item_uid, draft.state,     &owner,
                                               owner.id,    draft.state,    owner.location()};
                if (!line->run_while.present() ||
                    evaluate_runtime_condition(conditions, line->run_while, context, config).active)
                    runnable.insert(job.id.text());
                else
                    runnable.erase(job.id.text());
            }
            scope.work_units(jobs.size());
        }
        {
            ProfileScope scope(profile, ProfileOperation::job_credit, tick);
            std::uint64_t credited = 0;
            for (std::size_t index = 0; index < draft.state.jobs.size(); ++index) {
                auto job = draft.state.jobs.at(index);
                if (!runnable.contains(job.id.text()) || job.remaining_ms == 0)
                    continue;
                job.remaining_ms = job.remaining_ms <= 100 ? 0 : job.remaining_ms - 100;
                draft.state.jobs.set(index, std::move(job));
                draft.touch();
                ++credited;
            }
            scope.work_units(credited);
        }
        for (const auto &job : jobs) {
            if (!runnable.contains(job.id.text()) || job.remaining_ms > 100)
                continue;
            std::optional<RuntimeJob> live;
            for (std::size_t index = 0; index < draft.state.jobs.size(); ++index) {
                if (draft.state.jobs.at(index).id == job.id) {
                    live = draft.state.jobs.at(index);
                    break;
                }
            }
            if (!live || live->remaining_ms != 0)
                continue;
            [[maybe_unused]] const auto completion =
                complete_job(draft, std::move(*live), config, identity, conditions, materials,
                             moves, profile, tick);
        }
        advance_schedules(draft, step_start, config, identity, conditions, materials, moves,
                          profile, tick);
        {
            ProfileScope scope(profile, ProfileOperation::atmosphere, tick);
            advance_atmospheres(draft, step_start);
        }
        if (draft.state.current_space != previous_space &&
            draft.state.space_definition(previous_space).present()) {
            draft.state.previous_space = previous_space;
            draft.touch();
        }
        tick_scope.work_units(1);
    }
}
} // namespace serakki
