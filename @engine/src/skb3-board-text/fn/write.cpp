#include "skb3-board-text/fn/write.hpp"
#include "skb3/service/writer.hpp"
#include "kernel/types.hpp"
#include "runtime/service/runtime.hpp"
#include "runtime-item/schema/items.hpp"
#include "runtime-space/schema/spaces.hpp"
#include "slot/schema/slot.hpp"
#include "board-location/schema/location.hpp"
#include "config/config.hpp"
#include "config/config_types.hpp"
#include "space-runtime/schema/space_runtime.hpp"
#include "location/schema/location.hpp"

#include <vector>

namespace serakki::skb3::board::text {

using neon::kNoSlot;
using serakki::identity::Identity;
using serakki::slot::Slot;

void write(Writer &writer, const serakki::runtime::Runtime &world, serakki::identity::Identity space_id) {
    const Slot sp_slot = world.spaces().find(space_id);
    if (sp_slot == kNoSlot) {
        writer.bool_val(false);
        writer.varint(space_id);
        return;
    }
    const auto &sp = world.spaces()[sp_slot];
    const auto &sdef = world.config().space(sp.active_def);
    writer.bool_val(true);
    writer.varint(space_id);
    writer.varint(sdef.uid);
    writer.bool_val(space_id == world.current_space());
    writer.varint(sdef.width);
    writer.varint(sdef.height);
    writer.varint(sdef.disabled_mask.size());
    for (const auto pt : sdef.disabled_mask) {
        writer.varint(pt.x);
        writer.varint(pt.y);
    }
    writer.varint(sp.item_count);
    for (Slot s = sp.item_head; s != kNoSlot; s = world.next_space_item(s)) {
        const auto loc = world.items().location(s);
        writer.varint(world.items().id(s));
        writer.varint(world.item_uid(s));
        writer.varint(loc.x);
        writer.varint(loc.y);
    }
}

}
