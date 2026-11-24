#pragma once

#include "space/schema/current.hpp"

namespace serakki::session {
    struct Session;
}

namespace serakki::space {

    /*
     * Reads the selected Space at the Session's current position. Publication
     * compares reads taken on either side of a command's mutations.
     */
    [[nodiscard]] Current current(const serakki::session::Session &session) noexcept;

} // namespace serakki::space
