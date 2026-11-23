#include "item/fn/definition_uid.hpp"
#include "item-reference/fn/resolve.hpp"
#include "board-location/schema/location.hpp"
#include "error/failure.hpp"
#include "item-reference/schema/reference.hpp"
#include "kernel/types.hpp"
#include "item/fn/find.hpp"
#include "item/schema/items.hpp"
#include "session/schema/session.hpp"
#include "slot/schema/slot.hpp"
#include "config/schema/config.hpp"

#include <string>
#include <vector>
#include <memory>

namespace serakki::item::reference {

using neon::Failure;
using neon::FailureField;
using neon::WireErrorCode;
using neon::kNoSlot;
using serakki::slot::Slot;

Slot resolve(const serakki::session::Session &session, const Reference &item_reference) {
    const auto &items = session.items;
    const Slot item_slot = serakki::item::find(items, item_reference.item);
    if (item_reference.exact) {
        if (item_slot == kNoSlot)
            throw Failure(WireErrorCode::item_not_found, {{FailureField::item_id, item_reference.item}}, "Item missing.");
        if (items.revisions[item_slot] != item_reference.revision)
            throw Failure(WireErrorCode::revision_conflict, {{FailureField::entity_id, item_reference.item}}, "Stale revision.");
        return item_slot;
    }
    if (item_slot == kNoSlot || serakki::item::definition_uid(
        session.items, session.config->items, item_slot
    ) != item_reference.definition ||
        items.locations[item_slot] != item_reference.location) {
        throw Failure(
            WireErrorCode::board_item_reference_conflict,
            {{FailureField::item_id, item_reference.item}},
            "Item reference conflict."
        );
    }
    return item_slot;
}

}
