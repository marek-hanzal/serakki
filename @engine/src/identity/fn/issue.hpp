#pragma once

#include "identity/schema/identity.hpp"

namespace serakki::identity {

    /* Issues the next exact wire identity. Issuance survives rollback. */
    [[nodiscard]] serakki::identity::Identity issue(serakki::identity::Identity &cursor);

} // namespace serakki::identity
