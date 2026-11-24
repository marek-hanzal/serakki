#pragma once

#include "definition/schema/reference.hpp"
#include "identity/schema/identity.hpp"
#include "space-destination/schema/kind.hpp"

namespace serakki::outcome::plan {

    /*
     * A destination resolved as far as selection can take it. Previous and
     * Parent capture a live identity. Global and Inventory keep the definition
     * the executor can use to initialize a destination on demand.
     */
    struct Destination {
        serakki::space::destination::Kind kind = serakki::space::destination::Kind::global;

        /* Distinguishes a Self Inventory from one owned by the contact target. */
        bool owner_is_self = true;

        /* Captured owner for an Inventory destination. */
        serakki::identity::Identity owner_id = 0;

        /* Exact Space identity for Previous and Parent destinations. */
        serakki::identity::Identity captured_space = 0;

        /* Config reference for a Global or Inventory destination. */
        definition::Reference space{};
    };

} // namespace serakki::outcome::plan
