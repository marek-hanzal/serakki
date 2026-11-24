#pragma once

#include "detail-view/schema/view.hpp"

#include <optional>

namespace serakki::condition {
    struct Scratch;
}

namespace serakki::detail::subject {
    struct Subject;
}

namespace serakki::production::input {
    struct Scratch;
}

namespace serakki::session {
    struct Session;
}

namespace serakki::detail::view {

    /*
     * Builds the Detail for a live or retained Item. Production lines show
     * visible enabled work first, keeping authored order within each group.
     * A watch without a subject has no Detail.
     */
    [[nodiscard]] std::optional<View> build(
        serakki::session::Session &session,
        const serakki::detail::subject::Subject &subject,
        serakki::condition::Scratch &conditions,
        serakki::production::input::Scratch &inputs
    );

} // namespace serakki::detail::view
