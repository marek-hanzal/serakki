#pragma once

#include "retirement/schema/report.hpp"
#include "slot/schema/slot.hpp"
#include "uid/schema/uid.hpp"

namespace serakki::session {
    struct Session;
}

namespace serakki::retirement {

    /* Adds the removal of an Item and its owned Inventories to a retirement report. */
    void retire_item(
        serakki::session::Session &session,
        serakki::slot::Slot item_slot,
        retirement::Report &report,
        serakki::uid::Uid home_uid
    );

    /* Retires an Item and its owned Inventories, reporting captures in publication order. */
    serakki::retirement::Report retire(
        serakki::session::Session &session,
        serakki::slot::Slot item_slot,
        serakki::uid::Uid home_uid
    );

} // namespace serakki::retirement
