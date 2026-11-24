#include "board/fn/layout.hpp"
#include "board-location/schema/location.hpp"
#include "config/schema/config.hpp"
#include "identity/schema/identity.hpp"
#include "item/fn/definition_uid.hpp"
#include "item/schema/items.hpp"
#include "location/schema/location.hpp"
#include "session/schema/header.hpp"
#include "session/schema/session.hpp"
#include "skb3-writer/fn/write.hpp"
#include "slot/schema/slot.hpp"
#include "space-runtime/schema/space_runtime.hpp"
#include "space/fn/find.hpp"
#include "space/schema/catalog.hpp"
#include "space/schema/definition.hpp"
#include "space/schema/spaces.hpp"

#include <memory>
#include <vector>

namespace serakki::board::skb3 {

    namespace wire = serakki::skb3;

    using serakki::identity::Identity;
    using serakki::slot::kNoSlot;
    using serakki::slot::Slot;

    void layout(serakki::skb3::Writer &writer, const serakki::session::Session &session, Identity space) {
        const Slot space_slot = serakki::space::find(session.spaces, space);
        if (space_slot == kNoSlot) {
            wire::writer::boolean(writer, false);
            wire::writer::varint(writer, space);
            return;
        }
        const auto &board = session.spaces.rows[space_slot];
        const auto &definition = session.config->spaces.entries[board.active_def];
        wire::writer::boolean(writer, true);
        wire::writer::varint(writer, space);
        wire::writer::varint(writer, definition.uid);
        wire::writer::boolean(writer, space == session.header.current_space);
        wire::writer::varint(writer, definition.width);
        wire::writer::varint(writer, definition.height);
        wire::writer::varint(writer, definition.disabled_mask.size());
        for (const auto cell : definition.disabled_mask) {
            wire::writer::varint(writer, cell.x);
            wire::writer::varint(writer, cell.y);
        }
        wire::writer::varint(writer, board.item_count);
        for (Slot item_slot = board.item_head; item_slot != kNoSlot;
             item_slot = session.items.next_in_space[item_slot]) {
            const auto location = session.items.locations[item_slot];
            wire::writer::varint(writer, session.items.ids[item_slot]);
            wire::writer::varint(
                writer,
                serakki::item::definition_uid(session.items, session.config->items, item_slot)
            );
            wire::writer::varint(writer, location.x);
            wire::writer::varint(writer, location.y);
        }
    }

} // namespace serakki::board::skb3
