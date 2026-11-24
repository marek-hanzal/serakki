#pragma once

#include "definition/schema/index.hpp"
#include "identity/schema/identity.hpp"
#include "slot/schema/slot.hpp"
#include "uid/schema/uid.hpp"
#include "undo/schema/space_snapshot.hpp"

namespace serakki::record {
    struct Records;
}

namespace serakki::session {
    struct Session;
}

namespace serakki::space {
    struct Spaces;
}

namespace serakki::space {

    /* Installs a live Space with a supplied identity and initializes its indexes. */
    serakki::slot::Slot insert(
        serakki::session::Session &session,
        serakki::identity::Identity id,
        serakki::identity::Identity owner_id,
        serakki::uid::Uid creating_def,
        definition::Index active_def
    );

    /* Creates the active definition's initial Items in authored order. */
    void populate(serakki::session::Session &session, serakki::slot::Slot space_slot);

    /* Finds or initializes the global instance of a compiled Space. */
    serakki::slot::Slot ensure_global(
        serakki::session::Session &session,
        definition::Index def_idx,
        serakki::record::Records *records
    );

    /* Finds or initializes the instance owned by one exact Item. */
    serakki::slot::Slot ensure_inventory(
        serakki::session::Session &session,
        serakki::identity::Identity owner_id,
        definition::Index def_idx,
        serakki::record::Records *records
    );

    /* Captures the definition, override and neighbors needed to restore a retired Space. */
    serakki::undo::SpaceSnapshot snapshot(const serakki::space::Spaces &spaces, serakki::slot::Slot space_slot);

    /* Detaches an empty Space and defers slot reuse during a transaction. */
    void erase(serakki::session::Session &session, serakki::slot::Slot space_slot, bool defer_free = true);

    /* Reinstates a detached Space and its indexes at the captured slot. */
    void restore(serakki::session::Session &session, const undo::SpaceSnapshot &snap);

} // namespace serakki::space
