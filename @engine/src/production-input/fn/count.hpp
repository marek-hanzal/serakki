#pragma once

#include "slot/schema/slot.hpp"

#include <cstdint>

namespace serakki::recipe {
    struct Input;
}

namespace serakki::session {
    struct Session;
}

namespace serakki::production::input {

    /*
     * Counts eligible Items for one input up to its required quantity. The
     * readiness fast path uses this when there are no competing selectors.
     */
    [[nodiscard]] std::uint64_t count(
        const serakki::session::Session &session,
        serakki::slot::Slot owner_slot,
        const serakki::recipe::Input &request
    );

} // namespace serakki::production::input
