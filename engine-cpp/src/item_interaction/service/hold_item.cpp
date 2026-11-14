#include "item_interaction/service/hold_item.hpp"

#include "game_runtime/service/item_storage.hpp"
#include "runtime_identity/service/issue_identity.hpp"

namespace serakki {
HoldResult hold_item(RuntimeDraft &draft, const BoardItemReference &reference,
                     RuntimeIdentity &identity) {
    const auto handle = draft.state.find_item(reference.item_id);
    if (!handle)
        return HoldUnavailable{HoldUnavailableReason::source_missing, {}};
    auto item = draft.state.item(*handle);
    if (item.item_uid != reference.item_uid)
        return HoldUnavailable{HoldUnavailableReason::definition_changed, {}};
    if (item.location() != reference.location)
        return HoldUnavailable{HoldUnavailableReason::source_moved, {}};
    if (!item.is_available())
        return HoldUnavailable{HoldUnavailableReason::already_held, item.hold_id};
    ItemHold hold{item.id,
                  IdentityText::prefixed("item-hold:", issue_identity(identity), draft.memory())};
    for (std::size_t ordinal = 0; ordinal < draft.state.item_count(); ++ordinal) {
        const auto alias = draft.state.item_order.at(ordinal);
        auto live = draft.state.item(alias);
        if (live.id != item.id)
            continue;
        live.hold_id = hold.hold_id;
        write_item(draft, alias, std::move(live));
    }
    return hold;
}
nlohmann::ordered_json write_hold_result(const HoldResult &result) {
    if (const auto *held = std::get_if<ItemHold>(&result))
        return {{"itemId", held->item_id.text()}, {"holdId", held->hold_id.text()}};
    return nullptr;
}
} // namespace serakki
