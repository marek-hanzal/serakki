#pragma once

#include "definition/schema/index.hpp"
#include "identity/schema/identity.hpp"
#include "item-runtime/schema/counters.hpp"
#include "item-runtime/schema/deadlines.hpp"
#include "location/schema/coordinate.hpp"
#include "slot/schema/slot.hpp"
#include "undo/schema/item_snapshot.hpp"

namespace serakki::board::location {
    struct Location;
}

namespace serakki::item {
    struct Items;
}

namespace serakki::session {
    struct Session;
}

namespace serakki::item {

    /* Installs an Item at an admitted location with supplied identity and state. */
    serakki::slot::Slot insert(
        serakki::session::Session &session,
        serakki::identity::Identity id,
        serakki::identity::Identity rev,
        serakki::identity::Identity hold,
        definition::Index def_idx,
        serakki::board::location::Location loc,
        serakki::slot::Slot space_slot,
        bool has_counters,
        serakki::item::runtime::Counters counters,
        bool has_schedule,
        serakki::item::runtime::Deadlines timer_deadlines
    );

    /* Issues Item identity and revision and creates the authored initial state. */
    serakki::slot::Slot create(
        serakki::session::Session &session,
        definition::Index def_idx,
        serakki::slot::Slot space_slot,
        serakki::location::Coordinate x,
        serakki::location::Coordinate y
    );

    /* Captures the Item columns and traversal neighbors needed by undo. */
    serakki::undo::ItemSnapshot snapshot(const serakki::item::Items &items, serakki::slot::Slot item_slot);

    /* Detaches one Item and releases its slot according to the transaction boundary. */
    void erase(serakki::session::Session &session, serakki::slot::Slot item_slot, bool defer_free = true);

    /* Reinstates a detached Item with its captured slot, generation and neighbors. */
    void restore(serakki::session::Session &session, const undo::ItemSnapshot &snap);

} // namespace serakki::item
