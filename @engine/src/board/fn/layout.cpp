#include "board/fn/layout.hpp"

#include "kernel/types.hpp"
#include "runtime/service/runtime.hpp"
#include "runtime-item/schema/items.hpp"
#include "space/fn/find.hpp"
#include "space/schema/spaces.hpp"
#include "slot/schema/slot.hpp"
#include "board-location/schema/location.hpp"
#include "config/schema/config.hpp"
#include "space-runtime/schema/space_runtime.hpp"
#include "location/schema/location.hpp"
#include "skb3-writer/fn/write.hpp"
#include "space/schema/definition.hpp"
#include "space/schema/catalog.hpp"

#include <vector>

namespace serakki::board::skb3 {

namespace wire = serakki::skb3;

using neon::kNoSlot;
using serakki::identity::Identity;
using serakki::slot::Slot;

void layout(serakki::skb3::Writer &writer, const serakki::runtime::Runtime &runtime, Identity space) {
    const Slot space_slot = serakki::space::find(runtime.spaces(), space);
    if (space_slot == kNoSlot) {
        wire::writer::boolean(writer, false);
        wire::writer::varint(writer, space);
        return;
    }
    const auto &board = runtime.spaces().rows[space_slot];
    const auto &definition = runtime.config().spaces.entries[board.active_def];
    wire::writer::boolean(writer, true);
    wire::writer::varint(writer, space);
    wire::writer::varint(writer, definition.uid);
    wire::writer::boolean(writer, space == runtime.current_space());
    wire::writer::varint(writer, definition.width);
    wire::writer::varint(writer, definition.height);
    wire::writer::varint(writer, definition.disabled_mask.size());
    for (const auto cell : definition.disabled_mask) {
        wire::writer::varint(writer, cell.x);
        wire::writer::varint(writer, cell.y);
    }
    wire::writer::varint(writer, board.item_count);
    for (Slot item_slot = board.item_head; item_slot != kNoSlot; item_slot = runtime.next_space_item(item_slot)) {
        const auto location = runtime.items().location(item_slot);
        wire::writer::varint(writer, runtime.items().id(item_slot));
        wire::writer::varint(writer, runtime.item_uid(item_slot));
        wire::writer::varint(writer, location.x);
        wire::writer::varint(writer, location.y);
    }
}

}
