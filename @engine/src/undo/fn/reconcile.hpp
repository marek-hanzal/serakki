#pragma once

#include "slot/schema/slot_count.hpp"

namespace serakki::session {
    struct Session;
}

namespace serakki::undo {

    /* Counts retired slots held for the current transaction. */
    [[nodiscard]] serakki::slot::SlotCount deferred(const serakki::session::Session &session) noexcept;

    /* Releases deferred slots whose occupants are still retired at settlement. */
    void flush_slots(serakki::session::Session &session) noexcept;

    /* Repairs timing indexes after switching the visible journal cursor. */
    void flush_wheels(serakki::session::Session &session);

} // namespace serakki::undo
