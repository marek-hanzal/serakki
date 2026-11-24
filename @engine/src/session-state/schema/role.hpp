#pragma once

#include "flat-map/schema/map.hpp"
#include "identity/schema/identity.hpp"

#include <cstdint>

namespace serakki::session::state {

    /*
     * Records which part of the snapshot owns an issued identity. Restore
     * validation uses the role to distinguish a reference to a live entity
     * from an identity issued for a revision or an interaction hold.
     */
    struct Role {
        enum class Kind : std::uint8_t { item, revision, hold, space, job };

        /* The entity or token that owns the identity. */
        Kind kind;

        /*
         * Index in the Item, Space or Job table. Revisions and holds use
         * their owning Item's row.
         */
        std::uint32_t row_index;
    };

    /* One index shared by the reference checks for a single snapshot. */
    using Roles = flat_map::Map<identity::Identity, Role>;

} // namespace serakki::session::state
