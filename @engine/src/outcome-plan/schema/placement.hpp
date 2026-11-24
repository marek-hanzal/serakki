#pragma once

#include "board-location/schema/location.hpp"
#include "definition/schema/reference.hpp"
#include "identity/schema/identity.hpp"
#include "outcome-plan/schema/destination.hpp"
#include "outcome/schema/spawn_target.hpp"
#include "placement/schema/kind.hpp"

#include <cstdint>
#include <optional>

namespace serakki::outcome::plan {

    /*
     * Spawns Items or relocates Self. The plan captures the quantity and
     * destination while the executor finds live cells when this effect applies.
     */
    struct Placement {
        /* Chooses relocation of Self or spawning from an Item definition. */
        bool is_self = false;

        /* Exact captured Self for a relocation. */
        serakki::identity::Identity self_id = 0;

        /* Definition to spawn when the effect creates Items. */
        definition::Reference item{};

        /* Exact count selected before application, including any quantity draw. */
        std::uint64_t quantity = 1;

        /* Drop uses a nearby cell and random placement draws a free cell. */
        serakki::placement::Kind placement = serakki::placement::Kind::drop;

        /* Optional destination for placement by the selected strategy. */
        std::optional<Destination> dest;

        /* Optional explicit target cell. An effect supplies at most one address. */
        std::optional<outcome::SpawnTarget> target;

        /* Captured source Item for placement Records. */
        serakki::identity::Identity origin_item = 0;

        /* Search anchor before the destination or explicit cell is applied. */
        serakki::board::location::Location anchor{};
    };

} // namespace serakki::outcome::plan
