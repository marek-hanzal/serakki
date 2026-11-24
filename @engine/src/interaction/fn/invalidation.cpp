#include "interaction/fn/invalidation.hpp"
#include "board-location/schema/location.hpp"
#include "config/schema/config.hpp"
#include "interaction-view/schema/invalidation.hpp"
#include "interaction-view/schema/view.hpp"
#include "item-reference/schema/board.hpp"
#include "item/fn/definition_uid.hpp"
#include "item/fn/find.hpp"
#include "item/schema/items.hpp"
#include "session/schema/session.hpp"
#include "slot/schema/slot.hpp"

#include <memory>
#include <vector>

namespace serakki::interaction {

    view::Invalidation invalidation(const serakki::session::Session &session, const view::View &gesture) noexcept {
        using view::Invalidation;
        if (gesture.invalidated != Invalidation::none) {
            return Invalidation::none;
        }
        const auto &items = session.items;
        const serakki::slot::Slot source_slot = serakki::item::find(items, gesture.source.id);
        if (source_slot == slot::kNoSlot ||
            serakki::item::definition_uid(session.items, session.config->items, source_slot) !=
                gesture.source.def_uid) {
            return Invalidation::unavailable;
        }
        if (items.locations[source_slot] != gesture.source.location) {
            return Invalidation::moved;
        }
        if (gesture.hold && items.holds[source_slot] != gesture.hold) {
            return Invalidation::unavailable;
        }
        return Invalidation::none;
    }

} // namespace serakki::interaction
