#pragma once

#include "outcome-placement/schema/target.hpp"
#include "outcome/schema/refusal.hpp"

#include <expected>
#include <optional>

namespace serakki::outcome::plan {
    struct Placement;
}

namespace serakki::record {
    struct Records;
}

namespace serakki::session {
    struct Session;
}

namespace serakki::outcome::placement {

    /*
     * Resolves the effect's address and anchor after the caller admits its
     * subject. Parent takes the Inventory owner's current cell. An implicit
     * anchor whose Space is gone yields an empty result. An explicit target
     * cell or named destination can initialize a Space inside the transaction.
     */
    [[nodiscard]] std::expected<std::optional<Target>, Refusal> resolve(
        serakki::session::Session &session,
        serakki::record::Records &records,
        const serakki::outcome::plan::Placement &effect
    );

} // namespace serakki::outcome::placement
