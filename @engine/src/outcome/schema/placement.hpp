#pragma once

#include "definition/schema/reference.hpp"
#include "outcome/schema/destination.hpp"
#include "outcome/schema/quantity.hpp"
#include "outcome/schema/spawn_target.hpp"
#include "placement/schema/kind.hpp"

#include <optional>

namespace serakki::outcome {

    /* Describes either a spawn or a relocation of the Outcome's subject. */
    struct Placement {
        /* True when placement moves captured Self. */
        bool is_self = false;

        /* Definition to use for a spawn. Self takes its definition from context. */
        definition::Reference item{};

        /* Bounds for the spawn count chosen during planning. */
        Quantity quantity{};

        /* Cell search strategy when an explicit target is absent. */
        serakki::placement::Kind placement = serakki::placement::Kind::drop;

        /* Optional Space to place in, resolved from the planning context. */
        std::optional<Destination> destination;

        /* Optional explicit Global Space cell for a spawn. */
        std::optional<SpawnTarget> target;
    };

} // namespace serakki::outcome
