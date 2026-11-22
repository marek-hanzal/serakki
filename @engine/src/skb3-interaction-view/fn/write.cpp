#include "skb3-interaction-view/fn/write.hpp"
#include "interaction-view/schema/invalidation.hpp"
#include "interaction-view/schema/view.hpp"
#include "skb3/service/writer.hpp"
#include "kernel/types.hpp"
#include "runtime/service/runtime.hpp"
#include "runtime-item/schema/items.hpp"
#include "runtime-space/schema/spaces.hpp"
#include "slot/schema/slot.hpp"
#include "identity/schema/identity.hpp"
#include "movement/movement.hpp"
#include "board-location/schema/location.hpp"
#include "interaction-view/schema/target.hpp"

#include <cstdint>
#include <optional>
#include <vector>

namespace serakki::skb3::interaction::view {

using neon::kNoSlot;
using serakki::identity::Identity;
using serakki::slot::Slot;

using neon::DefIdx;
using serakki::interaction::view::Invalidation;
using neon::SemanticDropCommand;

void write(
    Writer &writer,
    const serakki::runtime::Runtime &world,
    const serakki::interaction::view::View &inter,
    const neon::MovementService &movement,
    bool simple_mode
) {
    if (inter.invalidated != serakki::interaction::view::Invalidation::none) {
        writer.bool_val(true);
        writer.u8(0);
        writer.varint(inter.id);
        writer.u8(inter.invalidated == serakki::interaction::view::Invalidation::moved ? 0U : 1U);
        return;
    }
    const Slot src = world.items().find(inter.source.id);
    if (src == kNoSlot || world.item_uid(src) != inter.source.def_uid) {
        writer.bool_val(false);
        return;
    }
    writer.bool_val(true);
    writer.u8(1);
    writer.varint(inter.id);
    writer.varint(inter.source.id);
    writer.varint(inter.target_rev);
    writer.bool_val(inter.target.has_value());
    if (inter.target) {
        const auto kind = movement.preview_drop(
            world,
            SemanticDropCommand{inter.hold, inter.source, inter.target->location, inter.target->occupant}
        );
        writer.u8(static_cast<std::uint8_t>(kind));
    }
    writer.bool_val(simple_mode);
    std::vector<Identity> candidates;
    if (simple_mode) {
        const DefIdx src_def = world.items().definition_index(src);
        if (const Slot sp_slot = world.spaces().find(inter.source.location.space); sp_slot != kNoSlot) {
            for (Slot s = world.first_space_item(sp_slot); s != kNoSlot; s = world.next_space_item(s)) {
                if (s != src && world.items().hold(s) == 0 &&
                    movement.select_contact(src_def, world.items().definition_index(s))) {
                    candidates.push_back(world.items().id(s));
                }
            }
        }
    }
    writer.varint(candidates.size());
    for (Identity cid : candidates) writer.varint(cid);
}

}
