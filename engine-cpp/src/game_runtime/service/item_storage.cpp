#include "game_runtime/service/item_storage.hpp"

namespace serakki {
ItemHandle append_item(RuntimeDraft &draft, RuntimeItem item) {
    const auto handle = draft.state.append_item(std::move(item));
    draft.touch();
    return handle;
}

void write_item(RuntimeDraft &draft, ItemHandle handle, RuntimeItem item) {
    draft.state.write_item(handle, std::move(item));
    draft.touch();
}

void write_item_aliases(RuntimeDraft &draft, RuntimeItem item) {
    const auto first = draft.state.find_item(item.id);
    if (!first)
        return;
    bool aliases = false;
    for (std::size_t ordinal = 0; ordinal < draft.state.item_count(); ++ordinal) {
        const auto handle = draft.state.item_handle(ordinal);
        if (handle != *first && draft.state.item(handle).id == item.id) {
            aliases = true;
            break;
        }
    }
    if (!aliases) {
        const auto old = draft.state.item(*first);
        item.generation = first->generation;
        write_item(draft, *first, item);
        if (old.counters != item.counters)
            draft.state.counters.release(old.counters);
        if (old.inventories != item.inventories)
            draft.state.inventories.release(old.inventories);
        if (old.schedule != item.schedule)
            draft.state.schedules.release(old.schedule);
        return;
    }
    std::pmr::vector<CounterReceipt> counters(draft.memory().get());
    std::pmr::vector<InventoryBinding> inventories(draft.memory().get());
    std::pmr::vector<ScheduleReceipt> schedules(draft.memory().get());
    for (std::size_t offset = 0; offset < item.counters.count; ++offset)
        counters.push_back(
            draft.state.counters.at(static_cast<std::size_t>(item.counters.begin) + offset));
    for (std::size_t offset = 0; offset < item.inventories.count; ++offset)
        inventories.push_back(
            draft.state.inventories.at(static_cast<std::size_t>(item.inventories.begin) + offset));
    for (std::size_t offset = 0; offset < item.schedule.count; ++offset)
        schedules.push_back(
            draft.state.schedules.at(static_cast<std::size_t>(item.schedule.begin) + offset));
    for (std::size_t ordinal = 0; ordinal < draft.state.item_count(); ++ordinal) {
        const auto handle = draft.state.item_handle(ordinal);
        const auto old = draft.state.item(handle);
        if (old.id != item.id)
            continue;
        auto replacement = item;
        replacement.generation = handle.generation;
        replacement.counters = draft.state.counters.allocate(counters);
        replacement.inventories = draft.state.inventories.allocate(inventories);
        replacement.schedule = draft.state.schedules.allocate(schedules);
        write_item(draft, handle, replacement);
        if (old.counters != replacement.counters)
            draft.state.counters.release(old.counters);
        if (old.inventories != replacement.inventories)
            draft.state.inventories.release(old.inventories);
        if (old.schedule != replacement.schedule)
            draft.state.schedules.release(old.schedule);
    }
}

void retire_item(RuntimeDraft &draft, std::size_t ordinal) {
    draft.state.retire_item(ordinal);
    draft.touch();
}
} // namespace serakki
