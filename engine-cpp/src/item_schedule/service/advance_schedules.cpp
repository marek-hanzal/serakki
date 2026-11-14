#include "item_schedule/service/advance_schedules.hpp"

#include "engine_profile/service/engine_profile.hpp"
#include "game_config/service/read_prepared.hpp"
#include "game_random/service/seed_encoding.hpp"
#include "game_runtime/service/item_storage.hpp"
#include "outcome/service/attempt_outcome_plan.hpp"

#include <algorithm>
#include <string_view>
#include <unordered_map>
#include <unordered_set>

namespace serakki {
namespace {
class OwnerSlots {
  public:
    OwnerSlots(const RuntimeState &step_start, const std::pmr::vector<std::uint32_t> &owners,
               const RuntimeState &live, std::pmr::memory_resource *memory)
        : by_id_(memory) {
        for (const auto ordinal : owners)
            by_id_.try_emplace(step_start.item(ordinal).id.text(), std::nullopt);
        std::pmr::unordered_set<std::string_view> seen(memory);
        for (std::size_t ordinal = 0; ordinal < live.item_count(); ++ordinal) {
            if (!seen.insert(live.item(ordinal).id.text()).second)
                first_mode_ = false;
        }
        refresh(live);
    }
    std::optional<ItemHandle> read(const RuntimeState &state, const IdentityText &id) {
        auto &hint = by_id_.at(id.text());
        if (!hint)
            return std::nullopt;
        // Reference hints address canonical ordinals. A still-valid physical
        // handle could bypass a newborn alias now occupying this exact ordinal.
        if (*hint < state.item_count() && state.item(*hint).id == id) {
            return state.item_order.at(*hint);
        }
        if (first_mode_) {
            hint.reset();
            for (std::size_t ordinal = 0; ordinal < state.item_count(); ++ordinal) {
                if (state.item(ordinal).id == id) {
                    hint = ordinal;
                    break;
                }
            }
        } else
            refresh(state);
        const auto chosen = by_id_.at(id.text());
        return chosen ? std::optional{state.item_order.at(*chosen)} : std::nullopt;
    }

  private:
    void refresh(const RuntimeState &state) {
        for (auto &[id, hint] : by_id_) {
            static_cast<void>(id);
            hint.reset();
        }
        for (std::size_t ordinal = 0; ordinal < state.item_count(); ++ordinal) {
            const auto found = by_id_.find(state.item(ordinal).id.text());
            if (found != by_id_.end() && (!first_mode_ || !found->second))
                found->second = ordinal;
        }
    }
    std::pmr::unordered_map<std::string_view, std::optional<std::size_t>> by_id_;
    bool first_mode_ = true;
};
} // namespace

void advance_schedules(RuntimeDraft &draft, const RuntimeState &step_start,
                       const GameConfig &config, RuntimeIdentity &identity,
                       ConditionEvaluator &conditions, MaterialAllocationScratch &materials,
                       MovePathScratch &moves, EngineProfile *profile, std::uint64_t tick) {
    ProfileScope scope(profile, ProfileOperation::item_intervals, tick);
    std::pmr::vector<std::uint32_t> owners(draft.memory().get());
    for (std::size_t ordinal = 0; ordinal < step_start.item_count(); ++ordinal) {
        if (step_start.item(ordinal).has_schedule())
            owners.push_back(static_cast<std::uint32_t>(ordinal));
    }
    std::sort(owners.begin(), owners.end(), [&](auto first, auto second) {
        const auto order = step_start.item(first).id <=> step_start.item(second).id;
        return order != 0 ? order < 0 : first < second;
    });
    if (owners.empty())
        return;
    OwnerSlots slots(step_start, owners, draft.state, draft.memory().get());
    std::pmr::vector<ScheduleReceipt> advanced(draft.memory().get());
    struct Due {
        std::size_t timer;
        std::uint64_t ordinal;
    };
    std::pmr::vector<Due> due(draft.memory().get());
    std::pmr::string seed(draft.memory().get()), pulse(draft.memory().get());
    constexpr std::uint64_t max_safe_integer = 9'007'199'254'740'991;
    std::uint64_t pulses = 0;
    for (const auto ordinal : owners) {
        const auto &snapshot = step_start.item(ordinal);
        const auto handle = slots.read(draft.state, snapshot.id);
        if (!handle)
            continue;
        const auto item = draft.state.item(*handle);
        if (!item.has_schedule() || item.schedule.count == 0 || snapshot.schedule.count == 0 ||
            draft.state.schedules.at(item.schedule.begin).reference !=
                step_start.schedules.at(snapshot.schedule.begin).reference)
            continue;
        const auto *definition = config.item(item.item_uid);
        if (!definition)
            throw EngineError::missing_item(item.id, "Interval owner definition is missing.",
                                            config.symbols().text(item.item_uid));
        const auto &timers = read_prepared(definition->intervals, config);
        if (timers.empty())
            continue;
        if (item.schedule.count != timers.size())
            throw EngineError(ErrorCode::invalid_runtime,
                              "Interval state must address every authored UID.");
        // Admit all authored headers before changing this owner's phases.
        for (const auto &timer : timers) {
            static_cast<void>(read_prepared(timer.uid, config));
            static_cast<void>(read_prepared(timer.interval_ms, config));
            static_cast<void>(read_prepared(timer.outcome.available, config));
        }
        advanced.clear();
        due.clear();
        for (std::size_t offset = 0; offset < item.schedule.count; ++offset)
            advanced.push_back(
                draft.state.schedules.at(static_cast<std::size_t>(item.schedule.begin) + offset));
        const auto reference = draft.memory()->issue_value_identity();
        for (std::size_t index = 0; index < timers.size(); ++index) {
            const auto uid = *timers[index].uid;
            const auto period = *timers[index].interval_ms;
            const auto found = std::ranges::find(advanced, uid, &ScheduleReceipt::uid);
            if (found == advanced.end() || found->remaining_ms == 0 ||
                found->remaining_ms > period) {
                throw EngineError(ErrorCode::invalid_runtime,
                                  "Interval saved phase or ordinal is invalid.");
            }
            if (found->remaining_ms <= 100) {
                due.push_back({index, found->pulse_sequence});
                found->pulse_sequence = std::min(found->pulse_sequence, max_safe_integer) + 1;
                found->remaining_ms = period - (100 - found->remaining_ms);
            } else
                found->remaining_ms -= 100;
            found->reference = reference;
        }
        for (std::size_t offset = 0; offset < advanced.size(); ++offset)
            draft.state.schedules.set(static_cast<std::size_t>(item.schedule.begin) + offset,
                                      advanced[offset]);
        draft.touch();
        if (!item.is_available())
            continue;
        for (const auto &attempt : due) {
            const auto live = slots.read(draft.state, snapshot.id);
            if (!live)
                break;
            const auto current = draft.state.item(*live);
            if (!current.has_schedule() || current.schedule.count == 0 ||
                draft.state.schedules.at(current.schedule.begin).reference != reference)
                break;
            const auto &timer = timers[attempt.timer];
            encode_interval_seed(seed, pulse, item.id.text(), config.symbols().text(item.item_uid),
                                 config.symbols().text(*timer.uid), attempt.ordinal);
            attempt_outcome_plan(draft, *live, timer.outcome, *timer.outcome.available, seed,
                                 config, identity, conditions, materials, moves, profile, tick);
            ++pulses;
        }
    }
    scope.work_units(pulses);
}
} // namespace serakki
