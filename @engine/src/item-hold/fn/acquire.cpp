#include "item-hold/fn/acquire.hpp"
#include "board-location/schema/location.hpp"
#include "config/schema/config.hpp"
#include "item-hold/fn/edit.hpp"
#include "item-hold/schema/hold.hpp"
#include "item-reference/schema/board.hpp"
#include "item/fn/definition_uid.hpp"
#include "item/fn/find.hpp"
#include "item/schema/items.hpp"
#include "session/schema/session.hpp"
#include "slot/schema/slot.hpp"

#include <memory>
#include <optional>
#include <vector>

namespace serakki::item::hold {

    std::optional<Hold> acquire(
        serakki::session::Session &session,
        const serakki::item::reference::Board &item_reference
    ) {
        const auto &items = session.items;
        const serakki::slot::Slot item_slot = serakki::item::find(items, item_reference.id);
        if (item_slot == slot::kNoSlot ||
            serakki::item::definition_uid(session.items, session.config->items, item_slot) != item_reference.def_uid ||
            items.locations[item_slot] != item_reference.location || items.holds[item_slot] != 0) {
            return std::nullopt;
        }

        return Hold{item_reference.id, serakki::item::hold::issue(session, item_slot)};
    }

} // namespace serakki::item::hold
