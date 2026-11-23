#include "skb3-board-layout/fn/write.hpp"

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

namespace serakki::skb3::board::layout {

using neon::kNoSlot;
using serakki::identity::Identity;
using serakki::slot::Slot;

void write(Writer &writer, const serakki::runtime::Runtime &runtime, Identity space) {
    const Slot space_slot = runtime.spaces().find(space);
    if (space_slot == kNoSlot) {
        writer::boolean(writer, false);
        writer::varint(writer, space);
        return;
    }
    const auto &board = runtime.spaces()[space_slot];
    const auto &definition = runtime.config().space(board.active_def);
    writer::boolean(writer, true);
    writer::varint(writer, space);
    writer::varint(writer, definition.uid);
    writer::boolean(writer, space == runtime.current_space());
    writer::varint(writer, definition.width);
    writer::varint(writer, definition.height);
    writer::varint(writer, definition.disabled_mask.size());
    for (const auto cell : definition.disabled_mask) {
        writer::varint(writer, cell.x);
        writer::varint(writer, cell.y);
    }
    writer::varint(writer, board.item_count);
    for (Slot item_slot = board.item_head; item_slot != kNoSlot; item_slot = runtime.next_space_item(item_slot)) {
        const auto location = runtime.items().location(item_slot);
        writer::varint(writer, runtime.items().id(item_slot));
        writer::varint(writer, runtime.item_uid(item_slot));
        writer::varint(writer, location.x);
        writer::varint(writer, location.y);
    }
}

}
