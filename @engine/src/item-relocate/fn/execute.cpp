#include "item-relocate/fn/execute.hpp"
#include "board-location/schema/location.hpp"
#include "board/fn/occupant.hpp"
#include "config/schema/config.hpp"
#include "error/fn/make.hpp"
#include "error/schema/failure_field.hpp"
#include "error/schema/failure_ref.hpp"
#include "error/schema/wire_error_code.hpp"
#include "identity/schema/identity.hpp"
#include "item-relocate/schema/result.hpp"
#include "item/fn/definition_uid.hpp"
#include "item/fn/find.hpp"
#include "item/fn/move.hpp"
#include "item/fn/revise.hpp"
#include "item/schema/items.hpp"
#include "record/fn/append.hpp"
#include "record/schema/records.hpp"
#include "session/schema/session.hpp"
#include "slot/schema/slot.hpp"
#include "space-runtime/schema/space_runtime.hpp"
#include "space/fn/contains.hpp"
#include "space/fn/find.hpp"
#include "space/schema/catalog.hpp"
#include "space/schema/definition.hpp"
#include "space/schema/spaces.hpp"
#include "uid/schema/uid.hpp"

#include <memory>
#include <string>
#include <vector>

namespace serakki::item::relocate {

    using serakki::error::FailureField;
    using serakki::error::WireErrorCode;
    using serakki::identity::Identity;
    using serakki::slot::kNoSlot;
    using serakki::slot::Slot;
    using serakki::uid::Uid;

    Result execute(
        serakki::session::Session &session,
        serakki::record::Records &records,
        Identity item,
        serakki::board::location::Location destination
    ) {
        const auto &items = session.items;
        const auto &spaces = session.spaces;
        const Slot item_slot = serakki::item::find(items, item);
        if (item_slot == kNoSlot) {
            throw error::make(WireErrorCode::item_not_found, {{FailureField::item_id, item}}, "Item does not exist.");
        }
        if (items.holds[item_slot] != 0) {
            throw error::make(WireErrorCode::item_held, {{FailureField::item_id, item}}, "Item is held.");
        }

        const Slot destination_slot = serakki::space::find(spaces, destination.space);
        Slot ancestor = destination_slot;
        while (ancestor != kNoSlot && spaces.rows[ancestor].owner_id != 0) {
            const Identity owner = spaces.rows[ancestor].owner_id;
            if (owner == item) {
                throw error::make(
                    WireErrorCode::placement_unavailable,
                    {{FailureField::reason, "inventory:self"}},
                    "inventory:self"
                );
            }
            const Slot owner_slot = serakki::item::find(items, owner);
            if (owner_slot == kNoSlot) {
                break;
            }
            ancestor = items.space_slots[owner_slot];
        }
        if (destination_slot == kNoSlot) {
            throw error::make(
                WireErrorCode::space_not_found,
                {{FailureField::space, destination.space}},
                "Space missing."
            );
        }

        const auto &board = spaces.rows[destination_slot];
        const auto &definition = session.config->spaces.entries[board.active_def];
        const Slot occupant = serakki::board::occupant(board, destination.x, destination.y);
        if (!serakki::space::contains(definition, destination.x, destination.y) ||
            (occupant != kNoSlot && occupant != item_slot)) {
            throw error::make(
                WireErrorCode::placement_unavailable,
                {{FailureField::reason, "board:full"}},
                "board:full"
            );
        }

        const auto previous = items.locations[item_slot];
        const Uid definition_uid = serakki::item::definition_uid(session.items, session.config->items, item_slot);
        if (previous == destination) {
            (void)serakki::item::revise(session, item_slot);
        } else {
            serakki::item::move(session, item_slot, destination_slot, destination.x, destination.y, true);
        }
        serakki::record::append(
            records,
            serakki::item::record::PlaceRecord{item, definition_uid, previous, destination, item}
        );
        return {item, definition_uid, previous, destination};
    }

} // namespace serakki::item::relocate
