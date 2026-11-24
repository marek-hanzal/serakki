#pragma once

#include "board-location/schema/location.hpp"
#include "flat-map/schema/map.hpp"
#include "identity/schema/identity.hpp"

#include <vector>

namespace serakki::presentation {

    /*
     * Session buffers reused while preparing cosmetic facts for a command.
     */
    struct Scratch {
        /* Item identities whose pre-command cells are needed by the facts. */
        std::vector<serakki::identity::Identity> origins;

        /* Items whose Move records suppress their placement cue. */
        std::vector<serakki::identity::Identity> moved_items;

        /* Resolved pre-command cells for the required Item identities. */
        serakki::flat_map::Map<serakki::identity::Identity, serakki::board::location::Location> old_locations;
    };

} // namespace serakki::presentation
