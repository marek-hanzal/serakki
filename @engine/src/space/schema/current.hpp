#pragma once

#include "identity/schema/identity.hpp"
#include "uid/schema/uid.hpp"

namespace serakki::space {

    /*
     * Identifies the selected Space and the Board definition installed at the
     * time of observation. Reset can change the definition under the same ID.
     */
    struct Current {
        /* Session identity of the selected Space, or zero before selection. */
        serakki::identity::Identity id = 0;

        /* UID of the active definition, or zero if no live Space resolves. */
        serakki::uid::Uid definition_uid = 0;

        friend constexpr bool operator==(Current, Current) noexcept = default;
    };

} // namespace serakki::space
