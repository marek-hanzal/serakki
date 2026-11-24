#pragma once

#include "interaction-view/schema/invalidation.hpp"

namespace serakki::interaction::view {
    struct View;
}

namespace serakki::session {
    struct Session;
}

namespace serakki::interaction {

    /*
     * Finds a new reason why a gesture no longer owns its source. The live
     * Item identity, definition, location and any captured hold must match.
     * A published invalidation stays terminal until the gesture is retired.
     */
    [[nodiscard]] view::Invalidation invalidation(
        const serakki::session::Session &session,
        const view::View &gesture
    ) noexcept;

} // namespace serakki::interaction
