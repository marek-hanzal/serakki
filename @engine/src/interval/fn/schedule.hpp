#pragma once

#include "definition/schema/index.hpp"
#include "identity/schema/identity.hpp"
#include "interval/schema/receipt_index.hpp"
#include "slot/schema/slot.hpp"
#include "time/schema/milliseconds.hpp"
#include <vector>

namespace serakki::interval {
    struct Schedule;
}

namespace serakki::item {
    struct Items;
}

namespace serakki::item::handle {
    struct ItemHandle;
}

namespace serakki::session {
    struct Header;
    struct Session;
} // namespace serakki::session

namespace serakki::interval {

    /* Reads an Interval's remaining time using the phase and owner frontier. */
    [[nodiscard]] serakki::time::Milliseconds remaining(
        const serakki::item::Items &items,
        const serakki::session::Header &header,
        serakki::slot::Slot item_slot,
        interval::ReceiptIndex receipt_slot
    ) noexcept;

    /* Indexes the earliest admitted Interval deadline for an Item. */
    void activate(
        serakki::interval::Schedule &schedule,
        const serakki::item::Items &items,
        serakki::slot::Slot item_slot
    );

    /* Removes the Item from the Interval timing wheel. */
    void deactivate(serakki::interval::Schedule &schedule, serakki::slot::Slot item_slot);

    /* Collects admitted Interval owners in identity order at the Tick cutoff. */
    void collect(
        serakki::session::Session &session,
        serakki::identity::Identity cutoff,
        std::vector<serakki::item::handle::ItemHandle> &owners
    );

    /* Credits one owner's Intervals and returns due definitions in authored order. */
    void credit(
        serakki::session::Session &session,
        serakki::slot::Slot item_slot,
        std::vector<definition::Index> &due_definitions
    );

    /* Arms all Item Intervals after checkpoint rows are installed. */
    void arm(serakki::interval::Schedule &schedule, const serakki::item::Items &items);

} // namespace serakki::interval
