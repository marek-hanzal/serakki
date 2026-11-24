#include "item-reference/fn/resolve.hpp"
#include "board-location/schema/location.hpp"
#include "config/schema/config.hpp"
#include "error/fn/make.hpp"
#include "error/schema/failure_field.hpp"
#include "error/schema/failure_ref.hpp"
#include "error/schema/wire_error_code.hpp"
#include "item-reference/schema/reference.hpp"
#include "item/fn/definition_uid.hpp"
#include "item/fn/find.hpp"
#include "item/schema/items.hpp"
#include "session/schema/session.hpp"
#include "slot/schema/slot.hpp"

#include <memory>
#include <string>
#include <vector>

namespace serakki::item::reference {

    using serakki::error::FailureField;
    using serakki::error::WireErrorCode;
    using serakki::slot::kNoSlot;
    using serakki::slot::Slot;

    Slot resolve(const serakki::session::Session &session, const Reference &item_reference) {
        const auto &items = session.items;
        const Slot item_slot = serakki::item::find(items, item_reference.item);
        if (item_reference.exact) {
            if (item_slot == kNoSlot) {
                throw error::make(
                    WireErrorCode::item_not_found,
                    {{FailureField::item_id, item_reference.item}},
                    "Item missing."
                );
            }
            if (items.revisions[item_slot] != item_reference.revision) {
                throw error::make(
                    WireErrorCode::revision_conflict,
                    {{FailureField::entity_id, item_reference.item}},
                    "Stale revision."
                );
            }
            return item_slot;
        }
        if (item_slot == kNoSlot ||
            serakki::item::definition_uid(session.items, session.config->items, item_slot) !=
                item_reference.definition ||
            items.locations[item_slot] != item_reference.location) {
            throw error::make(
                WireErrorCode::board_item_reference_conflict,
                {{FailureField::item_id, item_reference.item}},
                "Item reference conflict."
            );
        }
        return item_slot;
    }

} // namespace serakki::item::reference
