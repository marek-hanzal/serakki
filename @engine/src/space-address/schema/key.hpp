#pragma once

#include "identity/schema/identity.hpp"
#include "uid/schema/uid.hpp"

namespace serakki::space::address {

    /*
     * Stable address used by navigation to find an initialized Space. A reset
     * can change the active definition while this address still finds the same
     * Space.
     */
    struct Key {
        /* Identity of the Item that owns the inventory. Zero means global. */
        serakki::identity::Identity owner_id = 0;

        /* UID of the definition that originally created the Space. */
        serakki::uid::Uid creating_def_uid = 0;

        friend constexpr bool operator==(Key, Key) noexcept = default;
    };

} // namespace serakki::space::address
