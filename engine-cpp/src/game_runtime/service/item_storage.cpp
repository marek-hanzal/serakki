#include "game_runtime/service/item_storage.hpp"

namespace serakki {
ItemHandle append_item(RuntimeDraft &draft, RuntimeItem item) {
    const auto handle = draft.state.append_item(item);
    draft.touch();
    return handle;
}

void write_item(RuntimeDraft &draft, ItemHandle handle, RuntimeItem item) {
    draft.state.write_item(handle, item);
    draft.touch();
}

void replace_item_payload(RuntimeDraft &draft, RuntimeItem item) {
    // Numeric admission makes runtime entity IDs unique.
    if (const auto handle = draft.state.find_item(item.id)) {
        const auto previous = draft.state.item(*handle);
        item.generation = handle->generation;
        write_item(draft, *handle, item);
        if (previous.counters != item.counters)
            draft.state.counters.release(previous.counters);
        if (previous.schedule != item.schedule)
            draft.state.schedules.release(previous.schedule);
    }
}

void retire_item(RuntimeDraft &draft, std::size_t ordinal) {
    draft.state.retire_item(ordinal);
    draft.touch();
}

void retire_item_identity(RuntimeDraft &draft, RuntimeId id) {
    if (draft.state.retire_item_identity(id) != 0)
        draft.touch();
}

void retire_items(RuntimeDraft &draft, const std::pmr::unordered_set<RuntimeId> &ids) {
    if (draft.state.retire_items(ids) != 0)
        draft.touch();
}
} // namespace serakki
