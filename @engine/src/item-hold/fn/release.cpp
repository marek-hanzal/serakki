#include "item-hold/fn/release.hpp"
#include "item-hold/fn/edit.hpp"

#include "item-hold/schema/hold.hpp"
#include "item/fn/find.hpp"
#include "item/schema/items.hpp"
#include "session/schema/session.hpp"
#include "slot/schema/slot.hpp"

#include <vector>

namespace serakki::item::hold {

    bool release(serakki::session::Session &session, Hold hold) {
        if (hold.hold_id == 0) {
            return false;
        }
        const auto &items = session.items;
        const serakki::slot::Slot item_slot = serakki::item::find(items, hold.item_id);
        if (item_slot == slot::kNoSlot || items.holds[item_slot] != hold.hold_id) {
            return false;
        }
        serakki::item::hold::clear(session, item_slot);
        return true;
    }

} // namespace serakki::item::hold
