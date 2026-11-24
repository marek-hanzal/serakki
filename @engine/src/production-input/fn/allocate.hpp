#pragma once

#include "production-input/schema/claim.hpp"
#include "production-input/schema/index.hpp"
#include "slot/schema/slot.hpp"

#include <expected>
#include <span>

namespace serakki::recipe {
    struct Recipe;
}

namespace serakki::session {
    struct Session;
}

namespace serakki::production::input {

    struct Scratch;

    /*
     * Plans payment for a Recipe against the live Board. Returns a complete
     * selection in authored input order, then candidate preference, or the
     * first input that cannot be filled. The span borrows Scratch's claims
     * until the next allocation or destruction of Scratch.
     */
    [[nodiscard]] std::expected<std::span<const Claim>, Index> allocate(
        const serakki::session::Session &session,
        serakki::slot::Slot owner_slot,
        const serakki::recipe::Recipe &recipe,
        Scratch &scratch
    );

} // namespace serakki::production::input
