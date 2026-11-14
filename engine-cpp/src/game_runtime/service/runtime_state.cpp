#include "game_runtime/service/runtime_state.hpp"

#include <limits>

namespace serakki {

ItemHandle RuntimeState::append_item(RuntimeItem value) {
    ItemHandle handle;
    if (free_item_slots_.size() != 0) {
        handle.slot = free_item_slots_.at(free_item_slots_.size() - 1);
        handle.generation = item_slots_.at(handle.slot).generation;
        free_item_slots_.pop_back();
        value.generation = handle.generation;
        item_slots_.set(handle.slot, std::move(value));
    } else {
        if (item_slots_.size() == std::numeric_limits<std::uint32_t>::max())
            throw std::length_error("Runtime Item slot capacity exhausted");
        handle.slot = static_cast<std::uint32_t>(item_slots_.size());
        value.generation = handle.generation;
        item_slots_.push_back(std::move(value));
    }
    item_order_.push_back(handle);
    return handle;
}

void RuntimeState::write_item(ItemHandle handle, RuntimeItem value) {
    static_cast<void>(item(handle));
    if (value.generation != handle.generation)
        throw std::logic_error("Item value writes cannot change physical generation");
    item_slots_.set(handle.slot, std::move(value));
}

void RuntimeState::retire_item(std::size_t ordinal) {
    const auto handle = item_handle(ordinal);
    const auto value = item(handle);
    counters.release(value.counters);
    inventories.release(value.inventories);
    schedules.release(value.schedule);
    RuntimeItem tombstone;
    // A wrapped generation could let an old handle address a new external identity.
    tombstone.generation = handle.generation;
    if (handle.generation != std::numeric_limits<std::uint32_t>::max())
        ++tombstone.generation;
    item_slots_.set(handle.slot, std::move(tombstone));
    item_order_.erase_at(ordinal);
    if (handle.generation != std::numeric_limits<std::uint32_t>::max())
        free_item_slots_.push_back(handle.slot);
}

} // namespace serakki
