#include "item_schedule/service/advance_schedules.hpp"
#include "engine_profile/service/engine_profile.hpp"
#include "game_config/service/read_prepared.hpp"
#include "game_runtime/service/item_storage.hpp"
#include "outcome/service/attempt_outcome_plan.hpp"
#include <algorithm>

namespace serakki {
void advance_schedules(RuntimeDraft &draft, const RuntimeState &step_start,
                       const GameConfig &config, RuntimeIdAllocator &identity,
                       ConditionEvaluator &conditions, MaterialAllocationScratch &materials,
                       MovePathScratch &moves, SeededRandom &random, EngineProfile *profile,
                       std::uint64_t tick) {
    ProfileScope scope(profile, ProfileOperation::item_intervals, tick);
    std::pmr::vector<std::uint32_t> owners(draft.memory().get());
    bool strictly_ordered = true;
    RuntimeId previous_id = 0;
    for (std::size_t ordinal = 0; ordinal < step_start.item_count(); ++ordinal) {
        const auto &item = step_start.item(ordinal);
        if (item.has_schedule()) {
            strictly_ordered = strictly_ordered && previous_id < item.id;
            previous_id = item.id;
            owners.push_back(static_cast<std::uint32_t>(ordinal));
        }
    }
    // Equal raw IDs retain the original sort's permutation as well as its comparator.
    if (!strictly_ordered)
        std::ranges::sort(
            owners, [&](auto a, auto b) { return step_start.item(a).id < step_start.item(b).id; });
    std::pmr::vector<ScheduleReceipt> advanced(draft.memory().get());
    std::pmr::vector<std::size_t> due(draft.memory().get());
    std::uint64_t pulses = 0;
    for (const auto ordinal : owners) {
        const auto &snapshot = step_start.item(ordinal);
        const auto handle = draft.state.find_item(snapshot.id);
        if (!handle)
            continue;
        const auto item = draft.state.item(*handle);
        if (!item.has_schedule() || !item.schedule.count || !snapshot.schedule.count ||
            draft.state.schedules.at(item.schedule.begin).reference !=
                step_start.schedules.at(snapshot.schedule.begin).reference)
            continue;
        const auto *definition = config.item(item.item_uid);
        if (!definition)
            throw EngineError::missing_item(item.id, "Interval definition is missing.",
                                            item.item_uid);
        const auto &timers = read_prepared(definition->intervals, config);
        if (timers.empty())
            continue;
        if (item.schedule.count != timers.size())
            throw EngineError(ErrorCode::invalid_runtime, "Interval phase membership is invalid.");
        for (const auto &timer : timers) {
            static_cast<void>(read_prepared(timer.uid, config));
            static_cast<void>(read_prepared(timer.interval_ms, config));
            static_cast<void>(read_prepared(timer.outcome.available, config));
        }
        advanced.clear();
        due.clear();
        for (std::size_t offset = 0; offset < item.schedule.count; ++offset)
            advanced.push_back(draft.state.schedules.at(item.schedule.begin + offset));
        const auto reference = draft.memory()->issue_value_identity();
        for (std::size_t index = 0; index < timers.size(); ++index) {
            const auto uid = *timers[index].uid;
            const auto period = *timers[index].interval_ms;
            const auto found = std::ranges::find(advanced, uid, &ScheduleReceipt::uid);
            if (period < 100 || found == advanced.end() || !found->remaining_ms ||
                found->remaining_ms > period)
                throw EngineError(ErrorCode::invalid_runtime, "Interval phase is invalid.");
            if (found->remaining_ms <= 100) {
                due.push_back(index);
                found->remaining_ms = period - (100 - found->remaining_ms);
            } else
                found->remaining_ms -= 100;
            found->reference = reference;
        }
        for (std::size_t offset = 0; offset < advanced.size(); ++offset)
            draft.state.schedules.set(item.schedule.begin + offset, advanced[offset]);
        draft.touch();
        if (!item.is_available())
            continue;
        for (const auto index : due) {
            const auto live = draft.state.find_item(snapshot.id);
            if (!live)
                break;
            const auto current = draft.state.item(*live);
            if (!current.has_schedule() || !current.schedule.count ||
                draft.state.schedules.at(current.schedule.begin).reference != reference)
                break;
            const auto &timer = timers[index];
            attempt_outcome_plan(draft, *live, timer.outcome, *timer.outcome.available, config,
                                 identity, conditions, materials, moves, random, profile, tick);
            ++pulses;
        }
    }
    scope.work_units(pulses);
}
} // namespace serakki
