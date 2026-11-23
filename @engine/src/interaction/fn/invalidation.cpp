#include "interaction/fn/invalidation.hpp"

#include "board-location/schema/location.hpp"
#include "interaction-view/schema/invalidation.hpp"
#include "interaction-view/schema/view.hpp"
#include "item-reference/schema/board.hpp"
#include "kernel/types.hpp"
#include "runtime-item/schema/items.hpp"
#include "runtime/service/runtime.hpp"
#include "slot/schema/slot.hpp"

namespace serakki::interaction {

view::Invalidation invalidation(
    const serakki::runtime::Runtime &runtime, const view::View &gesture
) noexcept {
    using view::Invalidation;
    if (gesture.invalidated != Invalidation::none) return Invalidation::none;
    const auto &items = runtime.items();
    const serakki::slot::Slot source_slot = items.find(gesture.source.id);
    if (source_slot == neon::kNoSlot || runtime.item_uid(source_slot) != gesture.source.def_uid)
        return Invalidation::unavailable;
    if (items.location(source_slot) != gesture.source.location) return Invalidation::moved;
    if (gesture.hold && items.hold(source_slot) != gesture.hold) return Invalidation::unavailable;
    return Invalidation::none;
}

}
