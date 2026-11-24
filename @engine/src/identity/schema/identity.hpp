#pragma once

#include <cstdint>

namespace serakki::identity {

    /**
     * Session identity issued from one World cursor for Spaces, Items, Jobs,
     * Item revisions and interaction holds. Issuance survives rollback.
     * Checkpoints restore the cursor and the persisted identities so saved
     * references resolve after World rebuilds its storage slots.
     *
     * Issued identities are positive safe integers at the SKB3 boundary.
     * Fields that allow an absent reference use zero.
     */
    using Identity = std::uint64_t;

} // namespace serakki::identity
