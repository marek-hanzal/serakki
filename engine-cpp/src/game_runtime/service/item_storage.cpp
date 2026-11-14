#include "game_runtime/service/item_storage.hpp"

#include <limits>

namespace serakki {
ItemHandle append_item(RuntimeDraft &draft, RuntimeItem item) {
    auto &state = draft.state;
    ItemHandle handle;
    if (state.free_item_slots.size() != 0) {
        handle.slot = state.free_item_slots.at(state.free_item_slots.size() - 1);
        handle.generation = state.item_slots.at(handle.slot).generation;
        state.free_item_slots.pop_back();
        item.generation = handle.generation;
        state.item_slots.set(handle.slot, std::move(item));
    } else {
        if (state.item_slots.size() == std::numeric_limits<std::uint32_t>::max()) {
            throw std::length_error("Runtime Item slot capacity exhausted");
        }
        handle.slot = static_cast<std::uint32_t>(state.item_slots.size());
        item.generation = handle.generation;
        state.item_slots.push_back(std::move(item));
    }
    state.item_order.push_back(handle);
    draft.touch();
    return handle;
}

void write_item(RuntimeDraft &draft, ItemHandle handle, RuntimeItem item) {
    static_cast<void>(draft.state.item(handle));
    if (item.generation != handle.generation) {
        throw std::logic_error("Item value writes cannot change physical generation");
    }
    draft.state.item_slots.set(handle.slot, std::move(item));
    draft.touch();
}

void write_item_aliases(RuntimeDraft &draft, RuntimeItem item) {
    const auto first = draft.state.find_item(item.id);
    if (!first)
        return;
    bool aliases = false;
    for (std::size_t ordinal = 0; ordinal < draft.state.item_count(); ++ordinal) {
        const auto handle = draft.state.item_order.at(ordinal);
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
        const auto handle = draft.state.item_order.at(ordinal);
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
    auto &state = draft.state;
    const auto handle = state.item_order.at(ordinal);
    const auto item = state.item(handle);
    state.counters.release(item.counters);
    state.inventories.release(item.inventories);
    state.schedules.release(item.schedule);
    RuntimeItem tombstone;
    // Exhausted generations retire permanently instead of allowing an old handle
    // to address a new identity after integer wraparound.
    tombstone.generation = handle.generation;
    if (handle.generation != std::numeric_limits<std::uint32_t>::max()) {
        ++tombstone.generation;
    }
    state.item_slots.set(handle.slot, std::move(tombstone));
    for (std::size_t index = ordinal + 1; index < state.item_order.size(); ++index) {
        state.item_order.set(index - 1, state.item_order.at(index));
    }
    state.item_order.pop_back();
    if (handle.generation != std::numeric_limits<std::uint32_t>::max()) {
        state.free_item_slots.push_back(handle.slot);
    }
    draft.touch();
}
} // namespace serakki
