#include "skb3-board-text/fn/write.hpp"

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
#include "skb3-writer/fn/write.hpp"

#include <vector>

namespace serakki::skb3::board::text {

using neon::kNoSlot;
using serakki::identity::Identity;
using serakki::slot::Slot;

void write(Writer &writer, const serakki::runtime::Runtime &world, serakki::identity::Identity space_id) {
    const Slot sp_slot = world.spaces().find(space_id);
    if (sp_slot == kNoSlot) {
        writer::boolean(writer, false);
        writer::varint(writer, space_id);
        return;
    }
    const auto &sp = world.spaces()[sp_slot];
    const auto &sdef = world.config().space(sp.active_def);
    writer::boolean(writer, true);
    writer::varint(writer, space_id);
    writer::varint(writer, sdef.uid);
    writer::boolean(writer, space_id == world.current_space());
    writer::varint(writer, sdef.width);
    writer::varint(writer, sdef.height);
    writer::varint(writer, sdef.disabled_mask.size());
    for (const auto pt : sdef.disabled_mask) {
        writer::varint(writer, pt.x);
        writer::varint(writer, pt.y);
    }
    writer::varint(writer, sp.item_count);
    for (Slot s = sp.item_head; s != kNoSlot; s = world.next_space_item(s)) {
        const auto loc = world.items().location(s);
        writer::varint(writer, world.items().id(s));
        writer::varint(writer, world.item_uid(s));
        writer::varint(writer, loc.x);
        writer::varint(writer, loc.y);
    }
}

}
