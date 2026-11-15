#include "game_runtime/service/create_runtime_item.hpp"

#include "game_config/service/read_prepared.hpp"
#include "runtime_id/service/runtime_id_allocator.hpp"

#include <algorithm>
#include <limits>

namespace serakki {
RuntimeItem create_runtime_item(RuntimeDraft &draft, Symbol item_uid, BoardLocation location,
                                const GameConfig &config, RuntimeIdAllocator &identity) {
    RuntimeItem item;
    item.id = identity.issue();
    const auto *definition = config.item(item_uid);
    if (definition == nullptr) {
        throw EngineError::domain(DomainTag::item_not_found, {{"itemUid", (item_uid).value}},
                                  "Item definition is missing.");
    }
    item.revision = identity.issue();
    item.item_uid = item_uid;
    if (location.position.x > std::numeric_limits<std::uint8_t>::max() ||
        location.position.y > std::numeric_limits<std::uint8_t>::max()) {
        throw EngineError(ErrorCode::invalid_runtime,
                          "Fresh Item position exceeds admitted Board storage.");
    }
    item.space = location.space;
    item.x = static_cast<std::uint8_t>(location.position.x);
    item.y = static_cast<std::uint8_t>(location.position.y);
    std::pmr::vector<CounterReceipt> counters(draft.memory().get());
    for (const auto &counter : definition->counters) {
        const auto found = std::ranges::find(counters, counter.uid, &CounterReceipt::uid);
        if (found == counters.end()) {
            const auto position =
                std::ranges::lower_bound(counters, counter.uid, {}, &CounterReceipt::uid);
            counters.insert(position, CounterReceipt{counter.uid, counter.state});
        } else
            found->state = counter.state;
    }
    if (!counters.empty()) {
        item.counters = draft.state.counters.allocate(counters);
        item.flags |= RuntimeItem::counters_present;
    }
    std::pmr::vector<ScheduleReceipt> schedules(draft.memory().get());
    for (const auto &timer : read_prepared(definition->intervals, config)) {
        const auto uid = read_prepared(timer.uid, config);
        const auto period = read_prepared(timer.interval_ms, config);
        const auto found = std::ranges::find(schedules, uid, &ScheduleReceipt::uid);
        if (found == schedules.end())
            schedules.push_back({uid, period, 0});
        else
            *found = {uid, period, 0};
    }
    std::ranges::sort(
        schedules, [&](const auto &first, const auto &second) { return first.uid < second.uid; });
    if (!schedules.empty()) {
        const auto reference = draft.memory()->issue_value_identity();
        for (auto &receipt : schedules)
            receipt.reference = reference;
        item.schedule = draft.state.schedules.allocate(schedules);
        item.flags |= RuntimeItem::schedule_present;
    }
    return item;
}
} // namespace serakki
