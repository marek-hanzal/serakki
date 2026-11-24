#pragma once

#include "definition/schema/index.hpp"
#include "item-replace/schema/replacement.hpp"
#include "outcome/schema/refusal.hpp"

#include <expected>
#include <optional>

namespace serakki::outcome::plan {
    struct Replace;
}

namespace serakki::record {
    struct Records;
}

namespace serakki::session {
    struct Session;
}

namespace serakki::item::replace {

    /*
     * Replaces the captured Self at its live cell within the caller's
     * transaction. Retires its Inventory tree and records the successor
     * lineage. A missing Self or a different live definition yields an empty
     * result. A hold refuses the effect. A successful result carries the
     * Counters for later Transfer.
     */
    [[nodiscard]] std::expected<std::optional<Replacement>, serakki::outcome::Refusal> apply(
        serakki::session::Session &session,
        serakki::record::Records &records,
        const serakki::outcome::plan::Replace &effect,
        definition::Index expected_definition
    );

} // namespace serakki::item::replace
