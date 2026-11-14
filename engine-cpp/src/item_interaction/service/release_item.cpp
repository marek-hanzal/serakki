#include "item_interaction/service/release_item.hpp"

#include "game_runtime/service/item_storage.hpp"

namespace serakki {
ReleaseResult release_item(RuntimeDraft &draft, const ItemHold &hold) {
    const auto handle = draft.state.find_item(hold.item_id);
    if (!handle)
        return ReleaseNoop{ReleaseNoopReason::source_retired, {}};
    auto item = draft.state.item(*handle);
    if (!item.hold_id.present())
        return ReleaseNoop{ReleaseNoopReason::already_released, {}};
    if (item.hold_id != hold.hold_id)
        return ReleaseNoop{ReleaseNoopReason::successor_owns_hold, item.hold_id};
    for (std::size_t ordinal = 0; ordinal < draft.state.item_count(); ++ordinal) {
        const auto alias = draft.state.item_order.at(ordinal);
        auto live = draft.state.item(alias);
        if (live.id != item.id)
            continue;
        live.hold_id = {};
        write_item(draft, alias, std::move(live));
    }
    return Released{};
}
} // namespace serakki
