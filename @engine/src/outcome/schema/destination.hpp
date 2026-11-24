#pragma once

#include "definition/schema/reference.hpp"
#include "space-destination/schema/kind.hpp"

#include <cstdint>

namespace serakki::outcome {

    /*
     * The authored Space address of a navigation or placement operation.
     * Planning turns it into an address that the executor can resolve live.
     */
    struct Destination {
        enum class Owner : std::uint8_t { self, interaction_target };

        /* How to locate the destination Space. */
        serakki::space::destination::Kind kind = serakki::space::destination::Kind::global;

        /* Which participant owns an Inventory destination. */
        Owner owner = Owner::self;

        /* Space definition for Global or Inventory. Previous and Parent leave it empty. */
        definition::Reference space{};
    };

} // namespace serakki::outcome
